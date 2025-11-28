import { GoogleGenAI } from '@google/genai';
import { NextRequest } from 'next/server';

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
});

export async function POST(request: NextRequest) {
  try {
    let messages: any[];
    let attachments: any[] = [];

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
    } else {
      const body = await request.json();
      messages = body.messages;
      attachments = body.attachments || [];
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
    const messageToParts = (msg: any) => {
      const parts: any[] = [];
      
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

    // Create chat session with history (empty array is fine for first message)
    const chat = ai.chats.create({
      model: 'gemini-2.0-flash-001',
      history: history.length > 0 ? history : undefined,
    });

    // Prepare the last message with attachments
    const lastMessageParts = messageToParts(lastMessage);
    
    // Stream the response
    // Note: Gemini API supports parts array for multimodal input
    const stream = await chat.sendMessageStream({
      message: lastMessageParts as any,
    } as any);

    // Create a ReadableStream for SSE
    const encoder = new TextEncoder();
    const readableStream = new ReadableStream({
      async start(controller) {
        try {
          for await (const chunk of stream) {
            const text = chunk.text || '';
            if (text) {
              // Send chunk as SSE format
              const data = `data: ${JSON.stringify({ text })}\n\n`;
              controller.enqueue(encoder.encode(data));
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

