'use client';

import { useState, useEffect, useRef } from 'react';
import { Send, Bot, User, History, Paperclip, X, File, Trash2, Server, Settings, Wrench } from 'lucide-react';
import { Streamdown } from 'streamdown';
import ChatHistorySidebar from '@/components/ChatHistorySidebar';
import ProjectSelector from '@/components/ProjectSelector';
import FunctionCallCard from '@/components/FunctionCallCard';
import { useMCP } from '@/contexts/MCPContext';
import {
  type Message,
  type Attachment,
  type FunctionCall,
  type ChatSession,
  type Project,
  loadChatSessions,
  saveChatSessions,
  createNewSession,
  updateSessionTitle,
  clearAllSessions,
  addSessionToProject,
  deleteSession,
} from '@/lib/chat-storage';
import { migrateLocalStorageToSupabase } from '@/lib/migrate-localstorage';

export default function Home() {
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState<string | null>(null);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<Attachment[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [isMigrating, setIsMigrating] = useState(true);
  const [enabledMCPServers, setEnabledMCPServers] = useState<Set<string>>(new Set());
  const [isMCPToolsOpen, setIsMCPToolsOpen] = useState(false);
  const mcpToolsRef = useRef<HTMLDivElement>(null);
  
  // MCP Context
  const { servers } = useMCP();

  // Close MCP tools panel when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (mcpToolsRef.current && !mcpToolsRef.current.contains(event.target as Node)) {
        setIsMCPToolsOpen(false);
      }
    };

    if (isMCPToolsOpen) {
      document.addEventListener('mousedown', handleClickOutside);
      return () => {
        document.removeEventListener('mousedown', handleClickOutside);
      };
    }
  }, [isMCPToolsOpen]);

  // Load sessions from Supabase on mount and migrate from localStorage if needed
  useEffect(() => {
    const initializeData = async () => {
      try {
        // 먼저 localStorage에서 Supabase로 마이그레이션 시도
        await migrateLocalStorageToSupabase();

        // Supabase에서 데이터 로드
        const data = await loadChatSessions();
        
        setProjects(data.projects || []);
        setCurrentProjectId(data.currentProjectId ?? null);
        
        // If no sessions exist, create a new one
        if (data.sessions.length === 0) {
          const newSession = createNewSession();
          const newData = {
            sessions: [newSession],
            currentSessionId: newSession.id,
            projects: data.projects || [],
            currentProjectId: data.currentProjectId ?? null,
          };
          setSessions([newSession]);
          setCurrentSessionId(newSession.id);
          setMessages([]);
          await saveChatSessions(newData);
        } else {
          setSessions(data.sessions);
          setCurrentSessionId(data.currentSessionId);

          // Load current session messages
          if (data.currentSessionId) {
            const session = data.sessions.find((s) => s.id === data.currentSessionId);
            if (session) {
              setMessages(session.messages);
            } else {
              // If current session doesn't exist, use first session
              const firstSession = data.sessions[0];
              setCurrentSessionId(firstSession.id);
              setMessages(firstSession.messages);
              await saveChatSessions({
                sessions: data.sessions,
                currentSessionId: firstSession.id,
                projects: data.projects || [],
                currentProjectId: data.currentProjectId ?? null,
              });
            }
          } else {
            // If no current session, use first session
            const firstSession = data.sessions[0];
            setCurrentSessionId(firstSession.id);
            setMessages(firstSession.messages);
            await saveChatSessions({
              sessions: data.sessions,
              currentSessionId: firstSession.id,
              projects: data.projects || [],
              currentProjectId: data.currentProjectId ?? null,
            });
          }
        }
      } catch (error) {
        console.error('Failed to initialize data:', error);
      } finally {
        setIsMigrating(false);
      }
    };

    initializeData();
  }, []);

  // Save current session to Supabase whenever messages change
  useEffect(() => {
    if (currentSessionId && messages.length >= 0 && !isMigrating) {
      const saveData = async () => {
        const updatedSessions = sessions.map((session) => {
          if (session.id === currentSessionId) {
            const updated = {
              ...session,
              messages,
              updatedAt: Date.now(),
            };
            // Update title if it's still "새 대화" and there's a user message
            return updateSessionTitle(updated);
          }
          return session;
        });

        setSessions(updatedSessions);

        const data = await loadChatSessions();
        await saveChatSessions({
          sessions: updatedSessions,
          currentSessionId,
          projects: data.projects || [],
          currentProjectId: data.currentProjectId ?? null,
        });
      };
      saveData();
    }
  }, [messages, currentSessionId, isMigrating]);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const convertFileToBase64 = (file: File): Promise<Attachment> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const base64 = reader.result as string;
        // Remove data URL prefix (e.g., "data:image/png;base64,")
        const base64Data = base64.split(',')[1] || base64;
        resolve({
          name: file.name,
          type: file.type,
          size: file.size,
          data: base64Data,
        });
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    try {
      const fileArray = Array.from(files);
      const convertedFiles = await Promise.all(
        fileArray.map((file) => convertFileToBase64(file))
      );
      setSelectedFiles((prev) => [...prev, ...convertedFiles]);
    } catch (error) {
      console.error('Error reading file:', error);
      alert('파일을 읽는 중 오류가 발생했습니다.');
    }

    // Reset input to allow selecting the same file again
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleRemoveFile = (index: number) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
  };

  const formatFileSize = (bytes: number): string => {
    if (bytes < 1024) return `${bytes}B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)}KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)}MB`;
  };

  const isImageFile = (type: string): boolean => {
    return type.startsWith('image/');
  };

  const sendMessage = async () => {
    if ((!input.trim() && selectedFiles.length === 0) || isLoading) return;

    const userMessage: Message = {
      id: Date.now().toString(),
      role: 'user',
      content: input.trim() || '',
      attachments: selectedFiles.length > 0 ? [...selectedFiles] : undefined,
    };

    // Optimistic update
    const updatedMessages = [...messages, userMessage];
    setMessages(updatedMessages);
    setInput('');
    setSelectedFiles([]);
    setIsLoading(true);

    // Create assistant message placeholder
    const assistantId = (Date.now() + 1).toString();
    const assistantMessage: Message = {
      id: assistantId,
      role: 'assistant',
      content: '',
    };
    setMessages([...updatedMessages, assistantMessage]);

    try {
      // Prepare messages for API call
      // Filter out empty messages and validate format
      const messagesToSend = updatedMessages
        .filter((m) => {
          // Validate message structure
          if (!m || typeof m !== 'object') return false;
          if (!m.role || (m.role !== 'user' && m.role !== 'assistant')) return false;
          // Message is valid if it has content or attachments
          const hasContent = m.content && typeof m.content === 'string' && m.content.trim().length > 0;
          const hasAttachments = m.attachments && Array.isArray(m.attachments) && m.attachments.length > 0;
          return hasContent || hasAttachments;
        })
        .map((m) => ({
          role: m.role,
          content: (m.content || '').trim(),
          attachments: m.attachments,
        }));

      // Debug logging (only in development)
      if (process.env.NODE_ENV === 'development') {
        console.log(`[Chat] Sending ${messagesToSend.length} messages to API`);
        console.log(`[Chat] History: ${messagesToSend.length - 1} previous messages`);
      }

      // Prepare FormData if there are attachments
      let requestBody: FormData | string;
      let headers: HeadersInit;

      if (selectedFiles.length > 0) {
        const formData = new FormData();
        formData.append('messages', JSON.stringify(messagesToSend));
        formData.append('enabledMCPServers', JSON.stringify(Array.from(enabledMCPServers)));
        selectedFiles.forEach((file, index) => {
          formData.append(`file_${index}`, JSON.stringify(file));
        });
        requestBody = formData;
        headers = {};
      } else {
        requestBody = JSON.stringify({
          messages: messagesToSend,
          enabledMCPServers: Array.from(enabledMCPServers),
        });
        headers = {
          'Content-Type': 'application/json',
        };
      }

      const response = await fetch('/api/chat', {
        method: 'POST',
        headers,
        body: requestBody,
      });

      if (!response.ok) {
        throw new Error('Failed to get response');
      }

      const reader = response.body?.getReader();
      const decoder = new TextDecoder();

      if (!reader) {
        throw new Error('No response body');
      }

      let accumulatedText = '';
      const accumulatedFunctionCalls: Array<{ id?: string; name: string; arguments: Record<string, unknown> }> = [];
      const accumulatedFunctionResults: Map<string, { error?: string; images?: unknown[]; result?: unknown; text?: string }> = new Map(); // id -> result

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value);
        const lines = chunk.split('\n');

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.slice(6);
            if (data === '[DONE]') {
              setIsLoading(false);
              return;
            }

            try {
              const parsed = JSON.parse(data);
              if (parsed.text) {
                accumulatedText += parsed.text;
              }
              if (parsed.functionCalls && Array.isArray(parsed.functionCalls)) {
                // Merge function calls, avoiding duplicates
                for (const fc of parsed.functionCalls) {
                  const existingIndex = accumulatedFunctionCalls.findIndex(
                    (existing) => existing.id === fc.id || 
                    (existing.name === fc.name && 
                     JSON.stringify(existing.arguments) === JSON.stringify(fc.arguments))
                  );
                  if (existingIndex === -1) {
                    accumulatedFunctionCalls.push(fc);
                  } else {
                    // Update existing with ID if available
                    if (fc.id && !accumulatedFunctionCalls[existingIndex].id) {
                      accumulatedFunctionCalls[existingIndex].id = fc.id;
                    }
                  }
                }
              }
              
              // Handle function results
              if (parsed.functionResults && Array.isArray(parsed.functionResults)) {
                for (const fr of parsed.functionResults) {
                  if (fr.id) {
                    accumulatedFunctionResults.set(fr.id, fr.response);
                  }
                }
              }
              
              // Update message with text, function calls, and results
              setMessages((prev) =>
                prev.map((msg) => {
                  if (msg.id !== assistantId) return msg;
                  
                  // Merge function calls with their results
                  const functionCallsWithResults = accumulatedFunctionCalls.length > 0 
                    ? accumulatedFunctionCalls.map((fc) => {
                        const result = fc.id ? accumulatedFunctionResults.get(fc.id) : null;
                        const functionCall: FunctionCall = {
                          name: fc.name,
                          arguments: fc.arguments,
                        };
                        
                        // Add result or error
                        if (result) {
                          if (result.error) {
                            functionCall.error = typeof result.error === 'string' 
                              ? result.error 
                              : JSON.stringify(result.error);
                          } else if (result.images && Array.isArray(result.images)) {
                            // Store images in result
                            functionCall.result = result;
                          } else {
                            functionCall.result = result.result || result.text || result;
                          }
                        }
                        
                        return functionCall;
                      })
                    : undefined;
                  
                  // Extract images from function results to attachments
                  const imagesFromResults: Attachment[] = [];
                  for (const fr of Array.from(accumulatedFunctionResults.values())) {
                    if (fr && typeof fr === 'object' && 'images' in fr && Array.isArray(fr.images)) {
                      for (const img of fr.images) {
                        if (img && typeof img === 'object' && 'data' in img) {
                          imagesFromResults.push({
                            name: `generated-image-${Date.now()}.png`,
                            type: (img as { mimeType?: string }).mimeType || 'image/png',
                            size: 0,
                            data: (img as { data: string }).data,
                          });
                        }
                      }
                    }
                  }
                  
                  return {
                    ...msg,
                    content: accumulatedText,
                    functionCalls: functionCallsWithResults,
                    attachments: imagesFromResults.length > 0 ? imagesFromResults : msg.attachments,
                  };
                })
              );
              
              if (parsed.error) {
                throw new Error(parsed.error);
              }
            } catch (e) {
              // Ignore JSON parse errors for incomplete chunks
            }
          }
        }
      }

      setIsLoading(false);
    } catch (error) {
      console.error('Error sending message:', error);
      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === assistantId
            ? { ...msg, content: '오류가 발생했습니다. 다시 시도해주세요.' }
            : msg
        )
      );
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const handleSelectSession = async (sessionId: string) => {
    // 최신 데이터를 로드하여 세션 정보 보장
    const data = await loadChatSessions();
    const session = data.sessions.find((s) => s.id === sessionId);
    if (session) {
      setCurrentSessionId(sessionId);
      setMessages(session.messages);
      setSessions(data.sessions);
      setProjects(data.projects || []);
      await saveChatSessions({
        sessions: data.sessions,
        currentSessionId: sessionId,
        projects: data.projects || [],
        currentProjectId: data.currentProjectId ?? null,
      });
    }
  };

  const handleNewSession = async () => {
    // 최신 데이터를 먼저 로드하여 현재 프로젝트 ID 확인
    const data = await loadChatSessions();
    const currentProjectId = data.currentProjectId;
    
    console.log('[handleNewSession] 현재 프로젝트 ID:', currentProjectId);
    console.log('[handleNewSession] 현재 세션 수:', data.sessions.length);
    
    // 새 세션 생성 시 현재 프로젝트 ID를 바로 설정
    const newSession: ChatSession = {
      ...createNewSession(),
      projectId: currentProjectId || null,
    };
    
    console.log('[handleNewSession] 새 세션 생성:', {
      id: newSession.id,
      projectId: newSession.projectId,
    });
    
    const updatedSessions = [newSession, ...data.sessions];
    setSessions(updatedSessions);
    setCurrentSessionId(newSession.id);
    setMessages([]);
    
    // 세션을 먼저 저장 (projectId 포함)
    const updatedData = {
      sessions: updatedSessions,
      currentSessionId: newSession.id,
      projects: data.projects || [],
      currentProjectId: currentProjectId,
    };
    
    await saveChatSessions(updatedData);
    console.log('[handleNewSession] 세션 저장 완료 (projectId:', newSession.projectId, ')');
    
    // 현재 프로젝트가 있으면 프로젝트의 sessionIds도 업데이트
    if (currentProjectId) {
      console.log('[handleNewSession] 프로젝트에 세션 추가:', currentProjectId);
      await addSessionToProject(newSession.id, currentProjectId);
      console.log('[handleNewSession] 프로젝트에 세션 추가 완료');
    }
    
    // 최신 데이터를 다시 로드하여 동기화 보장
    const refreshedData = await loadChatSessions();
    console.log('[handleNewSession] 데이터 재로드 완료:', {
      세션수: refreshedData.sessions.length,
      프로젝트수: refreshedData.projects.length,
      프로젝트별세션: refreshedData.projects.map(p => ({
        id: p.id,
        title: p.title,
        sessionIds: p.sessionIds,
        실제세션수: refreshedData.sessions.filter(s => s.projectId === p.id).length,
        실제세션목록: refreshedData.sessions.filter(s => s.projectId === p.id).map(s => ({ id: s.id, title: s.title })),
      })),
      모든세션projectId: refreshedData.sessions.map(s => ({ id: s.id, title: s.title, projectId: s.projectId })),
    });
    setProjects(refreshedData.projects || []);
    setSessions(refreshedData.sessions || []);
  };

  const handleDeleteSession = async (sessionId: string) => {
    // Supabase에서 세션 삭제 (프로젝트의 sessionIds도 업데이트됨)
    await deleteSession(sessionId);

    // 최신 데이터를 로드하여 세션과 프로젝트 동기화 보장
    const data = await loadChatSessions();
    setSessions(data.sessions || []);
    setProjects(data.projects || []);

    // If deleted session was current, switch to another or create new
    if (currentSessionId === sessionId) {
      if (data.sessions.length > 0) {
        const nextSession = data.sessions[0];
        setCurrentSessionId(nextSession.id);
        setMessages(nextSession.messages);
        await saveChatSessions({
          sessions: data.sessions,
          currentSessionId: nextSession.id,
          projects: data.projects || [],
          currentProjectId: data.currentProjectId ?? null,
        });
      } else {
        const newSession = createNewSession();
        const newSessions = [newSession];
        setSessions(newSessions);
        setCurrentSessionId(newSession.id);
        setMessages([]);
        await saveChatSessions({
          sessions: newSessions,
          currentSessionId: newSession.id,
          projects: data.projects || [],
          currentProjectId: data.currentProjectId ?? null,
        });
      }
    } else {
      await saveChatSessions({
        sessions: data.sessions,
        currentSessionId,
        projects: data.projects || [],
        currentProjectId: data.currentProjectId ?? null,
      });
    }
  };

  const clearChat = () => {
    if (confirm('현재 대화를 삭제하시겠습니까?')) {
      if (currentSessionId) {
        handleDeleteSession(currentSessionId);
      }
    }
  };

  const handleClearAllSessions = async () => {
    if (confirm('모든 채팅 히스토리를 삭제하시겠습니까? 이 작업은 되돌릴 수 없습니다.')) {
      await clearAllSessions();
      const data = await loadChatSessions();
      const newSession = createNewSession();
      setSessions([newSession]);
      setCurrentSessionId(newSession.id);
      setMessages([]);
      setProjects(data.projects || []);
      await saveChatSessions({
        sessions: [newSession],
        currentSessionId: newSession.id,
        projects: data.projects || [],
        currentProjectId: data.currentProjectId ?? null,
      });
    }
  };

  const handleProjectChange = async (projectId: string | null) => {
    // 항상 최신 데이터를 로드하여 세션과 프로젝트 동기화 보장
    const data = await loadChatSessions();
    setCurrentProjectId(projectId);
    setProjects(data.projects || []);
    setSessions(data.sessions || []);
    
    // 현재 프로젝트 상태 업데이트
    await saveChatSessions({
      sessions: data.sessions,
      currentSessionId: data.currentSessionId,
      projects: data.projects,
      currentProjectId: projectId,
    });
    
    // 프로젝트 변경 시 현재 세션이 새 프로젝트에 속하지 않으면 첫 번째 세션 선택
    if (projectId !== null) {
      const projectSessions = data.sessions.filter(
        (s) => s.projectId === projectId
      );
      if (projectSessions.length > 0) {
        const firstSession = projectSessions[0];
        setCurrentSessionId(firstSession.id);
        setMessages(firstSession.messages);
        await saveChatSessions({
          sessions: data.sessions,
          currentSessionId: firstSession.id,
          projects: data.projects,
          currentProjectId: projectId,
        });
      } else {
        // 프로젝트에 세션이 없으면 빈 상태 유지
        setCurrentSessionId(null);
        setMessages([]);
      }
    } else {
      // 기본 프로젝트 선택 시 projectId가 null인 세션들 중 첫 번째 선택
      const defaultSessions = data.sessions.filter(
        (s) => !s.projectId || s.projectId === null
      );
      if (defaultSessions.length > 0) {
        const firstSession = defaultSessions[0];
        setCurrentSessionId(firstSession.id);
        setMessages(firstSession.messages);
        await saveChatSessions({
          sessions: data.sessions,
          currentSessionId: firstSession.id,
          projects: data.projects,
          currentProjectId: null,
        });
      } else {
        setCurrentSessionId(null);
        setMessages([]);
      }
    }
  };

  return (
    <div className="flex h-screen bg-background">
      {/* Sidebar */}
      <ChatHistorySidebar
        isOpen={isSidebarOpen}
        onClose={() => setIsSidebarOpen(false)}
        sessions={sessions}
        projects={projects}
        currentSessionId={currentSessionId}
        currentProjectId={currentProjectId}
        onSelectSession={handleSelectSession}
        onNewSession={handleNewSession}
        onDeleteSession={handleDeleteSession}
        onClearAllSessions={handleClearAllSessions}
        onProjectChange={handleProjectChange}
      />

      {/* Main Content */}
      <div className="flex flex-col flex-1 min-w-0">
        {/* Header */}
        <header className="border-b border-border px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="p-2 rounded-lg hover:bg-muted transition-colors md:hidden"
              title="히스토리"
            >
              <History className="w-5 h-5" />
            </button>
            <Bot className="w-5 h-5" />
            <h1 className="text-lg font-semibold">AI 채팅</h1>
          </div>
          <div className="flex items-center gap-2">
            <ProjectSelector
              currentProjectId={currentProjectId}
              projects={projects}
              onProjectChange={handleProjectChange}
            />
            {/* MCP Tools Toggle */}
            <div className="relative" ref={mcpToolsRef}>
              <button
                onClick={() => setIsMCPToolsOpen(!isMCPToolsOpen)}
                className={`hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg transition-colors text-sm ${
                  enabledMCPServers.size > 0
                    ? 'bg-primary/10 text-primary hover:bg-primary/20'
                    : 'hover:bg-muted'
                }`}
                title="MCP 도구 설정"
              >
                <Wrench className="w-4 h-4" />
                <span>도구</span>
                {enabledMCPServers.size > 0 && (
                  <span className="text-xs bg-primary text-primary-foreground rounded-full px-1.5 py-0.5">
                    {enabledMCPServers.size}
                  </span>
                )}
              </button>
              {isMCPToolsOpen && (
                <div className="absolute right-0 top-full mt-2 w-64 bg-background border border-border rounded-lg shadow-lg z-50 p-3">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-sm font-semibold">MCP 도구 활성화</h3>
                    <button
                      onClick={() => setIsMCPToolsOpen(false)}
                      className="text-muted-foreground hover:text-foreground"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {servers.filter((s) => s.status.connected && s.tools && s.tools.length > 0).length === 0 ? (
                      <p className="text-xs text-muted-foreground text-center py-4">
                        연결된 MCP 서버가 없습니다.
                        <br />
                        <a href="/mcp" className="text-primary hover:underline">
                          MCP 서버 관리
                        </a>
                        에서 서버를 연결하세요.
                      </p>
                    ) : (
                      servers
                        .filter((s) => s.status.connected && s.tools && s.tools.length > 0)
                        .map((server) => (
                          <label
                            key={server.config.id}
                            className="flex items-center gap-2 p-2 rounded hover:bg-muted cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={enabledMCPServers.has(server.config.id)}
                              onChange={(e) => {
                                const newSet = new Set(enabledMCPServers);
                                if (e.target.checked) {
                                  newSet.add(server.config.id);
                                } else {
                                  newSet.delete(server.config.id);
                                }
                                setEnabledMCPServers(newSet);
                              }}
                              className="rounded"
                            />
                            <div className="flex-1 min-w-0">
                              <div className="text-sm font-medium truncate">{server.config.name}</div>
                              <div className="text-xs text-muted-foreground">
                                {server.tools?.length || 0}개 도구
                              </div>
                            </div>
                          </label>
                        ))
                    )}
                  </div>
                </div>
              )}
            </div>
            <a
              href="/mcp"
              className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-muted transition-colors text-sm"
              title="MCP 서버 관리"
            >
              <Server className="w-4 h-4" />
              <span>MCP</span>
            </a>
            <button
              onClick={() => setIsSidebarOpen(!isSidebarOpen)}
              className="hidden md:flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-muted transition-colors text-sm"
              title="히스토리"
            >
              <History className="w-4 h-4" />
              <span>히스토리</span>
            </button>
            {sessions.length > 0 && (
              <button
                onClick={handleClearAllSessions}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-muted transition-colors text-sm text-destructive"
                title="모든 히스토리 삭제"
              >
                <Trash2 className="w-4 h-4" />
                <span className="hidden sm:inline">전체 삭제</span>
              </button>
            )}
            {messages.length > 0 && (
              <button
                onClick={clearChat}
                className="text-sm text-muted-foreground hover:text-foreground transition-colors"
              >
                채팅 삭제
              </button>
            )}
          </div>
        </header>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-6 space-y-4 scroll-smooth">
        {messages.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground">
            <Bot className="w-12 h-12 mb-4 opacity-50" />
            <p className="text-lg">안녕하세요! 무엇을 도와드릴까요?</p>
          </div>
        ) : (
          <>
            {messages.map((message) => (
              <div
                key={message.id}
                className={`flex gap-3 ${
                  message.role === 'user' ? 'justify-end' : 'justify-start'
                }`}
              >
                {message.role === 'assistant' && (
                  <div className="w-8 h-8 rounded-full bg-primary/10 flex items-center justify-center flex-shrink-0">
                    <Bot className="w-4 h-4 text-primary" />
                  </div>
                )}
                <div
                  className={`max-w-[85%] sm:max-w-[80%] rounded-lg px-4 py-2 ${
                    message.role === 'user'
                      ? 'bg-primary text-primary-foreground'
                      : 'bg-muted'
                  }`}
                >
                  {message.role === 'assistant' ? (
                    <div className="space-y-2">
                      {message.functionCalls && message.functionCalls.length > 0 && (
                        <div className="space-y-2">
                          {message.functionCalls.map((fc, idx) => (
                            <FunctionCallCard key={idx} functionCall={fc} />
                          ))}
                        </div>
                      )}
                      {message.attachments && message.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-2">
                          {message.attachments.map((attachment, idx) => (
                            <div
                              key={idx}
                              className="relative rounded-lg overflow-hidden border border-border/50 bg-background/50"
                            >
                              {isImageFile(attachment.type) ? (
                                <img
                                  src={`data:${attachment.type};base64,${attachment.data}`}
                                  alt={attachment.name}
                                  className="max-w-[400px] max-h-[400px] object-contain"
                                />
                              ) : (
                                <div className="flex items-center gap-2 px-3 py-2">
                                  <File className="w-4 h-4 flex-shrink-0" />
                                  <div className="min-w-0">
                                    <p className="text-xs font-medium truncate">
                                      {attachment.name}
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                      {formatFileSize(attachment.size)}
                                    </p>
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="markdown-content text-sm sm:text-base [&_*]:text-foreground [&_p]:my-2 [&_p:first-child]:mt-0 [&_p:last-child]:mb-0 [&_ul]:my-2 [&_ul]:ml-4 [&_ul]:list-disc [&_ol]:my-2 [&_ol]:ml-4 [&_ol]:list-decimal [&_li]:my-1 [&_h1]:text-xl [&_h1]:font-bold [&_h1]:my-3 [&_h1]:mt-4 [&_h2]:text-lg [&_h2]:font-semibold [&_h2]:my-2 [&_h2]:mt-3 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:my-2 [&_a]:text-primary [&_a]:underline [&_a:hover]:no-underline [&_code]:bg-muted-foreground/10 [&_code]:text-foreground [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:rounded [&_code]:text-sm [&_code]:font-mono [&_pre]:bg-muted-foreground/5 [&_pre]:border [&_pre]:border-border [&_pre]:rounded-lg [&_pre]:p-4 [&_pre]:overflow-x-auto [&_pre]:my-3 [&_pre_code]:bg-transparent [&_pre_code]:p-0 [&_blockquote]:border-l-4 [&_blockquote]:border-border [&_blockquote]:pl-4 [&_blockquote]:italic [&_blockquote]:my-3 [&_table]:w-full [&_table]:border-collapse [&_table]:my-3 [&_th]:border [&_th]:border-border [&_th]:px-3 [&_th]:py-2 [&_th]:bg-muted [&_td]:border [&_td]:border-border [&_td]:px-3 [&_td]:py-2">
                        <Streamdown
                          parseIncompleteMarkdown={true}
                          controls={{ code: true, table: false, mermaid: false }}
                          isAnimating={isLoading && message.id === messages[messages.length - 1]?.id}
                        >
                          {message.content || '...'}
                        </Streamdown>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {message.content && (
                        <p className="whitespace-pre-wrap break-words text-sm sm:text-base">
                          {message.content}
                        </p>
                      )}
                      {message.attachments && message.attachments.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-2">
                          {message.attachments.map((attachment, idx) => (
                            <div
                              key={idx}
                              className="relative rounded-lg overflow-hidden border border-border/50 bg-background/50"
                            >
                              {isImageFile(attachment.type) ? (
                                <img
                                  src={`data:${attachment.type};base64,${attachment.data}`}
                                  alt={attachment.name}
                                  className="max-w-[200px] max-h-[200px] object-contain"
                                />
                              ) : (
                                <div className="flex items-center gap-2 px-3 py-2">
                                  <File className="w-4 h-4 flex-shrink-0" />
                                  <div className="min-w-0">
                                    <p className="text-xs font-medium truncate">
                                      {attachment.name}
                                    </p>
                                    <p className="text-xs text-muted-foreground">
                                      {formatFileSize(attachment.size)}
                                    </p>
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
                {message.role === 'user' && (
                  <div className="w-8 h-8 rounded-full bg-primary flex items-center justify-center flex-shrink-0">
                    <User className="w-4 h-4 text-primary-foreground" />
                  </div>
                )}
              </div>
            ))}
            <div ref={messagesEndRef} />
          </>
        )}
      </div>

      {/* Input Area */}
      <div className="border-t border-border px-4 py-4">
        {selectedFiles.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {selectedFiles.map((file, index) => (
              <div
                key={index}
                className="relative rounded-lg overflow-hidden border border-border bg-muted/50"
              >
                {isImageFile(file.type) ? (
                  <div className="relative">
                    <img
                      src={`data:${file.type};base64,${file.data}`}
                      alt={file.name}
                      className="w-20 h-20 object-cover"
                    />
                    <button
                      onClick={() => handleRemoveFile(index)}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-background/80 hover:bg-background flex items-center justify-center transition-colors"
                      aria-label="파일 삭제"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 px-3 py-2 pr-8">
                    <File className="w-4 h-4 flex-shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate max-w-[120px]">
                        {file.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {formatFileSize(file.size)}
                      </p>
                    </div>
                    <button
                      onClick={() => handleRemoveFile(index)}
                      className="absolute top-1 right-1 w-5 h-5 rounded-full bg-background/80 hover:bg-background flex items-center justify-center transition-colors"
                      aria-label="파일 삭제"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        <div className="flex gap-2 items-end">
          <input
            ref={fileInputRef}
            type="file"
            multiple
            onChange={handleFileSelect}
            className="hidden"
            accept="image/*,.pdf,.txt,.doc,.docx"
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isLoading}
            className="w-12 h-12 rounded-lg border border-input bg-background hover:bg-muted transition-colors flex items-center justify-center disabled:opacity-50 disabled:cursor-not-allowed flex-shrink-0"
            title="파일 첨부"
          >
            <Paperclip className="w-5 h-5" />
          </button>
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyPress={handleKeyPress}
            placeholder="메시지를 입력하세요... (Enter로 전송, Shift+Enter로 줄바꿈)"
            className="flex-1 min-h-[60px] max-h-[200px] px-4 py-3 rounded-lg border border-input bg-background resize-none focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 text-sm sm:text-base"
            disabled={isLoading}
          />
          <button
            onClick={sendMessage}
            disabled={(!input.trim() && selectedFiles.length === 0) || isLoading}
            className="w-12 h-12 rounded-lg bg-primary text-primary-foreground flex items-center justify-center hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex-shrink-0"
          >
            <Send className="w-5 h-5" />
          </button>
        </div>
      </div>
      </div>
    </div>
  );
}
