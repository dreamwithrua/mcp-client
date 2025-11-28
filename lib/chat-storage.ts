import { supabase } from './supabase-client';

export interface Attachment {
  name: string;
  type: string;
  size: number;
  data: string; // base64 encoded
}

export interface FunctionCall {
  name: string;
  arguments: Record<string, unknown>;
  result?: unknown;
  error?: string;
}

export interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachments?: Attachment[];
  functionCalls?: FunctionCall[];
}

export interface Project {
  id: string;
  title: string;
  color: string;
  createdAt: number;
  updatedAt: number;
  sessionIds: string[];
}

// 프로젝트별 자동 색상 팔레트 (구분이 잘 되는 색상들)
const PROJECT_COLORS = [
  '#ef4444', // red
  '#f97316', // orange
  '#f59e0b', // amber
  '#84cc16', // lime
  '#22c55e', // green
  '#14b8a6', // teal
  '#06b6d4', // cyan
  '#3b82f6', // blue
  '#6366f1', // indigo
  '#8b5cf6', // violet
  '#a855f7', // purple
  '#d946ef', // fuchsia
  '#ec4899', // pink
  '#f43f5e', // rose
];

/**
 * 프로젝트 ID를 기반으로 일관된 색상 생성
 */
export function generateProjectColor(projectId: string): string {
  // 프로젝트 ID의 해시를 계산하여 색상 인덱스 결정
  let hash = 0;
  for (let i = 0; i < projectId.length; i++) {
    const char = projectId.charCodeAt(i);
    hash = ((hash << 5) - hash) + char;
    hash = hash & hash; // Convert to 32bit integer
  }
  const index = Math.abs(hash) % PROJECT_COLORS.length;
  return PROJECT_COLORS[index];
}

export interface ChatSession {
  id: string;
  title: string;
  createdAt: number;
  updatedAt: number;
  messages: Message[];
  projectId?: string | null;
}

export interface ChatSessionsData {
  sessions: ChatSession[];
  currentSessionId: string | null;
  projects: Project[];
  currentProjectId: string | null;
}

/**
 * Supabase에서 세션 데이터 로드
 */
export async function loadChatSessions(): Promise<ChatSessionsData> {
  try {
    // 프로젝트 로드
    const { data: projectsData, error: projectsError } = await supabase
      .from('projects')
      .select('*')
      .order('updated_at', { ascending: false });

    if (projectsError) {
      console.error('Failed to load projects:', projectsError);
    }

    // 세션 로드
    const { data: sessionsData, error: sessionsError } = await supabase
      .from('chat_sessions')
      .select('*')
      .order('updated_at', { ascending: false });

    if (sessionsError) {
      console.error('Failed to load sessions:', sessionsError);
    }

    // 현재 상태 로드
    const { data: stateData, error: stateError } = await supabase
      .from('app_state')
      .select('*')
      .eq('id', 'singleton')
      .single();

    if (stateError && stateError.code !== 'PGRST116') {
      // PGRST116은 "no rows returned" 에러이므로 무시
      console.error('Failed to load app state:', stateError);
    }

    // 데이터 변환
    const sessions: ChatSession[] = (sessionsData || []).map((s) => ({
      id: s.id,
      title: s.title,
      createdAt: s.created_at,
      updatedAt: s.updated_at,
      messages: (s.messages as Message[]) || [],
      projectId: s.project_id || null,
    }));

    // 디버깅: 세션 데이터 확인
    if (process.env.NODE_ENV === 'development') {
      console.log('[loadChatSessions] 로드된 세션:', sessions.map(s => ({
        id: s.id,
        title: s.title,
        projectId: s.projectId,
      })));
    }

    // 프로젝트의 sessionIds를 실제 세션 데이터와 동기화
    const projects: Project[] = (projectsData || []).map((p) => {
      const actualSessionIds = sessions
        .filter((s) => s.projectId === p.id)
        .map((s) => s.id);
      
      // 색상이 없으면 자동 생성
      const color = p.color || generateProjectColor(p.id);
      
      // 디버깅: 프로젝트별 세션 확인
      if (process.env.NODE_ENV === 'development') {
        console.log(`[loadChatSessions] 프로젝트 ${p.title} (${p.id}):`, {
          DB의sessionIds: p.session_ids,
          실제세션ID들: actualSessionIds,
          매칭세션: sessions.filter(s => s.projectId === p.id).map(s => ({ id: s.id, title: s.title })),
        });
      }
      
      // sessionIds가 실제 세션과 다르거나 색상이 없으면 업데이트 (비동기로 처리)
      const needsUpdate = JSON.stringify(p.session_ids || []) !== JSON.stringify(actualSessionIds) || !p.color;
      if (needsUpdate) {
        supabase
          .from('projects')
          .update({
            session_ids: actualSessionIds,
            color,
            updated_at: Date.now(),
          })
          .eq('id', p.id)
          .then(() => {
            // 업데이트 완료 (에러는 무시)
          });
      }

      return {
        id: p.id,
        title: p.title,
        color,
        createdAt: p.created_at,
        updatedAt: p.updated_at,
        sessionIds: actualSessionIds,
      };
    });

    return {
      sessions,
      currentSessionId: stateData?.current_session_id || null,
      projects,
      currentProjectId: stateData?.current_project_id || null,
    };
  } catch (error) {
    console.error('Failed to load chat sessions:', error);
    return {
      sessions: [],
      currentSessionId: null,
      projects: [],
      currentProjectId: null,
    };
  }
}

