'use client';

import { useState, useRef, useEffect } from 'react';
import { ChevronDown, Plus, Edit2, Trash2 } from 'lucide-react';
import { Project, generateProjectColor } from '@/lib/chat-storage';
import ProjectModal from './ProjectModal';
import {
  createProject,
  updateProject,
  deleteProject,
  loadChatSessions,
  saveChatSessions,
} from '@/lib/chat-storage';

// 색상 인디케이터 컴포넌트
function ColorIndicator({ color }: { color: string }) {
  return (
    <div
      className="w-3 h-3 rounded-full flex-shrink-0"
      style={{ backgroundColor: color }}
    />
  );
}

interface ProjectSelectorProps {
  currentProjectId: string | null;
  projects: Project[];
  onProjectChange: (projectId: string | null) => void;
}

export default function ProjectSelector({
  currentProjectId,
  projects,
  onProjectChange,
}: ProjectSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [modalMode, setModalMode] = useState<'create' | 'edit'>('create');
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);

  // 드롭다운 외부 클릭 시 닫기
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        dropdownRef.current &&
        !dropdownRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const currentProject =
    currentProjectId === null
      ? { id: null, title: '기본', color: '#6b7280', sessionIds: [] }
      : projects.find((p) => p.id === currentProjectId);

  const handleCreateProject = () => {
    setModalMode('create');
    setEditingProject(null);
    setIsModalOpen(true);
    setIsOpen(false);
  };

  const handleEditProject = (project: Project, e: React.MouseEvent) => {
    e.stopPropagation();
    setModalMode('edit');
    setEditingProject(project);
    setIsModalOpen(true);
    setIsOpen(false);
  };

  const handleDeleteProject = async (projectId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (confirm('이 프로젝트를 삭제하시겠습니까? 프로젝트에 속한 채팅은 기본 프로젝트로 이동됩니다.')) {
      await deleteProject(projectId);
      const data = await loadChatSessions();
      onProjectChange(data.currentProjectId);
      setIsOpen(false);
    }
  };

  const handleModalSubmit = async (title: string) => {
    if (modalMode === 'create') {
      const newProject = createProject(title);
      const data = await loadChatSessions();
      const updatedProjects = [...(data.projects || []), newProject];
      await saveChatSessions({
        ...data,
        projects: updatedProjects,
        currentProjectId: newProject.id,
      });
      onProjectChange(newProject.id);
    } else if (editingProject) {
      await updateProject(editingProject.id, title);
      const data = await loadChatSessions();
      onProjectChange(data.currentProjectId);
    }
  };

  const handleSelectProject = async (projectId: string | null) => {
    const data = await loadChatSessions();
    await saveChatSessions({
      ...data,
      currentProjectId: projectId,
    });
    onProjectChange(projectId);
    setIsOpen(false);
  };

  return (
    <>
      <div className="relative" ref={dropdownRef}>
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="flex items-center gap-2 px-3 py-1.5 rounded-lg hover:bg-muted transition-colors text-sm border border-input"
          title="프로젝트 선택"
        >
          <ColorIndicator color={currentProject?.color || '#6b7280'} />
          <span className="max-w-[120px] truncate">
            {currentProject?.title || '기본'}
          </span>
          <ChevronDown
            className={`w-4 h-4 transition-transform ${
              isOpen ? 'rotate-180' : ''
            }`}
          />
        </button>

        {isOpen && (
          <div className="absolute top-full left-0 mt-1 w-64 bg-background border border-border rounded-lg shadow-lg z-50">
            <div className="p-2">
              {/* 기본 프로젝트 */}
              <button
                onClick={() => handleSelectProject(null)}
                className={`w-full text-left px-3 py-2 rounded-lg transition-colors ${
                  currentProjectId === null
                    ? 'bg-primary/10 text-primary'
                    : 'hover:bg-muted'
                }`}
              >
                <div className="flex items-center gap-2">
                  <ColorIndicator color="#6b7280" />
                  <span className="flex-1">기본</span>
                </div>
              </button>

              {/* 프로젝트 목록 */}
              {projects.map((project) => (
                <div
                  key={project.id}
                  className={`group relative px-3 py-2 rounded-lg transition-colors ${
                    currentProjectId === project.id
                      ? 'bg-primary/10 text-primary'
                      : 'hover:bg-muted'
                  }`}
                >
                  <button
                    onClick={() => handleSelectProject(project.id)}
                    className="w-full text-left flex items-center gap-2"
                  >
                    <ColorIndicator color={project.color || generateProjectColor(project.id)} />
                    <span className="flex-1 truncate">{project.title}</span>
                    <span className="text-xs text-muted-foreground">
                      {project.sessionIds.length}
                    </span>
                  </button>
                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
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
              ))}

              {/* 새 프로젝트 생성 버튼 */}
              <button
                onClick={handleCreateProject}
                className="w-full mt-2 px-3 py-2 rounded-lg border border-dashed border-input hover:bg-muted transition-colors flex items-center gap-2 text-sm text-muted-foreground"
              >
                <Plus className="w-4 h-4" />
                <span>새 프로젝트</span>
              </button>
            </div>
          </div>
        )}
      </div>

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

