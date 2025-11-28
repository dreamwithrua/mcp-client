/**
 * MCP Client 싱글톤 매니저
 * 여러 서버를 동시에 관리
 * Node.js global 객체를 사용하여 Next.js 서버 인스턴스 간 공유
 */

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';
import type { MCPServerConfig, MCPConnectionStatus } from './types';

interface ClientInstance {
  client: Client;
  transport: StdioClientTransport | StreamableHTTPClientTransport | SSEClientTransport;
  status: MCPConnectionStatus;
}

// Node.js global 객체에 타입 선언
declare global {
  // eslint-disable-next-line no-var
  var __mcpClientManager__: MCPClientManager | undefined;
}

class MCPClientManager {
  private clients: Map<string, ClientInstance> = new Map();

  /**
   * 서버 연결
   */
  async connect(config: MCPServerConfig): Promise<MCPConnectionStatus> {
    const serverId = config.id;

    // 이미 연결되어 있으면 해제 후 재연결
    if (this.clients.has(serverId)) {
      await this.disconnect(serverId);
    }

    const client = new Client({
      name: 'mcp-client-app',
      version: '1.0.0',
    });

    let transport: StdioClientTransport | StreamableHTTPClientTransport | SSEClientTransport;

    try {
      switch (config.transport) {
        case 'stdio': {
          if (!config.command) {
            throw new Error('STDIO transport requires command');
          }
          transport = new StdioClientTransport({
            command: config.command,
            args: config.args || [],
            env: config.env,
          });
          break;
        }

        case 'streamable-http': {
          if (!config.url) {
            throw new Error('StreamableHTTP transport requires URL');
          }
          const url = new URL(config.url);
          // headers가 있으면 requestInit에 포함하여 전달
          const transportOptions: { requestInit?: { headers: Record<string, string> } } = {};
          if (config.headers && Object.keys(config.headers).length > 0) {
            transportOptions.requestInit = {
              headers: config.headers,
            };
          }
          transport = new StreamableHTTPClientTransport(url, transportOptions);
          break;
        }

        case 'sse': {
          if (!config.url) {
            throw new Error('SSE transport requires URL');
          }
          const baseUrl = new URL(config.url);
          // headers가 있으면 requestInit와 eventSourceInit에 포함하여 전달
          // headers가 없어도 빈 객체로 전달하여 기본 헤더 설정 가능
          const transportOptions = {
            requestInit: {
              headers: config.headers || {},
            },
            eventSourceInit: {
              headers: config.headers || {},
            },
          };
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          transport = new SSEClientTransport(baseUrl, transportOptions as any);
          break;
        }

        default:
          throw new Error(`Unsupported transport: ${config.transport}`);
      }

      // stdio transport의 경우 연결 전에 프로세스가 살아있는지 확인
      if (config.transport === 'stdio') {
        console.log(`[MCP] Connecting to stdio server: ${config.command} ${(config.args || []).join(' ')}`);
      }

      await client.connect(transport);

      // 연결 후 초기화 대기 (stdio transport의 경우 프로세스가 안정화될 시간 필요)
      if (config.transport === 'stdio') {
        await new Promise((resolve) => setTimeout(resolve, 500));
      }

      const status: MCPConnectionStatus = {
        serverId,
        connected: true,
        connectedAt: Date.now(),
      };

      this.clients.set(serverId, {
        client,
        transport,
        status,
      });

      return status;
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      const errorMessageLower = errorMessage.toLowerCase();
      
      // 에러 타입별로 명확한 메시지 제공
      let enhancedMessage = errorMessage;
      
      // 타임아웃 에러 처리
      if (
        errorMessageLower.includes('request timed out') ||
        errorMessageLower.includes('timeout') ||
        errorMessageLower.includes('timed out') ||
        errorMessage.includes('-32001')
      ) {
        enhancedMessage = `연결 타임아웃: 서버가 응답하지 않습니다.\n\n가능한 원인:\n- 서버가 실행 중이 아닙니다\n- 네트워크 연결 문제가 있습니다\n- 서버 URL이 올바르지 않습니다\n- 방화벽이나 보안 설정이 연결을 차단하고 있습니다\n\n서버 설정을 확인하고 다시 시도해주세요.`;
      }
      // Authorization 헤더 누락 에러
      else if (errorMessageLower.includes('missing authorization') || errorMessageLower.includes('invalid_token')) {
        const hasHeaders = config.headers && Object.keys(config.headers).length > 0;
        const hasAuthHeader = config.headers?.Authorization || config.headers?.['authorization'];
        
        if (!hasHeaders) {
          enhancedMessage = `${errorMessage}\n\n이 서버는 인증이 필요합니다. 서버 설정에서 Headers에 Authorization 헤더를 추가해주세요.\n예: {"Authorization": "Bearer YOUR_TOKEN"}`;
        } else if (!hasAuthHeader) {
          enhancedMessage = `${errorMessage}\n\n설정된 Headers에 Authorization 헤더가 없습니다. Authorization 헤더를 추가해주세요.\n예: {"Authorization": "Bearer YOUR_TOKEN"}`;
        }
      }
      // Connection closed 에러 (stdio transport에서 자주 발생)
      else if (
        errorMessageLower.includes('connection closed') ||
        errorMessage.includes('-32000') ||
        errorMessageLower.includes('mcp error')
      ) {
        if (config.transport === 'stdio') {
          enhancedMessage = `서버 연결이 닫혔습니다.\n\n가능한 원인:\n- 서버 프로세스가 즉시 종료되었습니다\n- 명령어나 인자가 올바르지 않습니다\n- 서버 패키지가 설치되지 않았거나 실행할 수 없습니다\n\n해결 방법:\n1. 명령어와 인자를 확인하세요 (예: npx -y @modelcontextprotocol/server-time)\n2. 터미널에서 직접 실행해보세요: ${config.command} ${(config.args || []).join(' ')}\n3. 서버 패키지가 올바르게 설치되어 있는지 확인하세요\n4. Node.js와 npm/npx가 올바르게 설치되어 있는지 확인하세요`;
        } else {
          enhancedMessage = `서버 연결이 닫혔습니다.\n\n가능한 원인:\n- 서버가 예기치 않게 종료되었습니다\n- 서버 URL이 올바르지 않습니다\n- 서버가 실행 중이 아닙니다\n\n서버 설정을 확인하고 다시 시도해주세요.`;
        }
      }
      // 네트워크 에러
      else if (
        errorMessage.includes('ECONNREFUSED') ||
        errorMessage.includes('ENOTFOUND') ||
        errorMessage.includes('network') ||
        errorMessage.includes('fetch')
      ) {
        enhancedMessage = `네트워크 연결 실패: 서버에 연결할 수 없습니다.\n\n가능한 원인:\n- 서버 URL이 올바르지 않습니다\n- 서버가 실행 중이 아닙니다\n- 네트워크 연결 문제가 있습니다\n\n서버 설정을 확인하고 다시 시도해주세요.`;
      }
      // stdio 관련 에러
      else if (
        errorMessage.includes('spawn') ||
        errorMessage.includes('ENOENT') ||
        errorMessage.includes('command not found')
      ) {
        enhancedMessage = `명령어를 실행할 수 없습니다.\n\n가능한 원인:\n- 명령어(${config.command})가 시스템에 설치되어 있지 않습니다\n- PATH 환경 변수에 명령어가 포함되어 있지 않습니다\n- Node.js/npm/npx가 올바르게 설치되어 있지 않습니다\n\n해결 방법:\n1. ${config.command} 명령어가 시스템에 설치되어 있는지 확인하세요\n2. 터미널에서 직접 실행해보세요: ${config.command} ${(config.args || []).join(' ')}\n3. Node.js와 npm/npx가 올바르게 설치되어 있는지 확인하세요`;
      }
      
      const status: MCPConnectionStatus = {
        serverId,
        connected: false,
        error: enhancedMessage,
      };
      throw new Error(`Failed to connect to server ${config.name}/${serverId}: ${enhancedMessage}`);
    }
  }

