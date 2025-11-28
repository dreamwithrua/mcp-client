/**
 * MCP 서버 설정 localStorage 관리
 */

import type { MCPServerConfig } from './types';

const STORAGE_KEY = 'mcp_servers';
const WARNING_KEY = 'mcp_sensitive_warning_shown';
const CONNECTION_STATUS_KEY = 'mcp_connection_status';

export interface MCPServersStorage {
  servers: MCPServerConfig[];
  lastUpdated: number;
}

/**
 * 모든 서버 설정 로드
 */
export function loadMCPServers(): MCPServerConfig[] {
  if (typeof window === 'undefined') {
    return [];
  }

  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) {
      return [];
    }

    const data: MCPServersStorage = JSON.parse(stored);
    return data.servers || [];
  } catch (error) {
    console.error('Failed to load MCP servers:', error);
    return [];
  }
}

/**
 * 서버 설정 저장
 */
export function saveMCPServers(servers: MCPServerConfig[]): void {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    const data: MCPServersStorage = {
      servers,
      lastUpdated: Date.now(),
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (error) {
    console.error('Failed to save MCP servers:', error);
    throw error;
  }
}

/**
 * 서버 추가
 */
export function addMCPServer(config: Omit<MCPServerConfig, 'id' | 'createdAt' | 'updatedAt'>): MCPServerConfig {
  const servers = loadMCPServers();
  const newServer: MCPServerConfig = {
    ...config,
    id: `mcp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
  servers.push(newServer);
  saveMCPServers(servers);
  return newServer;
}

/**
 * 서버 업데이트
 */
export function updateMCPServer(id: string, updates: Partial<MCPServerConfig>): MCPServerConfig | null {
  const servers = loadMCPServers();
  const index = servers.findIndex((s) => s.id === id);
  if (index === -1) {
    return null;
  }

  const updated: MCPServerConfig = {
    ...servers[index],
    ...updates,
    id, // ID는 변경 불가
    updatedAt: Date.now(),
  };
  servers[index] = updated;
  saveMCPServers(servers);
  return updated;
}

/**
 * 서버 삭제
 */
export function deleteMCPServer(id: string): boolean {
  const servers = loadMCPServers();
  const filtered = servers.filter((s) => s.id !== id);
  if (filtered.length === servers.length) {
    return false;
  }
  saveMCPServers(filtered);
  return true;
}

/**
 * 서버 ID로 조회
 */
export function getMCPServer(id: string): MCPServerConfig | null {
  const servers = loadMCPServers();
  return servers.find((s) => s.id === id) || null;
}

/**
 * 설정 내보내기 (JSON 파일)
 */
export function exportMCPServers(): string {
  const servers = loadMCPServers();
  return JSON.stringify(servers, null, 2);
}

/**
 * 설정 가져오기 (JSON 파일)
 */
export function importMCPServers(json: string): MCPServerConfig[] {
  try {
    const imported = JSON.parse(json);
    if (!Array.isArray(imported)) {
      throw new Error('Invalid format: expected array');
    }

    // 유효성 검사
    const validServers: MCPServerConfig[] = imported.map((server: unknown) => {
      if (!server || typeof server !== 'object') {
        throw new Error('Invalid server config: must be an object');
      }
      const s = server as Record<string, unknown>;
      if (!s.name || !s.transport) {
        throw new Error('Invalid server config: missing required fields');
      }

      return {
        ...s,
        id: (s.id as string) || `mcp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        createdAt: (s.createdAt as number) || Date.now(),
        updatedAt: Date.now(),
      } as MCPServerConfig;
    });

    // 기존 서버와 병합 (ID가 같으면 업데이트, 없으면 추가)
    const existing = loadMCPServers();
    const existingIds = new Set(existing.map((s) => s.id));
    const merged = [...existing];

    for (const server of validServers) {
      const existingIndex = merged.findIndex((s) => s.id === server.id);
      if (existingIndex >= 0) {
        merged[existingIndex] = { ...server, updatedAt: Date.now() };
      } else {
        merged.push(server);
      }
    }

    saveMCPServers(merged);
    return merged;
  } catch (error) {
    console.error('Failed to import MCP servers:', error);
    throw error;
  }
}

/**
 * 민감 정보 경고 표시 여부 확인
 */
export function shouldShowSensitiveWarning(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }

  const shown = localStorage.getItem(WARNING_KEY);
  return !shown;
}

/**
 * 민감 정보 경고 표시 완료 표시
 */
export function markSensitiveWarningShown(): void {
  if (typeof window === 'undefined') {
    return;
  }

  localStorage.setItem(WARNING_KEY, 'true');
}

/**
 * 서버 설정에 민감 정보가 포함되어 있는지 확인
 */
export function hasSensitiveData(config: MCPServerConfig): boolean {
  // API Key, Token 등 민감 정보가 포함된 필드 확인
  const sensitiveFields = ['apiKey', 'token', 'password', 'secret', 'key'];
  const configStr = JSON.stringify(config).toLowerCase();

  return sensitiveFields.some((field) => configStr.includes(field));
}

/**
 * 연결 상태 저장
 */
export function saveConnectionStatus(serverId: string, connected: boolean, connectedAt?: number): void {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    const stored = localStorage.getItem(CONNECTION_STATUS_KEY);
    const statuses: Record<string, { connected: boolean; connectedAt?: number }> = stored
      ? JSON.parse(stored)
      : {};
    
    if (connected) {
      statuses[serverId] = {
        connected: true,
        connectedAt: connectedAt || Date.now(),
      };
    } else {
      delete statuses[serverId];
    }
    
    localStorage.setItem(CONNECTION_STATUS_KEY, JSON.stringify(statuses));
  } catch (error) {
    console.error('Failed to save connection status:', error);
  }
}

/**
 * 연결 상태 로드
 */
export function loadConnectionStatus(serverId: string): { connected: boolean; connectedAt?: number } | null {
  if (typeof window === 'undefined') {
    return null;
  }

  try {
    const stored = localStorage.getItem(CONNECTION_STATUS_KEY);
    if (!stored) {
      return null;
    }

    const statuses: Record<string, { connected: boolean; connectedAt?: number }> = JSON.parse(stored);
    return statuses[serverId] || null;
  } catch (error) {
    console.error('Failed to load connection status:', error);
    return null;
  }
}

/**
 * 모든 연결 상태 로드
 */
export function loadAllConnectionStatuses(): Record<string, { connected: boolean; connectedAt?: number }> {
  if (typeof window === 'undefined') {
    return {};
  }

  try {
    const stored = localStorage.getItem(CONNECTION_STATUS_KEY);
    if (!stored) {
      return {};
    }

    return JSON.parse(stored);
  } catch (error) {
    console.error('Failed to load connection statuses:', error);
    return {};
  }
}

