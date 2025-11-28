'use client';

import { useState, useEffect } from 'react';
import { File, Eye, Loader2 } from 'lucide-react';
import type { MCPResource, MCPResourceResult } from '@/lib/mcp/types';

interface ResourcesListProps {
  serverId: string;
  isConnected: boolean;
}

export default function ResourcesList({ serverId, isConnected }: ResourcesListProps) {
  const [resources, setResources] = useState<MCPResource[]>([]);
  const [loading, setLoading] = useState(false);
  const [readResults, setReadResults] = useState<Map<string, MCPResourceResult>>(new Map());

  useEffect(() => {
    if (isConnected) {
      loadResources();
    } else {
      setResources([]);
      setReadResults(new Map());
    }
  }, [serverId, isConnected]);

  const loadResources = async () => {
    setLoading(true);
    try {
      const response = await fetch(`/api/mcp/resources?serverId=${serverId}`);
      if (!response.ok) {
        throw new Error('Failed to load resources');
      }
      const data = await response.json();
      setResources(data.resources || []);
    } catch (error) {
      console.error('Failed to load resources:', error);
    } finally {
      setLoading(false);
    }
  };

  const readResource = async (uri: string) => {
    setLoading(true);
    try {
      const response = await fetch('/api/mcp/resources', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          serverId,
          uri,
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to read resource');
      }

      const data = await response.json();
      setReadResults((prev) => new Map(prev).set(uri, data.resource));
    } catch (error) {
      console.error('Failed to read resource:', error);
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

  if (loading && resources.length === 0) {
    return (
      <div className="flex items-center justify-center py-8">
        <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (resources.length === 0) {
    return (
      <div className="text-center text-muted-foreground py-8">
        사용 가능한 리소스가 없습니다.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {resources.map((resource) => {
        const result = readResults.get(resource.uri);
        return (
          <div key={resource.uri} className="border border-border rounded-lg p-4">
            <div className="flex items-start justify-between mb-2">
              <div className="flex items-center gap-2">
                <File className="w-4 h-4 text-muted-foreground" />
                <div>
                  <h4 className="font-semibold">{resource.name || resource.uri}</h4>
                  <p className="text-xs text-muted-foreground">{resource.uri}</p>
                </div>
              </div>
              <button
                onClick={() => readResource(resource.uri)}
                disabled={loading}
                className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 text-sm disabled:opacity-50"
              >
                <Eye className="w-4 h-4" />
                읽기
              </button>
            </div>
            {resource.description && (
              <p className="text-sm text-muted-foreground mb-2">{resource.description}</p>
            )}
            {result && (
              <div className="mt-3 p-3 rounded-lg bg-muted">
                {result.contents.map((content, i) => (
                  <div key={i} className="mb-2">
                    {content.text && (
                      <pre className="text-xs whitespace-pre-wrap break-words">
                        {content.text}
                      </pre>
                    )}
                    {content.blob && (
                      <div className="text-xs text-muted-foreground">
                        Blob data (base64): {content.blob.substring(0, 100)}...
                      </div>
                    )}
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

