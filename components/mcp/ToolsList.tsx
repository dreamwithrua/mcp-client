'use client';

import { useState, useEffect } from 'react';
import { Wrench, Play, Loader2 } from 'lucide-react';
import type { MCPTool, MCPToolCallResult } from '@/lib/mcp/types';

interface ToolsListProps {
  serverId: string;
  isConnected: boolean;
}

export default function ToolsList({ serverId, isConnected }: ToolsListProps) {
  const [tools, setTools] = useState<MCPTool[]>([]);
  const [loading, setLoading] = useState(false);
  const [testResults, setTestResults] = useState<Map<string, MCPToolCallResult>>(new Map());

  useEffect(() => {
    if (isConnected) {
      loadTools();
    } else {
      setTools([]);
      setTestResults(new Map());
    }
  }, [serverId, isConnected]);

  const loadTools = async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/mcp/tools?serverId=${serverId}`);
      if (!response.ok) {
        throw new Error('Failed to load tools');
      }
      const data = await response.json();
      setTools(data.tools || []);
    } catch (error) {
      console.error('Failed to load tools:', error);
    } finally {
      setLoading(false);
    }
  };

  const testTool = async (toolName: string) => {
    setLoading(true);
    try {
      const response = await fetch('/api/mcp/tools', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverId,
          toolName,
          arguments: {},
        }),
      });

      const result: MCPToolCallResult = await response.json();
      setTestResults((prev) => new Map(prev).set(toolName, result));
    } catch (error) {
      console.error('Failed to test tool:', error);
      setTestResults((prev) =>
        new Map(prev).set(toolName, {
          content: [{ type: 'text', text: `Error: ${error instanceof Error ? error.message : 'Unknown error'}` }],
          isError: true,
          error: error instanceof Error ? error.message : 'Unknown error',
        })
      );
    } finally {
      setLoading(false);
    }
  };

  if (!isConnected) {
    return (
      <div className="text-center text-muted-foreground py-8">
        서버에 연결되어 있지 않습니다.
      </div>
    );
  }

  if (loading && tools.length === 0) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (tools.length === 0) {
    return (
      <div className="text-center text-muted-foreground py-8">
        사용 가능한 도구가 없습니다.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {tools.map((tool) => {
        const result = testResults.get(tool.name);
        return (
          <div key={tool.name} className="border border-border rounded-lg p-4">
            <div className="flex items-start justify-between mb-2">
              <div className="flex items-center gap-2">
                <Wrench className="w-4 h-4 text-muted-foreground" />
                <h4 className="font-semibold">{tool.name}</h4>
              </div>
              <button
                onClick={() => testTool(tool.name)}
                disabled={loading}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-sm disabled:opacity-50"
              >
                <Play className="w-4 h-4" />
                테스트
              </button>
            </div>
            {tool.description && (
              <p className="text-sm text-muted-foreground mb-2">{tool.description}</p>
            )}
            {result && (
              <div
                className={`mt-3 p-3 rounded-lg ${
                  result.isError ? 'bg-destructive/10 border border-destructive/20' : 'bg-muted'
                }`}
              >
                <pre className="text-xs whitespace-pre-wrap break-words">
                  {result.content.map((c, i) => (c.text || JSON.stringify(c, null, 2))).join('\n')}
                </pre>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

