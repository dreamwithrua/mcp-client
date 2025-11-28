import { NextRequest, NextResponse } from 'next/server';
import { mcpClientManager } from '@/lib/mcp/client-manager';

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    const serverId = searchParams.get('serverId');
    const promptName = searchParams.get('promptName');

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

    // 특정 프롬프트 조회는 POST로 처리
    // GET에서는 목록만 반환

    // 모든 프롬프트 목록
    const result = await client.listPrompts();

    return NextResponse.json({ prompts: result.prompts });
  } catch (error) {
    console.error('Failed to list/get MCP prompts:', error);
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
    const { serverId, promptName, arguments: promptArgs } = body;

    if (!serverId || !promptName) {
      return NextResponse.json(
        { error: 'serverId and promptName are required' },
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

    const result = await client.getPrompt({
      name: promptName,
      arguments: promptArgs || {},
    });

    return NextResponse.json({ prompt: result });
  } catch (error) {
    console.error('Failed to get MCP prompt:', error);
    const errorMessage = error instanceof Error ? error.message : 'Unknown error';
    return NextResponse.json(
      { error: errorMessage },
      { status: 500 }
    );
  }
}

