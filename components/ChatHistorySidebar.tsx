'use client';

import { useState, useEffect } from 'react';
import { X, Plus, Trash2, MessageSquare, ChevronDown, ChevronRight, Edit2 } from 'lucide-react';
import { ChatSession, Project, generateProjectColor } from '@/lib/chat-storage';
import ProjectModal from './ProjectModal';
import {
  createProject,
  updateProject,
  deleteProject,
  loadChatSessions,
  saveChatSessions,
} from '@/lib/chat-storage';

// 색상 인디케이터 컴포넌트
function ColorIndicator({ color, size = 'md' }: { color: string; size?: 'sm' | 'md' }) {
  const sizeClass = size === 'sm' ? 'w-2 h-2' : 'w-3 h-3';
  return (
    <div
      className={`${sizeClass} rounded-full flex-shrink-0`}
      style={{ backgroundColor: color }}
    />
  );
}

interface ChatHistorySidebarProps {
  isOpen: boolean;
  onClose: () => void;
  sessions: ChatSession[];
  projects: Project[];
  currentSessionId: string | null;
  currentProjectId: string | null;
  onSelectSession: (sessionId: string) => void;
  onNewSession: () => void;
  onDeleteSession: (sessionId: string) => void;
  onClearAllSessions: () => void;
  onProjectChange: (projectId: string | null) => void;
}

function formatDate(timestamp: number): string {
  const date = new Date(timestamp);
  const now = new Date();
  const diff = now.getTime() - date.getTime();
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));

  if (days === 0) {
    return '오늘';
  } else if (days === 1) {
    return '어제';
  } else if (days < 7) {
    return `${days}일 전`;
  } else {
    return date.toLocaleDateString('ko-KR', {
      month: 'short',
      day: 'numeric',
    });
  }
}

