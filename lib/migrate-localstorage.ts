import type {
  ChatSessionsData,
  ChatSession,
  Project,
  Message,
} from './chat-storage';
import { supabase } from './supabase-client';

const STORAGE_KEY = 'ai-chat-sessions';
const OLD_STORAGE_KEY = 'ai-chat-history';
const MIGRATION_FLAG_KEY = 'migrated-to-supabase';

/**
 * localStorage에서 기존 데이터를 로드
 */
function loadFromLocalStorage(): ChatSessionsData | null {
  try {
    // 이미 마이그레이션되었는지 확인
    if (localStorage.getItem(MIGRATION_FLAG_KEY) === 'true') {
      return null;
    }

    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved) as ChatSessionsData;
      // 기본 구조 검증
      if (parsed.sessions && Array.isArray(parsed.sessions)) {
        return parsed;
      }
    }

    // 기존 단일 세션 데이터 마이그레이션 시도
    const oldData = localStorage.getItem(OLD_STORAGE_KEY);
    if (oldData) {
      const messages: Message[] = JSON.parse(oldData);
      if (Array.isArray(messages) && messages.length > 0) {
        // 첫 사용자 메시지로 제목 생성
        const firstUserMessage = messages.find((m) => m.role === 'user');
        const title = firstUserMessage
          ? firstUserMessage.content.slice(0, 30).trim() || '새 대화'
          : '새 대화';

        const now = Date.now();
        const session: ChatSession = {
          id: `session-${now}`,
          title,
          createdAt: now,
          updatedAt: now,
          messages,
        };

        return {
          sessions: [session],
          currentSessionId: session.id,
          projects: [],
          currentProjectId: null,
        };
      }
    }

    return null;
  } catch (error) {
    console.error('Failed to load from localStorage:', error);
    return null;
  }
}

/**
 * localStorage 데이터를 Supabase로 마이그레이션
 */
export async function migrateLocalStorageToSupabase(): Promise<boolean> {
  try {
    // 이미 마이그레이션되었는지 확인
    if (localStorage.getItem(MIGRATION_FLAG_KEY) === 'true') {
      return false;
    }

    // localStorage에서 데이터 로드
    const data = loadFromLocalStorage();
    if (!data) {
      // 마이그레이션할 데이터가 없음
      localStorage.setItem(MIGRATION_FLAG_KEY, 'true');
      return false;
    }

    // Supabase로 데이터 마이그레이션
    // 프로젝트 저장
    for (const project of data.projects) {
      const { error } = await supabase.from('projects').upsert({
        id: project.id,
        title: project.title,
        created_at: project.createdAt,
        updated_at: project.updatedAt,
        session_ids: project.sessionIds,
      });

      if (error) {
        console.error('Failed to migrate project:', error);
        throw error;
      }
    }

    // 세션 저장
    for (const session of data.sessions) {
      const { error } = await supabase.from('chat_sessions').upsert({
        id: session.id,
        title: session.title,
        created_at: session.createdAt,
        updated_at: session.updatedAt,
        project_id: session.projectId || null,
        messages: session.messages,
      });

      if (error) {
        console.error('Failed to migrate session:', error);
        throw error;
      }
    }

    // 현재 상태 저장
    const { error: stateError } = await supabase.from('app_state').upsert({
      id: 'singleton',
      current_session_id: data.currentSessionId,
      current_project_id: data.currentProjectId,
    });

    if (stateError) {
      console.error('Failed to migrate app state:', stateError);
      throw stateError;
    }

    // 마이그레이션 완료 플래그 설정
    localStorage.setItem(MIGRATION_FLAG_KEY, 'true');

    console.log('Successfully migrated localStorage data to Supabase');
    return true;
  } catch (error) {
    console.error('Failed to migrate localStorage to Supabase:', error);
    return false;
  }
}

/**
 * 마이그레이션 후 localStorage 데이터 정리 (선택적)
 */
export function clearLocalStorageData(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(OLD_STORAGE_KEY);
    console.log('Cleared localStorage data');
  } catch (error) {
    console.error('Failed to clear localStorage:', error);
  }
}

/**
 * 마이그레이션 상태 확인
 */
export function isMigrated(): boolean {
  return localStorage.getItem(MIGRATION_FLAG_KEY) === 'true';
}