/**
 * 세션 데이터를 Supabase에 저장
 */
export async function saveChatSessions(data: ChatSessionsData): Promise<void> {
  try {
    // 트랜잭션처럼 처리하기 위해 순차적으로 실행
    // 프로젝트 저장/업데이트
    const projects = Array.isArray(data.projects) ? data.projects : [];
    for (const project of projects) {
      const { error } = await supabase.from('projects').upsert({
        id: project.id,
        title: project.title,
        color: project.color || generateProjectColor(project.id),
        created_at: project.createdAt,
        updated_at: project.updatedAt,
        session_ids: project.sessionIds,
      });

      if (error) {
        console.error('Failed to save project:', error);
      }
    }

    // 세션 저장/업데이트
    const sessions = Array.isArray(data.sessions) ? data.sessions : [];
    for (const session of sessions) {
      const sessionData = {
        id: session.id,
        title: session.title,
        created_at: session.createdAt,
        updated_at: session.updatedAt,
        project_id: session.projectId || null,
        messages: session.messages,
      };
      
      // 디버깅: 저장되는 세션 데이터 확인
      if (process.env.NODE_ENV === 'development') {
        console.log('[saveChatSessions] 세션 저장:', {
          id: session.id,
          title: session.title,
          projectId: session.projectId,
          project_id: sessionData.project_id,
        });
      }
      
      const { error } = await supabase.from('chat_sessions').upsert(sessionData);

      if (error) {
        console.error('Failed to save session:', error);
      }
    }

    // 현재 상태 저장/업데이트
    const { error: stateError } = await supabase.from('app_state').upsert({
      id: 'singleton',
      current_session_id: data.currentSessionId,
      current_project_id: data.currentProjectId,
    });

    if (stateError) {
      console.error('Failed to save app state:', stateError);
    }
  } catch (error) {
    console.error('Failed to save chat sessions:', error);
  }
}

/**
 * 새 세션 생성
 */
