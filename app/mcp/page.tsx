'use client';

import { useState, useEffect, useRef } from 'react';
import {
  Server,
  Plus,
  Download,
  Upload,
  X,
  AlertTriangle,
  Save,
  Loader2,
  Clock,
} from 'lucide-react';
import { useMCP } from '@/contexts/MCPContext';
import ServerCard from '@/components/mcp/ServerCard';
import ToolsList from '@/components/mcp/ToolsList';
import PromptsList from '@/components/mcp/PromptsList';
import ResourcesList from '@/components/mcp/ResourcesList';
import {
  loadMCPServers,
  addMCPServer,
  updateMCPServer,
  deleteMCPServer,
  exportMCPServers,
  importMCPServers,
  shouldShowSensitiveWarning,
  markSensitiveWarningShown,
  hasSensitiveData,
} from '@/lib/mcp/storage';
import type { MCPServerConfig, MCPServerInfo } from '@/lib/mcp/types';

type TabType = 'servers' | 'tools' | 'prompts' | 'resources';

export default function MCPPage() {
  const { servers, refreshServers, connectServer, disconnectServer } = useMCP();
  const [activeTab, setActiveTab] = useState<TabType>('servers');
  const [selectedServer, setSelectedServer] = useState<MCPServerInfo | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingServer, setEditingServer] = useState<MCPServerConfig | null>(null);
  const [showWarning, setShowWarning] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 폼 상태
  const [formData, setFormData] = useState({
    name: '',
    transport: 'url' as MCPServerConfig['transport'] | 'url',
    description: '',
    command: '',
    args: '',
    env: '',
    url: '',
    headers: '',
  });

  useEffect(() => {
    if (shouldShowSensitiveWarning()) {
      setShowWarning(true);
    }
  }, []);

  useEffect(() => {
    // 페이지 마운트 시에만 refreshServers 호출
    // 연결 상태는 보존하되, Tools/Prompts/Resources는 최신화
    refreshServers(true);
  }, [refreshServers]);

  // 페이지 포커스 시에도 상태 갱신 (연결 상태는 보존)
  useEffect(() => {
    const handleFocus = () => {
      refreshServers(true);
    };
    
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
    };
  }, [refreshServers]);

  const handleOpenModal = (server?: MCPServerInfo) => {
    if (server) {
      setEditingServer(server.config);
      // URL 기반이면 'url'로 표시, 아니면 원래 transport
      const displayTransport = 
        (server.config.transport === 'streamable-http' || server.config.transport === 'sse') 
          ? 'url' 
          : server.config.transport;
      setFormData({
        name: server.config.name,
        transport: displayTransport as MCPServerConfig['transport'] | 'url',
        description: server.config.description || '',
        command: server.config.command || '',
        args: JSON.stringify(server.config.args || [], null, 2),
        env: JSON.stringify(server.config.env || {}, null, 2),
        url: server.config.url || '',
        headers: JSON.stringify(server.config.headers || {}, null, 2),
      });
    } else {
      setEditingServer(null);
      setFormData({
        name: '',
        transport: 'url',
        description: '',
        command: '',
        args: '',
        env: '',
        url: '',
        headers: '',
      });
    }
    setIsModalOpen(true);
  };

  const handleCloseModal = () => {
    setIsModalOpen(false);
    setEditingServer(null);
  };

  const handleSave = () => {
    try {
      let config: Omit<MCPServerConfig, 'id' | 'createdAt' | 'updatedAt'>;

      // Transport별 설정 파싱
      const actualTransport = formData.transport === 'url' ? 'streamable-http' : formData.transport;
      
      if (actualTransport === 'stdio') {
        config = {
          name: formData.name,
          transport: 'stdio',
          description: formData.description || undefined,
          command: formData.command,
          args: formData.args ? (() => {
            try {
              return JSON.parse(formData.args);
            } catch {
              // JSON 파싱 실패 시 빈 배열
              return [];
            }
          })() : undefined,
          env: formData.env ? (() => {
            try {
              return JSON.parse(formData.env);
            } catch {
              // JSON 파싱 실패 시 빈 객체
              return {};
            }
          })() : undefined,
        };
      } else {
        // Headers 파싱 (JSON 파싱 실패 시 빈 객체)
        let headers: Record<string, string> | undefined;
        if (formData.headers && formData.headers.trim()) {
          try {
            headers = JSON.parse(formData.headers);
          } catch {
            // JSON 파싱 실패 시 빈 객체
            headers = {};
          }
        }

        config = {
          name: formData.name,
          transport: actualTransport,
          description: formData.description || undefined,
          url: formData.url,
          headers,
        };
      }

      if (editingServer) {
        updateMCPServer(editingServer.id, config);
      } else {
        addMCPServer(config);
      }

      refreshServers();
      handleCloseModal();
    } catch (error) {
      console.error('Failed to save server:', error);
      alert('서버 저장 중 오류가 발생했습니다. 설정 형식을 확인해주세요.');
    }
  };

  const handleDelete = async (serverId: string) => {
    if (!confirm('이 서버를 삭제하시겠습니까?')) {
      return;
    }

    // 연결되어 있으면 먼저 해제
    const server = servers.find((s) => s.config.id === serverId);
    if (server?.status.connected) {
      try {
        await disconnectServer(serverId);
      } catch (error) {
        console.error('Failed to disconnect:', error);
      }
    }

    deleteMCPServer(serverId);
    refreshServers();

    if (selectedServer?.config.id === serverId) {
      setSelectedServer(null);
      setActiveTab('servers');
    }
  };

  const handleExport = () => {
    const json = exportMCPServers();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mcp-servers-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsImporting(true);
    try {
      const text = await file.text();
      importMCPServers(text);
      refreshServers();
      alert('설정이 성공적으로 가져와졌습니다.');
    } catch (error) {
      console.error('Failed to import:', error);
      alert('설정 가져오기 중 오류가 발생했습니다.');
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleSelectServer = (server: MCPServerInfo) => {
    setSelectedServer(server);
    setActiveTab('tools');
  };

  const handleAddTimeMCP = () => {
    // 이미 time MCP 서버가 있는지 확인
    const existingServers = loadMCPServers();
    const timeServerExists = existingServers.some(
      (s) => s.name.toLowerCase().includes('time') && 
      s.command === 'npx' && 
      s.args?.some((arg) => arg.includes('time'))
    );

    if (timeServerExists) {
      alert('Time MCP 서버가 이미 추가되어 있습니다.');
      return;
    }

    // Time MCP 서버 추가
    // time-mcp 패키지가 설치되어 있으므로 이를 사용합니다
    const timeServerConfig = {
      name: 'Time MCP',
      transport: 'stdio' as const,
      description: '현재 시간 및 시간대 변환 기능을 제공하는 MCP 서버 (time-mcp 패키지 사용)',
      command: 'npx',
      args: ['-y', 'time-mcp'],
      env: {
        NODE_ENV: 'production',
      },
    };

    addMCPServer(timeServerConfig);
    refreshServers();
    alert('Time MCP 서버가 추가되었습니다.\n\n이제 서버를 연결할 수 있습니다.');
  };

  return (
    <div className="flex flex-col h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Server className="w-5 h-5" />
          <h1 className="text-lg font-semibold">MCP 서버 관리</h1>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={handleExport}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-muted transition-colors text-sm"
          >
            <Download className="w-4 h-4" />
            내보내기
          </button>
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isImporting}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-muted transition-colors text-sm disabled:opacity-50"
          >
            {isImporting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Upload className="w-4 h-4" />
            )}
            가져오기
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json"
            onChange={handleImport}
            className="hidden"
          />
          <button
            onClick={handleAddTimeMCP}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-muted transition-colors text-sm"
            title="Time MCP 서버 추가"
          >
            <Clock className="w-4 h-4" />
            <span className="hidden sm:inline">Time MCP</span>
          </button>
          <button
            onClick={() => handleOpenModal()}
            className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-sm"
          >
            <Plus className="w-4 h-4" />
            서버 추가
          </button>
        </div>
      </header>

      {/* Warning Banner */}
      {showWarning && (
        <div className="bg-yellow-500/10 border-b border-yellow-500/20 px-4 py-3 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-yellow-600 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <p className="text-sm text-yellow-800 dark:text-yellow-200">
              <strong>보안 경고:</strong> MCP 서버 설정은 localStorage에 저장됩니다. 공용 또는 공유 PC에서는
              민감한 정보(API Key, Token 등)를 저장하지 마세요.
            </p>
          </div>
          <button
            onClick={() => {
              setShowWarning(false);
              markSensitiveWarningShown();
            }}
            className="text-yellow-800 dark:text-yellow-200 hover:opacity-70"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 overflow-hidden flex">
        {/* Server List */}
        <div className="w-80 border-r border-border overflow-y-auto p-4">
          <h2 className="font-semibold mb-3">서버 목록</h2>
          <div className="space-y-3">
            {servers.map((server) => (
              <div
                key={server.config.id}
                onClick={() => handleSelectServer(server)}
                className={`cursor-pointer ${
                  selectedServer?.config.id === server.config.id
                    ? 'ring-2 ring-primary'
                    : ''
                }`}
              >
                <ServerCard
                  server={server}
                  onEdit={(s) => handleOpenModal(s)}
                  onDelete={handleDelete}
                />
              </div>
            ))}
            {servers.length === 0 && (
              <div className="text-center text-muted-foreground py-8">
                등록된 서버가 없습니다.
              </div>
            )}
          </div>
        </div>

        {/* Content Area */}
        <div className="flex-1 flex flex-col overflow-hidden">
          {selectedServer ? (
            <>
              {/* Tabs */}
              <div className="border-b border-border px-4 flex gap-2">
                <button
                  onClick={() => setActiveTab('tools')}
                  className={`px-4 py-2 text-sm font-medium transition-colors ${
                    activeTab === 'tools'
                      ? 'border-b-2 border-primary text-primary'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Tools
                </button>
                <button
                  onClick={() => setActiveTab('prompts')}
                  className={`px-4 py-2 text-sm font-medium transition-colors ${
                    activeTab === 'prompts'
                      ? 'border-b-2 border-primary text-primary'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Prompts
                </button>
                <button
                  onClick={() => setActiveTab('resources')}
                  className={`px-4 py-2 text-sm font-medium transition-colors ${
                    activeTab === 'resources'
                      ? 'border-b-2 border-primary text-primary'
                      : 'text-muted-foreground hover:text-foreground'
                  }`}
                >
                  Resources
                </button>
              </div>

              {/* Tab Content */}
              <div className="flex-1 overflow-y-auto p-4">
                {activeTab === 'tools' && (
                  <ToolsList
                    serverId={selectedServer.config.id}
                    isConnected={selectedServer.status.connected}
                  />
                )}
                {activeTab === 'prompts' && (
                  <PromptsList
                    serverId={selectedServer.config.id}
                    isConnected={selectedServer.status.connected}
                  />
                )}
                {activeTab === 'resources' && (
                  <ResourcesList
                    serverId={selectedServer.config.id}
                    isConnected={selectedServer.status.connected}
                  />
                )}
              </div>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center text-muted-foreground">
              서버를 선택하세요.
            </div>
          )}
        </div>
      </div>

      {/* Server Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
          <div className="bg-background border border-border rounded-lg w-full max-w-2xl max-h-[90vh] overflow-y-auto m-4">
            <div className="border-b border-border px-4 py-3 flex items-center justify-between">
              <h2 className="text-lg font-semibold">
                {editingServer ? '서버 편집' : '서버 추가'}
              </h2>
              <button
                onClick={handleCloseModal}
                className="p-2 rounded-lg hover:bg-muted transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-4">
              <div>
                <label className="block text-sm font-medium mb-1">이름 *</label>
                <input
                  type="text"
                  value={formData.name}
                  onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                  placeholder="서버 이름"
                />
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">연결 방식 *</label>
                <select
                  value={formData.transport}
                  onChange={(e) => {
                    const newTransport = e.target.value;
                    // URL 연결 선택 시 자동으로 streamable-http로 설정
                    const actualTransport = newTransport === 'url' 
                      ? 'streamable-http' 
                      : (newTransport as MCPServerConfig['transport']);
                    setFormData({
                      ...formData,
                      transport: actualTransport as MCPServerConfig['transport'] | 'url',
                    });
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="url">URL 연결 (간단)</option>
                  <option value="stdio">STDIO (고급)</option>
                  <option value="streamable-http">StreamableHTTP (고급)</option>
                  <option value="sse">SSE (고급)</option>
                </select>
                <p className="text-xs text-muted-foreground mt-1">
                  {formData.transport === 'url' || formData.transport === 'streamable-http' || formData.transport === 'sse'
                    ? 'URL만 입력하면 연결됩니다'
                    : 'Command와 Args를 입력해야 합니다'}
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium mb-1">설명</label>
                <input
                  type="text"
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                  placeholder="서버 설명"
                />
              </div>

              {formData.transport === 'stdio' && (
                <>
                  <div>
                    <label className="block text-sm font-medium mb-1">Command *</label>
                    <input
                      type="text"
                      value={formData.command}
                      onChange={(e) => setFormData({ ...formData, command: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                      placeholder="node"
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Args (JSON 배열, 선택사항)</label>
                    <textarea
                      value={formData.args}
                      onChange={(e) => setFormData({ ...formData, args: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring font-mono text-sm"
                      rows={3}
                      placeholder='["server.js"] (비워두면 빈 배열로 저장됩니다)'
                    />
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Env (JSON 객체, 선택사항)</label>
                    <textarea
                      value={formData.env}
                      onChange={(e) => setFormData({ ...formData, env: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring font-mono text-sm"
                      rows={3}
                      placeholder='{"NODE_ENV": "production"} (비워두면 빈 객체로 저장됩니다)'
                    />
                  </div>
                </>
              )}

              {(formData.transport === 'url' || formData.transport === 'streamable-http' || formData.transport === 'sse') && (
                <>
                  <div>
                    <label className="block text-sm font-medium mb-1">연결 URL *</label>
                    <input
                      type="url"
                      value={formData.url}
                      onChange={(e) => setFormData({ ...formData, url: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                      placeholder="http://localhost:3000/mcp"
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      MCP 서버의 URL을 입력하세요. 예: http://localhost:3000/mcp
                    </p>
                  </div>
                  <div>
                    <label className="block text-sm font-medium mb-1">Authorization 헤더 (선택사항)</label>
                    <input
                      type="text"
                      value={
                        formData.headers
                          ? (() => {
                              try {
                                const parsed = JSON.parse(formData.headers);
                                return parsed.Authorization || parsed.authorization || '';
                              } catch {
                                return '';
                              }
                            })()
                          : ''
                      }
                      onChange={(e) => {
                        const authValue = e.target.value;
                        if (authValue) {
                          setFormData({
                            ...formData,
                            headers: JSON.stringify({ Authorization: authValue }, null, 2),
                          });
                        } else {
                          setFormData({ ...formData, headers: '' });
                        }
                      }}
                      className="w-full px-3 py-2 rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring"
                      placeholder="Bearer your-token-here 또는 직접 입력"
                    />
                    <p className="text-xs text-muted-foreground mt-1">
                      인증이 필요한 서버의 경우 Authorization 헤더를 입력하세요. 예: Bearer token123
                    </p>
                  </div>
                  <details className="border border-border rounded-lg p-3">
                    <summary className="text-sm font-medium cursor-pointer text-muted-foreground hover:text-foreground">
                      고급: 전체 Headers 설정 (JSON)
                    </summary>
                    <div className="mt-2">
                      <textarea
                        value={formData.headers}
                        onChange={(e) => setFormData({ ...formData, headers: e.target.value })}
                        className="w-full px-3 py-2 rounded-lg border border-input bg-background focus:outline-none focus:ring-2 focus:ring-ring font-mono text-sm"
                        rows={3}
                        placeholder='{"Authorization": "Bearer token", "X-Custom-Header": "value"}'
                      />
                      <p className="text-xs text-muted-foreground mt-1">
                        여러 헤더를 설정하려면 JSON 형식으로 입력하세요. 형식이 맞지 않아도 저장됩니다.
                      </p>
                    </div>
                  </details>
                </>
              )}

              {hasSensitiveData({
                ...formData,
                transport: (formData.transport === 'url' ? 'streamable-http' : formData.transport) as MCPServerConfig['transport'],
                id: editingServer?.id || '',
                createdAt: editingServer?.createdAt || Date.now(),
                updatedAt: Date.now(),
              } as unknown as MCPServerConfig) && (
                <div className="bg-yellow-500/10 border border-yellow-500/20 rounded-lg p-3 flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-yellow-600 flex-shrink-0 mt-0.5" />
                  <p className="text-xs text-yellow-800 dark:text-yellow-200">
                    민감한 정보가 포함되어 있습니다. 공용 PC에서는 저장하지 마세요.
                  </p>
                </div>
              )}
            </div>

            <div className="border-t border-border px-4 py-3 flex justify-end gap-2">
              <button
                onClick={handleCloseModal}
                className="px-4 py-2 rounded-lg hover:bg-muted transition-colors text-sm"
              >
                취소
              </button>
              <button
                onClick={handleSave}
                disabled={
                  !formData.name || 
                  (formData.transport === 'stdio' && !formData.command) || 
                  ((formData.transport === 'url' || formData.transport === 'streamable-http' || formData.transport === 'sse') && !formData.url)
                }
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors text-sm disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Save className="w-4 h-4" />
                저장
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

