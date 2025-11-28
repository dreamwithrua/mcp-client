'use client';

import { Wrench, CheckCircle2, XCircle, Loader2 } from 'lucide-react';
import type { FunctionCall } from '@/lib/chat-storage';

interface FunctionCallCardProps {
  functionCall: FunctionCall;
}

export default function FunctionCallCard({ functionCall }: FunctionCallCardProps) {
  const isPending = !functionCall.result && !functionCall.error;
  const isError = !!functionCall.error;

  return (
    <div className="mt-2 border border-border rounded-lg overflow-hidden bg-background/50">
      <div className={`px-3 py-2 flex items-center gap-2 ${
        isError ? 'bg-destructive/10' : isPending ? 'bg-muted' : 'bg-primary/10'
      }`}>
        {isPending ? (
          <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
        ) : isError ? (
          <XCircle className="w-4 h-4 text-destructive" />
        ) : (
          <CheckCircle2 className="w-4 h-4 text-primary" />
        )}
        <Wrench className="w-4 h-4 text-muted-foreground" />
        <span className="text-sm font-medium">{functionCall.name}</span>
      </div>
      <div className="px-3 py-2 space-y-2">
        {Object.keys(functionCall.arguments).length > 0 && (
          <div>
            <div className="text-xs font-medium text-muted-foreground mb-1">인자:</div>
            <pre className="text-xs bg-muted p-2 rounded overflow-x-auto">
              {JSON.stringify(functionCall.arguments, null, 2)}
            </pre>
          </div>
        )}
        {(functionCall.result !== null && functionCall.result !== undefined) && (
          <div>
            <div className="text-xs font-medium text-muted-foreground mb-1">결과:</div>
            {functionCall.result && typeof functionCall.result === 'object' && functionCall.result !== null && 'images' in functionCall.result && Array.isArray(functionCall.result.images) ? (
              <div className="space-y-2">
                {functionCall.result && typeof functionCall.result === 'object' && functionCall.result !== null && 'text' in functionCall.result && typeof functionCall.result.text === 'string' && functionCall.result.text && (
                  <p className="text-xs text-muted-foreground">{functionCall.result.text}</p>
                )}
                <div className="flex flex-wrap gap-2">
                  {functionCall.result && typeof functionCall.result === 'object' && functionCall.result !== null && 'images' in functionCall.result && Array.isArray(functionCall.result.images) && functionCall.result.images.map((img: { mimeType?: string; data: string }, idx: number) => (
                    <div
                      key={idx}
                      className="relative rounded-lg overflow-hidden border border-border/50 bg-background/50"
                    >
                      <img
                        src={`data:${img.mimeType || 'image/png'};base64,${img.data}`}
                        alt={`Generated image ${idx + 1}`}
                        className="max-w-[300px] max-h-[300px] object-contain"
                      />
                    </div>
                  ))}
                </div>
              </div>
            ) : (() => {
              const resultText = typeof functionCall.result === 'string'
                ? functionCall.result
                : JSON.stringify(functionCall.result, null, 2);
              return (
                <pre className="text-xs bg-muted p-2 rounded overflow-x-auto">
                  {resultText}
                </pre>
              );
            })()}
          </div>
        )}
        {functionCall.error && (
          <div>
            <div className="text-xs font-medium text-destructive mb-1">오류:</div>
            <div className="text-xs text-destructive bg-destructive/10 p-2 rounded">
              {functionCall.error}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