export function createNewSession(): ChatSession {
  const now = Date.now();
  return {
    id: `session-${now}`,
    title: '새 대화',
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
}

/**
 * 세션 제목 업데이트 (첫 사용자 메시지 기반)
 */
export function updateSessionTitle(session: ChatSession): ChatSession {
  const firstUserMessage = session.messages.find((m) => m.role === 'user');
  if (firstUserMessage && session.title === '새 대화') {
    const title = firstUserMessage.content.slice(0, 30).trim() || '새 대화';
    return { ...session, title };
  }
  return session;
}

/**
 * 세션 삭제
 */
export async function deleteSession(sessionId: string): Promise<void> {
  try {
    // 세션이 속한 프로젝트 확인
    const { data: sessionData } = await supabase
      .from('chat_sessions')
      .select('project_id')
      .eq('id', sessionId)
      .single();

    // 세션 삭제
    const { error: deleteError } = await supabase
      .from('chat_sessions')
      .delete()
      .eq('id', sessionId);

    if (deleteError) {
      console.error('Failed to delete session:', deleteError);
      return;
    }

    // 프로젝트의 sessionIds에서 제거
    if (sessionData?.project_id) {
      const { data: projectData } = await supabase
        .from('projects')
        .select('session_ids')
        .eq('id', sessionData.project_id)
        .single();

      if (projectData) {
        const updatedSessionIds = (projectData.session_ids || []).filter(
          (id: string) => id !== sessionId
        );
        await supabase
          .from('projects')
          .update({
            session_ids: updatedSessionIds,
            updated_at: Date.now(),
          })
          .eq('id', sessionData.project_id);
      }
    }
  } catch (error) {
    console.error('Failed to delete session:', error);
  }
}

/**
 * 모든 세션 삭제
 */
export async function clearAllSessions(): Promise<void> {
  try {
    // 모든 세션 삭제
    const { error: sessionsError } = await supabase
      .from('chat_sessions')
      .delete()
      .neq('id', ''); // 모든 행 삭제

    if (sessionsError) {
      console.error('Failed to clear sessions:', sessionsError);
    }

    // 모든 프로젝트 삭제
    const { error: projectsError } = await supabase
      .from('projects')
      .delete()
      .neq('id', ''); // 모든 행 삭제

    if (projectsError) {
      console.error('Failed to clear projects:', projectsError);
    }

    // 앱 상태 초기화
    const { error: stateError } = await supabase
      .from('app_state')
      .update({
        current_session_id: null,
        current_project_id: null,
      })
      .eq('id', 'singleton');

    if (stateError) {
      console.error('Failed to clear app state:', stateError);
    }
  } catch (error) {
    console.error('Failed to clear all sessions:', error);
  }
}

/**
 * 새 프로젝트 생성
 */
export function createProject(title: string): Project {
  const now = Date.now();
  const id = `project-${now}`;
  return {
    id,
    title: title.trim() || '새 프로젝트',
    color: generateProjectColor(id),
    createdAt: now,
    updatedAt: now,
    sessionIds: [],
  };
}

/**
 * 프로젝트 이름 수정
 */
export async function updateProject(projectId: string, title: string): Promise<void> {
  try {
    const { error } = await supabase
      .from('projects')
      .update({
        title: title.trim(),
        updated_at: Date.now(),
      })
      .eq('id', projectId);

    if (error) {
      console.error('Failed to update project:', error);
    }
  } catch (error) {
    console.error('Failed to update project:', error);
  }
}

/**
 * 프로젝트 삭제 (세션은 기본 프로젝트로 이동)
 */
export async function deleteProject(projectId: string): Promise<void> {
  try {
    // 프로젝트에 속한 세션들의 projectId를 null로 설정
    const { error: sessionsError } = await supabase
      .from('chat_sessions')
      .update({ project_id: null })
      .eq('project_id', projectId);

    if (sessionsError) {
      console.error('Failed to update sessions:', sessionsError);
    }

    // 프로젝트 삭제
    const { error: deleteError } = await supabase
      .from('projects')
      .delete()
      .eq('id', projectId);

    if (deleteError) {
      console.error('Failed to delete project:', deleteError);
    }

    // 현재 프로젝트가 삭제된 프로젝트면 null로 설정
    const { data: stateData } = await supabase
      .from('app_state')
      .select('current_project_id')
      .eq('id', 'singleton')
      .single();

    if (stateData?.current_project_id === projectId) {
      await supabase
        .from('app_state')
        .update({ current_project_id: null })
        .eq('id', 'singleton');
    }
  } catch (error) {
    console.error('Failed to delete project:', error);
  }
}

/**
 * 세션을 프로젝트에 추가
 */
export async function addSessionToProject(sessionId: string, projectId: string): Promise<void> {
  try {
    // 먼저 이전 프로젝트 ID를 가져옴 (세션 업데이트 전에)
    const { data: sessionDataBefore } = await supabase
      .from('chat_sessions')
      .select('project_id')
      .eq('id', sessionId)
      .single();

    const previousProjectId = sessionDataBefore?.project_id;

    // 세션의 projectId 업데이트
    const { error: sessionError } = await supabase
      .from('chat_sessions')
      .update({ project_id: projectId })
      .eq('id', sessionId);

    if (sessionError) {
      console.error('Failed to update session:', sessionError);
      return;
    }

    // 프로젝트의 sessionIds 배열 업데이트
    const { data: projectData } = await supabase
      .from('projects')
      .select('session_ids')
      .eq('id', projectId)
      .single();

    if (projectData) {
      const sessionIds = projectData.session_ids || [];
      if (!sessionIds.includes(sessionId)) {
        const updatedSessionIds = [...sessionIds, sessionId];
        const { error: projectError } = await supabase
          .from('projects')
          .update({
            session_ids: updatedSessionIds,
            updated_at: Date.now(),
          })
          .eq('id', projectId);

        if (projectError) {
          console.error('Failed to update project:', projectError);
        }
      }
    }

    // 이전 프로젝트가 있었고 다른 프로젝트라면 제거
    if (previousProjectId && previousProjectId !== projectId) {
      const { data: previousProjectData } = await supabase
        .from('projects')
        .select('session_ids')
        .eq('id', previousProjectId)
        .single();

      if (previousProjectData) {
        const updatedPreviousSessionIds = (previousProjectData.session_ids || []).filter(
          (id: string) => id !== sessionId
        );
        await supabase
          .from('projects')
          .update({
            session_ids: updatedPreviousSessionIds,
            updated_at: Date.now(),
          })
          .eq('id', previousProjectId);
      }
    }
  } catch (error) {
    console.error('Failed to add session to project:', error);
  }
}

/**
 * 세션을 프로젝트에서 제거 (기본 프로젝트로 이동)
 */
export async function removeSessionFromProject(sessionId: string): Promise<void> {
  try {
    // 세션의 projectId를 null로 설정
    const { data: sessionData, error: sessionError } = await supabase
      .from('chat_sessions')
      .select('project_id')
      .eq('id', sessionId)
      .single();

    if (sessionError || !sessionData?.project_id) {
      return;
    }

    const previousProjectId = sessionData.project_id;

    const { error: updateError } = await supabase
      .from('chat_sessions')
      .update({ project_id: null })
      .eq('id', sessionId);

    if (updateError) {
      console.error('Failed to update session:', updateError);
      return;
    }

    // 프로젝트에서 세션 제거
    const { data: projectData } = await supabase
      .from('projects')
      .select('session_ids')
      .eq('id', previousProjectId)
      .single();

    if (projectData) {
      const updatedSessionIds = (projectData.session_ids || []).filter(
        (id: string) => id !== sessionId
      );
      const { error: projectError } = await supabase
        .from('projects')
        .update({
          session_ids: updatedSessionIds,
          updated_at: Date.now(),
        })
        .eq('id', previousProjectId);

      if (projectError) {
        console.error('Failed to update project:', projectError);
      }
    }
  } catch (error) {
    console.error('Failed to remove session from project:', error);
  }
}
