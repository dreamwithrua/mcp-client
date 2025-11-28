import { NextRequest, NextResponse } from 'next/server';
import { mcpClientManager } from '@/lib/mcp/client-manager';
import type { MCPServerInfo, MCPServerConfig } from '@/lib/mcp/types';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const servers: MCPServerConfig[] = body.servers || [];
    const statuses = mcpClientManager.getAllStatuses();

    // 디버깅: 연결 상태 로그
    if (statuses.size > 0) {
      console.log('[MCP Status] Connected servers:', Array.from(statuses.entries()).map(([id, status]) => ({ id, connected: status.connected })));
    }

    const serverInfos: MCPServerInfo[] = await Promise.all(
      servers.map(async (config) => {
        // 서버 사이드에서 실제 연결 상태 확인
        const status = statuses.get(config.id) || {
          serverId: config.id,
          connected: false,
        };

        // 연결 상태가 true인 경우 실제 클라이언트 인스턴스 확인
        if (status.connected) {
          const client = mcpClientManager.getClient(config.id);
          if (!client) {
            // 클라이언트 인스턴스가 없으면 연결 상태를 false로 수정
            status.connected = false;
          }
        }

        const info: MCPServerInfo = {
          config,
          status,
        };

        // 연결된 서버의 경우 Tools, Prompts, Resources 로드
        if (status.connected) {
          try {
            const client = mcpClientManager.getClient(config.id);
            if (client) {
              const [toolsResult, promptsResult, resourcesResult] = await Promise.allSettled([
                client.listTools(),
                client.listPrompts(),
                client.listResources(),
              ]);

              if (toolsResult.status === 'fulfilled') {
                info.tools = toolsResult.value.tools;
              }
              if (promptsResult.status === 'fulfilled') {
                info.prompts = promptsResult.value.prompts;
              }
              if (resourcesResult.status === 'fulfilled') {
                info.resources = resourcesResult.value.resources;
              }
            }
          } catch (error) {
            console.error(`Failed to load server info for ${config.id}:`, error);
          }
        }

        return info;
      })
    );

    return NextResponse.json({ servers: serverInfos });
  } catch (error) {
    console.error('Failed to get MCP server statuses:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}