  /**
   * 서버 연결 해제
   */
  async disconnect(serverId: string): Promise<void> {
    const instance = this.clients.get(serverId);
    if (!instance) {
      return;
    }

    try {
      await instance.client.close();
    } catch (error) {
      console.error(`Error closing client for server ${serverId}:`, error);
    }

    this.clients.delete(serverId);
  }

  /**
   * 모든 서버 연결 해제
   */
  async disconnectAll(): Promise<void> {
    const promises = Array.from(this.clients.keys()).map((id) => this.disconnect(id));
    await Promise.all(promises);
  }

  /**
   * 연결 상태 조회
   */
  getStatus(serverId: string): MCPConnectionStatus | null {
    const instance = this.clients.get(serverId);
    if (!instance) {
      return {
        serverId,
        connected: false,
      };
    }
    return instance.status;
  }

  /**
   * 모든 서버 연결 상태 조회
   */
  getAllStatuses(): Map<string, MCPConnectionStatus> {
    const statuses = new Map<string, MCPConnectionStatus>();
    for (const [serverId, instance] of this.clients.entries()) {
      statuses.set(serverId, instance.status);
    }
    return statuses;
  }

  /**
   * Client 인스턴스 가져오기
   */
  getClient(serverId: string): Client | null {
    const instance = this.clients.get(serverId);
    return instance?.client || null;
  }

  /**
   * 연결 여부 확인
   */
  isConnected(serverId: string): boolean {
    const instance = this.clients.get(serverId);
    return instance?.status.connected || false;
  }
}

/**
 * 전역 싱글톤 인스턴스
 * Node.js global 객체를 사용하여 Next.js 서버 인스턴스 간 공유
 */
function getGlobalMCPClientManager(): MCPClientManager {
  // 개발 환경에서 hot reload 시 기존 인스턴스 재사용
  if (process.env.NODE_ENV !== 'production') {
    if (!global.__mcpClientManager__) {
      global.__mcpClientManager__ = new MCPClientManager();
    }
    return global.__mcpClientManager__;
  }
  
  // 프로덕션 환경에서는 일반 싱글톤 사용
  if (!global.__mcpClientManager__) {
    global.__mcpClientManager__ = new MCPClientManager();
  }
  return global.__mcpClientManager__;
}

export const mcpClientManager = getGlobalMCPClientManager();

