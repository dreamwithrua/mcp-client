'use client';

import { useState, useEffect } from 'react';
import { MessageSquare, Eye, Loader2 } from 'lucide-react';
import type { MCPPrompt, MCPPromptResult } from '@/lib/mcp/types';

interface PromptsListProps {
  serverId: string;
  isConnected: boolean;
}

export default function PromptsList({ serverId, isConnected }: PromptsListProps) {
  const [prompts, setPrompts] = useState<MCPPrompt[]>([]);
  const [loading, setLoading] = useState(false);
  const [viewResults, setViewResults] = useState<Map<string, MCPPromptResult>>(new Map());

  useEffect(() => {
    if (isConnected) {
      loadPrompts();
    } else {
      setPrompts([]);
      setViewResults(new Map());
    }
  }, [serverId, isConnected]);

  const loadPrompts = async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/mcp/prompts?serverId=${serverId}`);
      if (!response.ok) {
        throw new Error('Failed to load prompts');
      }
      const data = await response.json();
      setPrompts(data.prompts || []);
    } catch (error) {
      console.error('Failed to load prompts:', error);
    } finally {
      setLoading(false);
    }
  };

  const viewPrompt = async (promptName: string) => {
    setLoading(true);
    try {
      const response = await fetch('/api/mcp/prompts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverId,
          promptName,
          arguments: {},
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to get prompt');
      }

      const data = await response.json();
      setViewResults((prev) => new Map(prev).set(promptName, data.prompt));
    } catch (error) {
      console.error('Failed to view prompt:', error);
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

  if (loading && prompts.length === 0) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (prompts.length === 0) {
    return (
      <div className="text-center text-muted-foreground py-8">
        사용 가능한 프롬프트가 없습니다.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {prompts.map((prompt) => {
        const result = viewResults.get(prompt.name);
        return (
          <div key={prompt.name} className="border border-border rounded-lg p-4">
            <div className="flex items-start justify-between mb-2">
              <div className="flex items-center gap-2">
                <MessageSquare className="w-4 h-4 text-muted-foreground" />
                <h4 className="font-semibold">{prompt.name}</h4>
              </div>
              <button
                onClick={() => viewPrompt(prompt.name)}
                disabled={loading}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-sm disabled:opacity-50"
              >
                <Eye className="w-4 h-4" />
                조회
              </button>
            </div>
            {prompt.description && (
              <p className="text-sm text-muted-foreground mb-2">{prompt.description}</p>
            )}
            {result && (
              <div className="mt-3 p-3 rounded-lg bg-muted">
                {result.messages.map((msg, i) => (
                  <div key={i} className="mb-2">
                    <span className="text-xs font-semibold text-muted-foreground">{msg.role}:</span>
                    <pre className="text-xs whitespace-pre-wrap break-words mt-1">
                      {msg.content.text}
                    </pre>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

