/**
 * MCP 관련 타입 정의
 */

export type MCPServerTransport = 'stdio' | 'streamable-http' | 'sse';

export interface MCPServerConfig {
  id: string;
  name: string;
  transport: MCPServerTransport;
  // STDIO 설정
  command?: string;
  args?: string[];
  env?: Record<string, string>;
  // HTTP/SSE 설정
  url?: string;
  headers?: Record<string, string>;
  // 메타데이터
  description?: string;
  createdAt: number;
  updatedAt: number;
}

export interface MCPConnectionStatus {
  serverId: string;
  connected: boolean;
  error?: string;
  connectedAt?: number;
}

export interface MCPServerInfo {
  config: MCPServerConfig;
  status: MCPConnectionStatus;
  tools?: MCPTool[];
  prompts?: MCPPrompt[];
  resources?: MCPResource[];
}

export interface MCPTool {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  [key: string]: unknown;
}

export interface MCPPrompt {
  name: string;
  description?: string;
  arguments?: Array<{
    name: string;
    description?: string;
    required?: boolean;
  }>;
  [key: string]: unknown;
}

export interface MCPResource {
  uri: string;
  name?: string;
  description?: string;
  mimeType?: string;
  [key: string]: unknown;
}

export interface MCPToolCallResult {
  content: Array<{ type: string; text?: string; [key: string]: unknown }>;
  isError: boolean;
  error?: string;
}

export interface MCPPromptResult {
  messages: Array<{
    role: string;
    content: { type: string; text: string };
  }>;
}

export interface MCPResourceResult {
  contents: Array<{
    uri: string;
    mimeType?: string;
    text?: string;
    blob?: string;
  }>;
}

