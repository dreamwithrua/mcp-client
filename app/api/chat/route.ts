import { 
  GoogleGenAI, 
  mcpToTool, 
  FunctionCallingConfigMode
} from '@google/genai';
import { NextRequest } from 'next/server';
import { mcpClientManager } from '@/lib/mcp/client-manager';
import type { Message, Attachment } from '@/lib/chat-storage';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

export async function POST(request: NextRequest) {
  try {
    let messages: Message[];
    let attachments: Attachment[] = [];
    let enabledMCPServerIds: string[] = [];

    // Check if request is FormData or JSON
    const contentType = request.headers.get('content-type') || '';
    if (contentType.includes('multipart/form-data')) {
      const formData = await request.formData();
      const messagesStr = formData.get('messages');
      if (!messagesStr || typeof messagesStr !== 'string') {
        return new Response(
          JSON.stringify({ error: 'Messages are required' }),
          { status: 400, headers: { 'Content-Type': 'application/json' } }
        );
      }
      messages = JSON.parse(messagesStr);

      // Extract attachments from FormData
      const fileKeys = Array.from(formData.keys()).filter((key) =>
        key.startsWith('file_')
      );
      for (const key of fileKeys) {
        const fileStr = formData.get(key);
        if (fileStr && typeof fileStr === 'string') {
          try {
            attachments.push(JSON.parse(fileStr));
          } catch (e) {
            console.error('Failed to parse attachment:', e);
          }
        }
      }

      // Extract enabled MCP server IDs
      const enabledServersStr = formData.get('enabledMCPServers');
      if (enabledServersStr && typeof enabledServersStr === 'string') {
        try {
          enabledMCPServerIds = JSON.parse(enabledServersStr);
        } catch (e) {
          console.error('Failed to parse enabled MCP servers:', e);
        }
      }
    } else {
      const body = await request.json();
      messages = body.messages;
      attachments = body.attachments || [];
      enabledMCPServerIds = body.enabledMCPServers || [];
    }

    if (!messages || !Array.isArray(messages)) {
      return new Response(
        JSON.stringify({ error: 'Messages array is required' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Get the last user message
    const lastMessage = messages[messages.length - 1];
    
    if (!lastMessage || lastMessage.role !== 'user') {
      return new Response(
        JSON.stringify({ error: 'Last message must be from user' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    // Attach files to last message if present (from FormData or JSON body)
    if (attachments.length > 0 && !lastMessage.attachments) {
      lastMessage.attachments = attachments;
    }

    // Helper function to convert message to Gemini parts format
    const messageToParts = (msg: Message) => {
      const parts: Array<{ text?: string; inlineData?: { mimeType: string; data: string } }> = [];
      
      // Add text content if present
      if (msg.content && typeof msg.content === 'string' && msg.content.trim().length > 0) {
        parts.push({ text: msg.content.trim() });
      }

      // Add attachments if present
      if (msg.attachments && Array.isArray(msg.attachments)) {
        for (const attachment of msg.attachments) {
          if (attachment.type && attachment.data) {
            // Check if it's an image (Gemini supports images directly)
            if (attachment.type.startsWith('image/')) {
              parts.push({
                inlineData: {
                  mimeType: attachment.type,
                  data: attachment.data,
                },
              });
            } else {
              // For non-image files, try to extract text or include as base64
              // For text files, try to decode base64
              if (attachment.type.startsWith('text/')) {
                try {
                  const textContent = Buffer.from(attachment.data, 'base64').toString('utf-8');
                  parts.push({ text: `\n[파일: ${attachment.name}]\n${textContent}` });
                } catch (e) {
                  parts.push({ text: `\n[파일: ${attachment.name} - 읽을 수 없음]` });
                }
              } else {
                // For other files, just mention the file name
                parts.push({ text: `\n[첨부파일: ${attachment.name} (${attachment.type})]` });
              }
            }
          }
        }
      }

      return parts.length > 0 ? parts : [{ text: '' }];
    };

    // Convert previous messages to Gemini history format
    // Skip the last message as we'll send it via sendMessageStream
    // Filter out empty messages and ensure proper format
    let history = messages
      .slice(0, -1)
      .filter((msg) => {
        // Validate message structure
        if (!msg || typeof msg !== 'object') return false;
        if (!msg.role || typeof msg.role !== 'string') return false;
        if (msg.role !== 'user' && msg.role !== 'assistant') return false;
        // Message is valid if it has content or attachments
        const hasContent = msg.content && typeof msg.content === 'string' && msg.content.trim().length > 0;
        const hasAttachments = msg.attachments && Array.isArray(msg.attachments) && msg.attachments.length > 0;
        return hasContent || hasAttachments;
      })
      .map((msg) => {
        // Ensure role is either 'user' or 'model' (Gemini uses 'model' not 'assistant')
        const role = msg.role === 'user' ? 'user' : 'model';
        const parts = messageToParts(msg);
        
        return {
          role,
          parts,
        };
      });

    // Limit history length to prevent token limit issues
    // Keep the most recent messages (last 20 turns = 40 messages max)
    const MAX_HISTORY_TURNS = 20;
    if (history.length > MAX_HISTORY_TURNS * 2) {
      history = history.slice(-MAX_HISTORY_TURNS * 2);
    }

    // Debug logging (only in development)
    if (process.env.NODE_ENV === 'development') {
      console.log(`[Chat API] History length: ${history.length} messages`);
      console.log(`[Chat API] Last message: ${lastMessage.content.substring(0, 50)}...`);
    }

    // Get MCP tools from enabled servers and create tool name to server ID mapping
    const mcpTools: unknown[] = [];
    const toolToServerMap = new Map<string, string>(); // tool name -> serverId
    
    if (enabledMCPServerIds.length > 0) {
      for (const serverId of enabledMCPServerIds) {
        if (mcpClientManager.isConnected(serverId)) {
          const client = mcpClientManager.getClient(serverId);
          if (client) {
            try {
              // Get tools list to map tool names to server IDs
              const toolsResult = await client.listTools();
              for (const tool of toolsResult.tools) {
                toolToServerMap.set(tool.name, serverId);
              }
              
              // mcpToTool는 하나 이상의 Client를 받을 수 있음
              mcpTools.push(mcpToTool(client));
            } catch (error) {
              console.error(`Failed to convert MCP client ${serverId} to tool:`, error);
            }
          }
        }
      }
    }

    // Create chat session with history (empty array is fine for first message)
    const chatConfig = {
      model: 'gemini-2.0-flash-001',
      history: history.length > 0 ? history : undefined,
    } as {
      model: string;
      history?: unknown[];
      config?: {
        tools: unknown[];
        toolConfig: {
          functionCallingConfig: {
            mode: FunctionCallingConfigMode;
          };
        };
      };
    };

    // Add MCP tools if available
    if (mcpTools.length > 0) {
      chatConfig.config = {
        tools: mcpTools,
        toolConfig: {
          functionCallingConfig: {
            mode: FunctionCallingConfigMode.AUTO,
          },
        },
      };
    }

    const chat = ai.chats.create(chatConfig as Parameters<typeof ai.chats.create>[0]);

    // Prepare the last message with attachments
    const lastMessageParts = messageToParts(lastMessage);
    
    // Stream the response
    // Note: Gemini API supports parts array for multimodal input
    const stream = await chat.sendMessageStream({
      message: lastMessageParts,
    } as Parameters<typeof chat.sendMessageStream>[0]);

    // Create a ReadableStream for SSE
    const encoder = new TextEncoder();
    const readableStream = new ReadableStream({
      async start(controller) {
        try {
          const functionCalls: Array<{ id: string; name: string; arguments: Record<string, unknown> }> = [];
          let accumulatedText = '';
          
          // First pass: collect text and function calls from stream
          const functionCallMap = new Map<string, { id: string; name: string; arguments: Record<string, unknown> }>(); // id -> function call info
          
          for await (const chunk of stream) {
            // Extract text from candidates/parts to avoid warnings when functionCall/functionResponse are present
            let text = '';
            const chunkAny = chunk as unknown as Record<string, unknown>;
            
            // Try to extract text from candidates first (standard Gemini API structure)
            if (chunkAny.candidates && Array.isArray(chunkAny.candidates)) {
              for (const candidate of chunkAny.candidates) {
                if (candidate.content && candidate.content.parts) {
                  for (const part of candidate.content.parts) {
                    if (part.text) {
                      text += part.text;
                    }
                  }
                }
              }
            } else if (chunkAny.parts && Array.isArray(chunkAny.parts)) {
              // Fallback: try parts directly
              for (const part of chunkAny.parts) {
                if (part.text) {
                  text += part.text;
                }
              }
            } else if (chunk.text) {
              // Last fallback: use text property (may cause warnings but will work)
              try {
                text = chunk.text;
              } catch (e) {
                // Ignore warnings about non-text parts
                console.warn('Warning extracting text from chunk:', e);
              }
            }
            
            if (text) {
              accumulatedText += text;
            }
            
            // Extract function calls from chunk if available
            if (chunk.functionCalls && Array.isArray(chunk.functionCalls)) {
              for (const fc of chunk.functionCalls) {
                if (!fc.name) {
                  continue; // Skip function calls without name
                }
                
                // Store function call with its ID if available
                const fcId = fc.id || `fc_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
                const fcInfo = {
                  id: fcId,
                  name: fc.name,
                  arguments: fc.args || {},
                };
                
                // Avoid duplicates by ID or by name+args
                const existingIndex = functionCalls.findIndex(
                  (existing) => existing.id === fcId || 
                  (existing.name === fc.name && 
                   JSON.stringify(existing.arguments) === JSON.stringify(fc.args || {}))
                );
                if (existingIndex === -1) {
                  functionCalls.push(fcInfo);
                  functionCallMap.set(fcId, fcInfo);
                }
              }
            }
            
            // Send text chunks as they arrive
            if (text) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text })}\n\n`));
            }
          }
          
          // Execute function calls if any
          if (functionCalls.length > 0) {
            // Send function calls to client
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ functionCalls })}\n\n`));
            
            // Execute function calls and get results
            const functionResults: Array<{ id: string; name: string; response: { error?: string; success: boolean; result?: unknown; text?: string; images?: Array<{ data: string; mimeType: string }> } | string }> = [];
            for (const fc of functionCalls) {
              if (!fc.name) {
                console.error('Function call missing name');
                continue;
              }
              
              const serverId = toolToServerMap.get(fc.name);
              if (!serverId) {
                console.error(`No server found for tool: ${fc.name}`);
                functionResults.push({
                  id: fc.id,
                  name: fc.name,
                  response: {
                    error: `Tool ${fc.name} not found in any connected server`,
                    success: false,
                  },
                });
                continue;
              }
              
              const client = mcpClientManager.getClient(serverId);
              if (!client) {
                console.error(`Client not found for server: ${serverId}`);
                functionResults.push({
                  id: fc.id,
                  name: fc.name,
                  response: {
                    error: `Server ${serverId} is not connected`,
                    success: false,
                  },
                });
                continue;
              }
              
              try {
                const result = await client.callTool({
                  name: fc.name,
                  arguments: fc.arguments,
                });
                
                 // Log tool call result for debugging
                if (process.env.NODE_ENV === 'development') {
                  const contentTypes = Array.isArray(result.content) 
                    ? result.content.map((c: { type?: string }) => c.type) 
                    : [];
                  console.log(`[MCP Tool] ${fc.name} result:`, {
                    isError: result.isError,
                    hasContent: !!result.content,
                    contentTypes,
                  });
                }
                
                // Convert MCP result to Gemini function response format
                // Gemini function response expects the result as a Struct (JSON object), NOT a string
                let responseValue: { text?: string; images?: Array<{ data: string; mimeType: string }>; success: boolean; error?: string; result?: unknown };
                
                if (result.content && Array.isArray(result.content)) {
                  // Check if there are images in the result
                  const images = result.content.filter((c: { type?: string }) => c.type === 'image') as Array<{ data: string; mimeType?: string }>;
                  const texts = result.content.filter((c: { type?: string }) => c.type === 'text') as Array<{ text?: string }>;
                  
                  if (images.length > 0) {
                    // If there are images, include them in the response
                    responseValue = {
                      text: texts.map((t) => t.text || '').join('\n'),
                      images: images.map((img) => ({
                        data: img.data,
                        mimeType: img.mimeType || 'image/png',
                      })),
                      success: true,
                    };
                  } else {
                    // Text-only response - wrap in object
                    const textResult = texts.map((t) => t.text || '').join('\n');
                    
                    // Check if it's an error (either isError flag or error-like text)
                    const isError = result.isError || 
                                   (textResult && (
                                     textResult.toLowerCase().includes('error') ||
                                     textResult.toLowerCase().includes('failed') ||
                                     textResult.toLowerCase().includes('cannot') ||
                                     textResult.toLowerCase().includes('unable') ||
                                     textResult.toLowerCase().includes('authenticate') ||
                                     textResult.toLowerCase().includes('authentication')
                                   ));
                    
                    if (isError) {
                      // Enhance authentication error messages
                      let errorMessage = textResult || 'Error occurred';
                      if (errorMessage.toLowerCase().includes('authenticate') || 
                          errorMessage.toLowerCase().includes('authentication')) {
                        errorMessage = `인증 실패: ${errorMessage}\n\n가능한 원인:\n- MCP 서버의 API 키 또는 토큰이 설정되지 않았습니다\n- 환경 변수(env)에 필요한 인증 정보가 없습니다\n- API 키가 만료되었거나 잘못되었습니다\n\n해결 방법:\n1. MCP 서버 설정에서 환경 변수(env)에 API 키를 추가하세요\n2. 예: {"HUGGINGFACE_API_KEY": "your-api-key"}\n3. 서버를 재연결하세요`;
                      }
                      
                      responseValue = {
                        error: errorMessage,
                        success: false,
                      };
                    } else {
                      responseValue = {
                        result: textResult || 'Success',
                        success: true,
                      };
                    }
                  }
                } else {
                  // No content - create object response
                  responseValue = {
                    error: result.isError ? 'Error occurred' : undefined,
                    result: result.isError ? undefined : 'Success',
                    success: !result.isError,
                  };
                }
                
                functionResults.push({
                  id: fc.id,
                  name: fc.name,
                  response: responseValue, // Always an object
                });
              } catch (error) {
                console.error(`[MCP Tool] Error calling tool ${fc.name}:`, error);
                const errorMessage = error instanceof Error ? error.message : 'Unknown error';
                
                // Enhance authentication error messages
                let enhancedErrorMessage = errorMessage;
                if (errorMessage.toLowerCase().includes('authenticate') || 
                    errorMessage.toLowerCase().includes('authentication')) {
                  enhancedErrorMessage = `인증 실패: ${errorMessage}\n\n가능한 원인:\n- MCP 서버의 API 키 또는 토큰이 설정되지 않았습니다\n- 환경 변수(env)에 필요한 인증 정보가 없습니다\n- API 키가 만료되었거나 잘못되었습니다\n\n해결 방법:\n1. MCP 서버 설정에서 환경 변수(env)에 API 키를 추가하세요\n2. 예: {"HUGGINGFACE_API_KEY": "your-api-key"}\n3. 서버를 재연결하세요`;
                }
                
                // Error response must also be an object (Struct), not a string
                functionResults.push({
                  id: fc.id,
                  name: fc.name,
                  response: {
                    error: enhancedErrorMessage,
                    success: false,
                  },
                });
              }
            }
            
            // Send function results to client
            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ functionResults })}\n\n`));
            
            // Send function results back to Gemini to get final response
            try {
              // Create function response parts in the correct format for Gemini API
              const functionResponseParts: Array<{ functionResponse?: { name: string; response: unknown; id: string }; inlineData?: { mimeType: string; data: string } }> = [];
              
              for (const fr of functionResults) {
                // Prepare response value - Gemini expects the response as a Struct (JSON object)
                // NOT a string! It must be a JSON-serializable object
                let responseValue: { text?: string; success: boolean; error?: string; result?: unknown };
                
                // If response contains images, we need to handle them specially
                if (fr.response && typeof fr.response === 'object' && fr.response.images) {
                  // For images, we'll include them as inline data parts and text as function response
                  // First, add image parts
                  for (const img of fr.response.images) {
                    functionResponseParts.push({
                      inlineData: {
                        mimeType: img.mimeType || 'image/png',
                        data: img.data,
                      },
                    });
                  }
                  // Then add function response with text as an object
                  responseValue = {
                    text: fr.response.text || 'Image generated successfully',
                    success: true,
                  };
                } else {
                  // For text-only responses, wrap in an object
                  // Gemini API requires response to be a Struct (object), not a string
                  if (typeof fr.response === 'string') {
                    // Check if it's an error message
                    if (fr.response.startsWith('Error:') || fr.response.toLowerCase().includes('error') || fr.response.toLowerCase().includes('failed')) {
                      responseValue = {
                        error: fr.response,
                        success: false,
                      };
                    } else {
                      responseValue = {
                        result: fr.response,
                        success: true,
                      };
                    }
                  } else if (typeof fr.response === 'object') {
                    // Already an object, use as is but ensure it's a valid Struct
                    responseValue = fr.response;
                  } else {
                    // Fallback: wrap in object
                    responseValue = {
                      result: String(fr.response),
                      success: true,
                    };
                  }
                }
                
                // Create function response part
                // Gemini API expects functionResponse with id (if available), name and response fields
                const functionResponsePart: { functionResponse: { name: string; response: unknown; id: string } } = {
                  functionResponse: {
                    name: fr.name,
                    response: responseValue, // Must be an object (Struct), not a string
                    id: fr.id,
                  },
                };
                
                functionResponseParts.push(functionResponsePart);
              }
              
              const followUpStream = await chat.sendMessageStream({
                message: functionResponseParts,
              } as Parameters<typeof chat.sendMessageStream>[0]);
              
              // Stream the final response
              for await (const chunk of followUpStream) {
                // Extract text from candidates/parts to avoid warnings when functionCall/functionResponse are present
                let text = '';
                const chunkAny = chunk as unknown as Record<string, unknown>;
                
                // Try to extract text from candidates first (standard Gemini API structure)
                if (chunkAny.candidates && Array.isArray(chunkAny.candidates)) {
                  for (const candidate of chunkAny.candidates) {
                    if (candidate.content && candidate.content.parts) {
                      for (const part of candidate.content.parts) {
                        if (part.text) {
                          text += part.text;
                        }
                      }
                    }
                  }
                } else if (chunkAny.parts && Array.isArray(chunkAny.parts)) {
                  // Fallback: try parts directly
                  for (const part of chunkAny.parts) {
                    if (part.text) {
                      text += part.text;
                    }
                  }
                } else if (chunk.text) {
                  // Last fallback: use text property (may cause warnings but will work)
                  try {
                    text = chunk.text;
                  } catch (e) {
                    // Ignore warnings about non-text parts
                    console.warn('Warning extracting text from chunk:', e);
                  }
                }
                
                if (text) {
                  controller.enqueue(encoder.encode(`data: ${JSON.stringify({ text })}\n\n`));
                }
              }
            } catch (error) {
              console.error('Error sending function results to Gemini:', error);
              console.error('Function results that caused error:', JSON.stringify(functionResults, null, 2));
              console.error('Error details:', error instanceof Error ? error.stack : error);
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ 
                text: '\n\n함수 실행은 완료되었지만 최종 응답 생성 중 오류가 발생했습니다.' 
              })}\n\n`));
            }
          }
          
          // Send done signal
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
        } catch (error) {
          console.error('Streaming error:', error);
          const errorData = `data: ${JSON.stringify({ error: 'Streaming failed' })}\n\n`;
          controller.enqueue(encoder.encode(errorData));
          controller.close();
        }
      },
    });

    return new Response(readableStream, {
      headers: {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
      },
    });
  } catch (error) {
    console.error('Chat API error:', error);
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}

