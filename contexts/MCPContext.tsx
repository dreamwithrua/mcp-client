'use client';

import { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import type { MCPServerInfo, MCPConnectionStatus, MCPServerConfig } from '@/lib/mcp/types';
import { loadMCPServers, saveConnectionStatus, loadConnectionStatus, loadAllConnectionStatuses } from '@/lib/mcp/storage';

interface MCPContextType {
  servers: MCPServerInfo[];
  isLoading: boolean;
  refreshServers: (preserveConnectionState?: boolean) => Promise<void>;
  connectServer: (serverId: string) => Promise<void>;
  disconnectServer: (serverId: string) => Promise<void>;
  getServerStatus: (serverId: string) => MCPConnectionStatus | null;
}

const MCPContext = createContext<MCPContextType | undefined>(undefined);

export function MCPProvider({ children }: { children: ReactNode }) {
  const [servers, setServers] = useState<MCPServerInfo[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  const refreshServers = useCallback(async (preserveConnectionState = true) => {
    try {
      // 클라이언트에서 localStorage의 서버 목록을 직접 로드
      const savedServers = loadMCPServers();
      // localStorage에서 저장된 연결 상태 로드
      const savedConnectionStatuses = loadAllConnectionStatuses();
      
      // API에 서버 설정을 전달하여 연결 상태 확인
      const response = await fetch('/api/mcp/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ servers: savedServers }),
      });
      
      if (!response.ok) {
        throw new Error('Failed to fetch server statuses');
      }
      const data = await response.json();
      
      // 재연결이 필요한 서버 ID 목록 수집
      const serversToReconnect: string[] = [];
      
      // 기존 연결 상태를 보존하면서 업데이트
      setServers((prevServers) => {
        const updatedServers = (data.servers || []).map((newServer: MCPServerInfo) => {
          // 기존 서버 상태 확인
          const existingServer = prevServers.find((s) => s.config.id === newServer.config.id);
          // localStorage에 저장된 연결 상태 확인
          const savedStatus = savedConnectionStatuses[newServer.config.id];
          
          // 연결 상태 보존 옵션이 활성화되어 있고, 기존 서버가 연결되어 있는 경우
          if (preserveConnectionState) {
            // 서버 사이드에서 연결되어 있으면 그대로 사용
            if (newServer.status.connected) {
              // localStorage에도 저장
              saveConnectionStatus(newServer.config.id, true, newServer.status.connectedAt);
              return newServer;
            }
            
            // 서버 사이드에서 연결되지 않았지만, localStorage에 연결 상태가 있거나 기존 상태가 연결되어 있는 경우
            if (savedStatus?.connected || existingServer?.status.connected) {
              // 서버 사이드 상태가 없어졌을 수 있으므로 자동 재연결 시도
              const statusToUse = existingServer?.status || {
                serverId: newServer.config.id,
                connected: true,
                connectedAt: savedStatus?.connectedAt,
              };
              
              // 재연결이 필요한 서버로 표시
              if (savedStatus?.connected || existingServer?.status.connected) {
                serversToReconnect.push(newServer.config.id);
              }
              
              return {
                ...newServer,
                status: statusToUse,
              };
            }
          }
          
          // 연결 상태가 없으면 localStorage에서도 제거
          if (!newServer.status.connected && savedStatus) {
            saveConnectionStatus(newServer.config.id, false);
          }
          
          return newServer;
        });
        
        return updatedServers;
      });
      
      // 재연결이 필요한 서버들을 백그라운드에서 재연결 시도
      if (serversToReconnect.length > 0) {
        setTimeout(() => {
          serversToReconnect.forEach((serverId) => {
            const serverConfig = savedServers.find((s) => s.id === serverId);
            if (serverConfig) {
              fetch('/api/mcp/connect', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ config: serverConfig }),
              })
                .then((res) => {
                  if (res.ok) {
                    return res.json();
                  }
                  throw new Error('Reconnection failed');
                })
                .then((result) => {
                  if (result.status?.connected) {
                    saveConnectionStatus(serverId, true, result.status.connectedAt);
                    // 상태 업데이트
                    setServers((prev) =>
                      prev.map((s) =>
                        s.config.id === serverId
                          ? { ...s, status: result.status }
                          : s
                      )
                    );
                  }
                })
                .catch(() => {
                  // 재연결 실패 시 무시 (사용자에게 알리지 않음)
                  console.log(`Failed to reconnect server ${serverId}, but keeping UI state`);
                });
            }
          });
        }, 100);
      }
    } catch (error) {
      console.error('Failed to refresh MCP servers:', error);
      // API 호출 실패 시에도 localStorage의 서버 목록은 표시
      // 기존 연결 상태는 유지
      const savedConnectionStatuses = loadAllConnectionStatuses();
      setServers((prevServers) => {
        const savedServers = loadMCPServers();
        return savedServers.map((config: MCPServerConfig) => {
          const existingServer = prevServers.find((s) => s.config.id === config.id);
          const savedStatus = savedConnectionStatuses[config.id];
          
          // 기존 상태 또는 저장된 상태 사용
          const status = existingServer?.status || (savedStatus?.connected ? {
            serverId: config.id,
            connected: true,
            connectedAt: savedStatus.connectedAt,
          } : {
            serverId: config.id,
            connected: false,
          });
          
          return {
            config,
            status,
          };
        });
      });
    } finally {
      setIsLoading(false);
    }
  }, []);

  const connectServer = useCallback(async (serverId: string) => {
    try {
      // localStorage에서 서버 설정 가져오기
      const savedServers = loadMCPServers();
      const serverConfig = savedServers.find((s) => s.id === serverId);
      
      if (!serverConfig) {
        throw new Error('Server configuration not found');
      }

      const response = await fetch('/api/mcp/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: serverConfig }),
      });

      if (!response.ok) {
        let errorMessage = 'Failed to connect';
        try {
          const errorData = await response.json();
          errorMessage = errorData.error || errorMessage;
        } catch {
          // JSON 파싱 실패 시 기본 메시지 사용
          errorMessage = `HTTP ${response.status}: ${response.statusText}`;
        }
        throw new Error(errorMessage);
      }

      const result = await response.json();
      const newStatus = result.status;

      // 연결 성공 시 즉시 상태 업데이트
      if (newStatus && newStatus.connected) {
        // localStorage에 연결 상태 저장
        saveConnectionStatus(serverId, true, newStatus.connectedAt);
        
        setServers((prevServers) => {
          const existingServer = prevServers.find((s) => s.config.id === serverId);
          if (existingServer) {
            return prevServers.map((s) =>
              s.config.id === serverId
                ? { ...s, status: newStatus }
                : s
            );
          } else {
            // 서버가 목록에 없으면 추가
            return [...prevServers, { config: serverConfig, status: newStatus }];
          }
        });
      }

      // Tools, Prompts, Resources를 가져오기 위해 선택적으로 refreshServers 호출
      // 하지만 연결 상태는 이미 업데이트했으므로 덮어쓰지 않도록 주의
      setTimeout(() => {
        refreshServers().catch((error) => {
          console.error('Failed to refresh servers after connect:', error);
        });
      }, 100);
    } catch (error) {
      console.error('Failed to connect server:', error);
      throw error;
    }
  }, [refreshServers]);

  const disconnectServer = useCallback(async (serverId: string) => {
    try {
      const response = await fetch('/api/mcp/disconnect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serverId }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.error || 'Failed to disconnect');
      }

      // 연결 해제 시 즉시 상태 업데이트
      // localStorage에서도 연결 상태 제거
      saveConnectionStatus(serverId, false);
      
      setServers((prevServers) =>
        prevServers.map((s) =>
          s.config.id === serverId
            ? {
                ...s,
                status: {
                  serverId,
                  connected: false,
                },
              }
            : s
        )
      );

      // 상태를 최신화하기 위해 refreshServers 호출 (비동기로 실행)
      refreshServers().catch((error) => {
        console.error('Failed to refresh servers after disconnect:', error);
      });
    } catch (error) {
      console.error('Failed to disconnect server:', error);
      throw error;
    }
  }, [refreshServers]);

  const getServerStatus = useCallback((serverId: string): MCPConnectionStatus | null => {
    const server = servers.find((s) => s.config.id === serverId);
    return server?.status || null;
  }, [servers]);

  useEffect(() => {
    // 초기 마운트 시에도 연결 상태 보존
    refreshServers(true);
  }, [refreshServers]);

  return (
    <MCPContext.Provider
      value={{
        servers,
        isLoading,
        refreshServers,
        connectServer,
        disconnectServer,
        getServerStatus,
      }}
    >
      {children}
    </MCPContext.Provider>
  );
}

export function useMCP() {
  const context = useContext(MCPContext);
  if (context === undefined) {
    throw new Error('useMCP must be used within MCPProvider');
  }
  return context;
}