export default function ChatHistorySidebar({
  isOpen,
  onClose,
  sessions,
  projects,
  currentSessionId,
  currentProjectId,
  onSelectSession,
  onNewSession,
  onDeleteSession,
  onClearAllSessions,
  onProjectChange,
}: ChatHistorySidebarProps) {
  const [expandedProjects, setExpandedProjects] = useState<Set<string | null>>(
    new Set([null]) // 기본 프로젝트는 기본적으로 펼쳐짐
  );
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingProject, setEditingProject] = useState<Project | null>(null);

  // 현재 프로젝트가 변경되면 해당 프로젝트를 펼침
  useEffect(() => {
    if (currentProjectId !== null) {
      setExpandedProjects((prev) => new Set([...prev, currentProjectId]));
    }
  }, [currentProjectId]);

  const handleDelete = (e: React.MouseEvent, sessionId: string) => {
    e.stopPropagation();
    if (confirm('이 대화를 삭제하시겠습니까?')) {
      onDeleteSession(sessionId);
    }
  };

  const toggleProject = (projectId: string | null) => {
    setExpandedProjects((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(projectId)) {
        newSet.delete(projectId);
      } else {
        newSet.add(projectId);
      }
      return newSet;
    });
  };

  const handleProjectClick = (projectId: string | null) => {
    onProjectChange(projectId);
    toggleProject(projectId);
  };

  const handleCreateProject = () => {
    setModalMode('create');
    setEditingProject(null);
    setIsModalOpen(true);
  };

  const handleEditProject = (project: Project, e: React.MouseEvent) => {
    e.stopPropagation();
    setModalMode('edit');
    setEditingProject(project);
    setIsModalOpen(true);
  };

  const handleDeleteProject = async (projectId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm('이 프로젝트를 삭제하시겠습니까? 프로젝트에 속한 채팅은 기본 프로젝트로 이동됩니다.')) {
      await deleteProject(projectId);
      const data = await loadChatSessions();
      onProjectChange(data.currentProjectId);
      // 프로젝트 목록을 다시 로드하기 위해 부모 컴포넌트에 알림 필요
      // 일단 여기서는 저장만 하고 부모가 다시 로드하도록 함
    }
  };

  const handleModalSubmit = async (title: string) => {
    if (modalMode === 'create') {
      const newProject = createProject(title);
      const data = await loadChatSessions();
      const updatedProjects = [...data.projects, newProject];
      await saveChatSessions({
        ...data,
        projects: updatedProjects,
        currentProjectId: newProject.id,
      });
      onProjectChange(newProject.id);
      setExpandedProjects((prev) => new Set([...prev, newProject.id]));
    } else if (editingProject) {
      await updateProject(editingProject.id, title);
      const data = await loadChatSessions();
      onProjectChange(data.currentProjectId);
    }
    setIsModalOpen(false);
  };

  // 기본 프로젝트 세션들 (projectId가 null이거나 없는 세션)
  const defaultSessions = sessions
    .filter((s) => !s.projectId || s.projectId === null)
    .sort((a, b) => b.updatedAt - a.updatedAt);

  // 프로젝트별로 세션 그룹화
  const projectSessionsMap = new Map<string, ChatSession[]>();
  projects.forEach((project) => {
    const projectSessions = sessions
      .filter((s) => s.projectId === project.id)
      .sort((a, b) => b.updatedAt - a.updatedAt);
    projectSessionsMap.set(project.id, projectSessions);
  });

  const hasAnySessions = sessions.length > 0;
  const hasAnyProjects = projects.length > 0;

  return (
    <>
      {/* Overlay for mobile */}
      {isOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-40 md:hidden"
          onClick={onClose}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`fixed left-0 top-0 h-full w-80 bg-background border-r border-border z-50 transform transition-transform duration-300 ease-in-out md:relative md:z-auto ${
          isOpen ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        <div className="flex flex-col h-full">
          {/* Header */}
          <div className="flex items-center justify-between p-4 border-b border-border">
            <h2 className="text-lg font-semibold">채팅 히스토리</h2>
            <div className="flex items-center gap-2">
              {hasAnySessions && (
                <button
                  onClick={onClearAllSessions}
                  className="p-2 rounded-lg hover:bg-muted transition-colors text-destructive"
                  title="모든 히스토리 삭제"
                >
                  <Trash2 className="w-5 h-5" />
                </button>
              )}
              <button
                onClick={onNewSession}
                className="p-2 rounded-lg hover:bg-muted transition-colors"
                title="새 대화"
              >
                <Plus className="w-5 h-5" />
              </button>
              <button
                onClick={onClose}
                className="p-2 rounded-lg hover:bg-muted transition-colors md:hidden"
                title="닫기"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Project and Session List */}
          <div className="flex-1 overflow-y-auto">
            {!hasAnySessions && !hasAnyProjects ? (
              <div className="flex flex-col items-center justify-center h-full text-center text-muted-foreground p-4">
                <MessageSquare className="w-12 h-12 mb-4 opacity-50" />
                <p className="text-sm">저장된 대화가 없습니다</p>
                <p className="text-xs mt-2">새 대화를 시작해보세요</p>
              </div>
            ) : (
              <div className="p-2 space-y-1">
                {/* 기본 프로젝트 */}
                <div>
                  <div
                    onClick={() => handleProjectClick(null)}
                    className={`group relative flex items-center gap-2 p-2 rounded-lg cursor-pointer transition-colors ${
                      currentProjectId === null
                        ? 'bg-primary/10 text-primary'
                        : 'hover:bg-muted'
                    }`}
                  >
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleProject(null);
                      }}
                      className="p-1 hover:bg-background rounded transition-colors"
                    >
                      {expandedProjects.has(null) ? (
                        <ChevronDown className="w-4 h-4" />
                      ) : (
                        <ChevronRight className="w-4 h-4" />
                      )}
                    </button>
                    <ColorIndicator color="#6b7280" />
                    <span className="flex-1 text-sm font-medium">기본</span>
                    <span className="text-xs text-muted-foreground">
                      {defaultSessions.length}
                    </span>
                  </div>

                  {/* 기본 프로젝트 세션들 */}
                  {expandedProjects.has(null) && (
                    <div className="ml-6 mt-1 space-y-1">
                      {defaultSessions.map((session) => (
                        <div
                          key={session.id}
                          onClick={() => {
                            onSelectSession(session.id);
                            onClose();
                          }}
                          className={`group relative p-2 rounded-lg cursor-pointer transition-colors ${
                            currentSessionId === session.id
                              ? 'bg-primary/10 border border-primary/20'
                              : 'hover:bg-muted'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium truncate">
                                {session.title}
                              </p>
                              <p className="text-xs text-muted-foreground mt-0.5">
                                {formatDate(session.updatedAt)}
                              </p>
                            </div>
                            <button
                              onClick={(e) => handleDelete(e, session.id)}
                              className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-destructive/10 transition-all"
                              title="삭제"
                            >
                              <Trash2 className="w-3 h-3 text-destructive" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* 프로젝트 목록 */}
                {projects.map((project) => {
                  const projectSessions = projectSessionsMap.get(project.id) || [];
                  const isExpanded = expandedProjects.has(project.id);
                  const isCurrentProject = currentProjectId === project.id;
                  const projectColor = project.color || generateProjectColor(project.id);

                  return (
                    <div key={project.id}>
                      <div
                        onClick={() => handleProjectClick(project.id)}
                        className={`group relative flex items-center gap-2 p-2 rounded-lg cursor-pointer transition-colors ${
                          isCurrentProject
                            ? 'bg-primary/10 text-primary'
                            : 'hover:bg-muted'
                        }`}
                      >
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleProject(project.id);
                          }}
                          className="p-1 hover:bg-background rounded transition-colors"
                        >
                          {isExpanded ? (
                            <ChevronDown className="w-4 h-4" />
                          ) : (
                            <ChevronRight className="w-4 h-4" />
                          )}
                        </button>
                        <ColorIndicator color={projectColor} />
                        <span className="flex-1 text-sm font-medium truncate">
                          {project.title}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {projectSessions.length}
                        </span>
                        <div className="opacity-0 group-hover:opacity-100 flex items-center gap-1 transition-opacity">
                          <button
                            onClick={(e) => handleEditProject(project, e)}
                            className="p-1 rounded hover:bg-background transition-colors"
                            title="편집"
                          >
                            <Edit2 className="w-3 h-3" />
                          </button>
                          <button
                            onClick={(e) => handleDeleteProject(project.id, e)}
                            className="p-1 rounded hover:bg-destructive/10 text-destructive transition-colors"
                            title="삭제"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>

                      {/* 프로젝트 세션들 */}
                      {isExpanded && (
                        <div className="ml-6 mt-1 space-y-1">
                          {projectSessions.length === 0 ? (
                            <div className="p-2 text-xs text-muted-foreground text-center">
                              세션이 없습니다
                            </div>
                          ) : (
                            projectSessions.map((session) => (
                              <div
                                key={session.id}
                                onClick={() => {
                                  onSelectSession(session.id);
                                  onClose();
                                }}
                                className={`group relative p-2 rounded-lg cursor-pointer transition-colors ${
                                  currentSessionId === session.id
                                    ? 'bg-primary/10 border border-primary/20'
                                    : 'hover:bg-muted'
                                }`}
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex-1 min-w-0">
                                    <p className="text-sm font-medium truncate">
                                      {session.title}
                                    </p>
                                    <p className="text-xs text-muted-foreground mt-0.5">
                                      {formatDate(session.updatedAt)}
                                    </p>
                                  </div>
                                  <button
                                    onClick={(e) => handleDelete(e, session.id)}
                                    className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-destructive/10 transition-all"
                                    title="삭제"
                                  >
                                    <Trash2 className="w-3 h-3 text-destructive" />
                                  </button>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}

                {/* 새 프로젝트 생성 버튼 */}
                <button
                  onClick={handleCreateProject}
                  className="w-full mt-2 px-3 py-2 rounded-lg border border-dashed border-input hover:bg-muted transition-colors flex items-center gap-2 text-sm text-muted-foreground"
                >
                  <Plus className="w-4 h-4" />
                  <span>새 프로젝트</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* 프로젝트 모달 */}
      <ProjectModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onSubmit={handleModalSubmit}
        initialTitle={editingProject?.title || ''}
        mode={modalMode}
      />
    </>
  );
}
