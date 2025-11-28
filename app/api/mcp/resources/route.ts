import { NextRequest, NextResponse } from 'next/server';
import { mcpClientManager } from '@/lib/mcp/client-manager';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const serverId = searchParams.get('serverId');
    const uri = searchParams.get('uri');

    if (!serverId) {
      return NextResponse.json(
        { error: 'serverId is required' },
        { status: 400 }
      );
    }

    const client = mcpClientManager.getClient(serverId);
    if (!client) {
      return NextResponse.json(
        { error: 'Server not connected' },
        { status: 400 }
      );
    }

    // 특정 리소스 읽기
    if (uri) {
      const result = await client.readResource({ uri });

      return NextResponse.json({ resource: result });
    }

    // 모든 리소스 목록
    const result = await client.listResources();

    return NextResponse.json({ resources: result.resources });
  } catch (error) {
    console.error('Failed to list/read MCP resources:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { serverId, uri } = body;

    if (!serverId || !uri) {
      return NextResponse.json(
        { error: 'serverId and uri are required' },
        { status: 400 }
      );
    }

    const client = mcpClientManager.getClient(serverId);
    if (!client) {
      return NextResponse.json(
        { error: 'Server not connected' },
        { status: 400 }
      );
    }

    const result = await client.readResource({ uri });

    return NextResponse.json({ resource: result });
  } catch (error) {
    console.error('Failed to read MCP resource:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}

