'use client';

import { useState } from 'react';
import { Server, Trash2, Edit, Power, PowerOff, Loader2 } from 'lucide-react';
import type { MCPServerInfo } from '@/lib/mcp/types';
import { useMCP } from '@/contexts/MCPContext';

interface ServerCardProps {
  server: MCPServerInfo;
  onEdit: (server: MCPServerInfo) => void;
  onDelete: (serverId: string) => void;
}

export default function ServerCard({ server, onEdit, onDelete }: ServerCardProps) {
  const { connectServer, disconnectServer } = useMCP();
  const [isConnecting, setIsConnecting] = useState(false);

  const handleConnect = async () => {
    setIsConnecting(true);
    try {
      await connectServer(server.config.id);
    } catch (error) {
      console.error('Failed to connect:', error);
      const errorMessage = error instanceof Error ? error.message : '연결 실패';
      
      // 에러 메시지에서 "Failed to connect to server" 접두사 제거 (이미 client-manager에서 추가됨)
      let displayMessage = errorMessage;
      if (displayMessage.includes('Failed to connect to server')) {
        // "Failed to connect to server NAME/ID: " 부분 제거
        const match = displayMessage.match(/Failed to connect to server [^:]+: (.+)/);
        if (match) {
          displayMessage = match[1];
        }
      }
      
      // 에러 타입별로 명확한 안내
      if (displayMessage.includes('Request timed out') || displayMessage.includes('timeout') || displayMessage.includes('-32001')) {
        alert(`서버 연결 실패: 타임아웃\n\n서버가 응답하지 않습니다. 서버가 실행 중인지, URL이 올바른지 확인해주세요.`);
      } else if (displayMessage.includes('Missing Authorization') || displayMessage.includes('invalid_token')) {
        alert(`서버 연결 실패: 인증이 필요합니다.\n\n${displayMessage}\n\n서버 설정에서 Headers에 Authorization 헤더를 추가해주세요.\n예: {"Authorization": "Bearer YOUR_TOKEN"}`);
      } else if (displayMessage.includes('Connection closed') || displayMessage.includes('-32000') || displayMessage.includes('connection closed')) {
        // Connection closed 에러는 client-manager에서 이미 상세한 설명을 포함하므로 그대로 표시
        alert(`서버 연결 실패\n\n${displayMessage}`);
      } else if (displayMessage.includes('ECONNREFUSED') || displayMessage.includes('ENOTFOUND') || displayMessage.includes('network')) {
        alert(`서버 연결 실패: 네트워크 오류\n\n서버에 연결할 수 없습니다. 서버 URL과 네트워크 연결을 확인해주세요.`);
      } else {
        // 에러 메시지에 이미 상세한 설명이 포함되어 있을 수 있으므로 그대로 표시
        alert(`서버 연결 실패\n\n${displayMessage}`);
      }
    } finally {
      setIsConnecting(false);
    }
  };

  const handleDisconnect = async () => {
    setIsConnecting(true);
    try {
      await disconnectServer(server.config.id);
    } catch (error) {
      console.error('Failed to disconnect:', error);
    } finally {
      setIsConnecting(false);
    }
  };

  const isConnected = server.status.connected;

  return (
    <div className="border border-border rounded-lg p-4 bg-card">
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2">
          <Server className="w-5 h-5 text-muted-foreground" />
          <div>
            <h3 className="font-semibold">{server.config.name}</h3>
            <p className="text-sm text-muted-foreground">{server.config.transport}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => onEdit(server)}
            className="p-2 rounded-lg hover:bg-muted transition-colors"
            title="편집"
          >
            <Edit className="w-4 h-4" />
          </button>
          <button
            onClick={() => onDelete(server.config.id)}
            className="p-2 rounded-lg hover:bg-muted transition-colors text-destructive"
            title="삭제"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {server.config.description && (
        <p className="text-sm text-muted-foreground mb-3">{server.config.description}</p>
      )}

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div
            className={`w-2 h-2 rounded-full ${
              isConnected ? 'bg-green-500' : 'bg-gray-400'
            }`}
          />
          <span className="text-sm text-muted-foreground">
            {isConnected ? '연결됨' : '연결 안 됨'}
          </span>
        </div>
        <button
          onClick={isConnected ? handleDisconnect : handleConnect}
          disabled={isConnecting}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm transition-colors ${
            isConnected
              ? 'bg-destructive/10 text-destructive hover:bg-destructive/20'
              : 'bg-primary text-primary-foreground hover:bg-primary/90'
          } disabled:opacity-50`}
        >
          {isConnecting ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : isConnected ? (
            <>
              <PowerOff className="w-4 h-4" />
              연결 해제
            </>
          ) : (
            <>
              <Power className="w-4 h-4" />
              연결
            </>
          )}
        </button>
      </div>

      {server.status.error && (
        <p className="text-sm text-destructive mt-2">{server.status.error}</p>
      )}
    </div>
  );
}

