import { NextRequest, NextResponse } from 'next/server';
import { mcpClientManager } from '@/lib/mcp/client-manager';
import type { MCPServerConfig } from '@/lib/mcp/types';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { config } = body;

    if (!config || typeof config !== 'object') {
      return NextResponse.json(
        { error: 'config is required' },
        { status: 400 }
      );
    }

    const serverConfig = config as MCPServerConfig;
    const status = await mcpClientManager.connect(serverConfig);

    return NextResponse.json({ status });
  } catch (error) {
    console.error('Failed to connect MCP server:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    
    // HTTP 401 에러인 경우 적절한 상태 코드 반환
    const statusCode = errorMessage.includes('401') || errorMessage.includes('invalid_token') || errorMessage.includes('Missing Authorization') 
      ? 401 
      : 500;
    
    return NextResponse.json(
      { error: errorMessage },
      { status: statusCode }
    );
  }
}
