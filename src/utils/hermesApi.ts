import { invoke } from '@tauri-apps/api/core';
import { listen } from '@tauri-apps/api/event';
import type { ChatMessageItem, ChatStreamEvent } from '../types/hermes';
import { resolveBridgeBase, resolveBridgeToken, type DataMode } from './snapshotSource';

function authHeaders(): Record<string, string> {
  const token = resolveBridgeToken();
  const h: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  if (token) {
    h['X-Hermes-Token'] = token;
  }
  return h;
}

async function bridgeJson<T>(
  path: string,
  options: { method?: 'GET' | 'POST'; body?: unknown } = {}
): Promise<T> {
  const base = resolveBridgeBase();
  const res = await fetch(`${base}${path}`, {
    method: options.method ?? 'GET',
    headers: authHeaders(),
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    cache: 'no-store',
  });
  const text = await res.text();
  let parsed: unknown = {};
  try {
    parsed = text ? JSON.parse(text) : {};
  } catch {
    throw new Error(text || `HTTP ${res.status}`);
  }
  if (!res.ok) {
    const msg =
      typeof parsed === 'object' && parsed && 'error' in parsed
        ? String((parsed as { error: unknown }).error)
        : `Bridge error ${res.status}`;
    throw new Error(msg);
  }
  return parsed as T;
}

export async function apiGetSessionMessages(
  sessionId: string,
  dataMode: DataMode
): Promise<ChatMessageItem[]> {
  if (dataMode === 'tauri') {
    return invoke<ChatMessageItem[]>('get_session_messages', { sessionId });
  }
  if (dataMode === 'bridge') {
    return bridgeJson<ChatMessageItem[]>(
      `/api/chat/history?session_id=${encodeURIComponent(sessionId)}`
    );
  }
  return [];
}

export async function apiStageChatAttachment(
  fileName: string,
  bytes: number[],
  dataMode: DataMode
): Promise<string> {
  if (dataMode === 'tauri') {
    return invoke<string>('stage_chat_attachment', { fileName, bytes });
  }
  if (dataMode === 'bridge') {
    const res = await bridgeJson<{ path: string }>('/api/chat/upload', {
      method: 'POST',
      body: { file_name: fileName, bytes },
    });
    return res.path;
  }
  throw new Error('Attachments require Desktop Tauri or Live Bridge connection.');
}

export async function apiSendSessionChat(
  params: {
    sessionId: string | null;
    prompt: string;
    attachmentPaths: string[];
    model: string | null;
    cwd: string | null;
  },
  dataMode: DataMode
): Promise<string> {
  if (dataMode === 'tauri') {
    return invoke<string>('send_session_chat', {
      sessionId: params.sessionId,
      prompt: params.prompt,
      attachmentPaths: params.attachmentPaths,
      model: params.model,
      cwd: params.cwd,
    });
  }
  if (dataMode === 'bridge') {
    const res = await bridgeJson<{ run_id: string }>('/api/chat/send', {
      method: 'POST',
      body: {
        session_id: params.sessionId,
        prompt: params.prompt,
        attachment_paths: params.attachmentPaths,
        model: params.model,
        cwd: params.cwd,
      },
    });
    return res.run_id;
  }
  throw new Error('Chat is unavailable in Demo mode.');
}

export async function apiCancelSessionChat(
  runId: string,
  dataMode: DataMode
): Promise<void> {
  if (dataMode === 'tauri') {
    await invoke('cancel_session_chat', { runId });
  } else if (dataMode === 'bridge') {
    await bridgeJson('/api/chat/cancel', {
      method: 'POST',
      body: { run_id: runId },
    });
  }
}

/**
 * Subscribe to chat streaming events via Tauri IPC (desktop) or Bridge polling (mobile/web).
 */
export function subscribeChatStream(
  dataMode: DataMode,
  getActiveRunId: () => string | null,
  onEvent: (ev: ChatStreamEvent) => void
): () => void {
  if (dataMode === 'tauri') {
    let unlistenFn: (() => void) | undefined;
    listen<ChatStreamEvent>('hermes-chat-event', (event) => {
      onEvent(event.payload);
    })
      .then((unlisten) => {
        unlistenFn = unlisten;
      })
      .catch(console.error);
    return () => {
      unlistenFn?.();
    };
  }

  if (dataMode === 'bridge') {
    let disposed = false;
    let lastRun = '';
    let cursor = 0;

    const timer = window.setInterval(async () => {
      if (disposed) return;
      const runId = getActiveRunId();
      if (!runId) {
        lastRun = '';
        cursor = 0;
        return;
      }
      if (runId !== lastRun) {
        lastRun = runId;
        cursor = 0;
      }
      try {
        const res = await bridgeJson<{
          events: ChatStreamEvent[];
          next_index: number;
          done: boolean;
        }>(`/api/chat/events?run_id=${encodeURIComponent(runId)}&since=${cursor}`);
        cursor = res.next_index;
        for (const ev of res.events) {
          onEvent(ev);
        }
      } catch {
        // Retry next tick
      }
    }, 280);

    return () => {
      disposed = true;
      window.clearInterval(timer);
    };
  }

  return () => {};
}

export async function apiCreateKanbanTask(
  title: string,
  body: string,
  priority: number,
  dataMode: DataMode
): Promise<string> {
  if (dataMode === 'tauri') {
    return invoke<string>('create_kanban_task', { title, body, priority });
  }
  if (dataMode === 'bridge') {
    const res = await bridgeJson<{ id: string }>('/api/kanban/create', {
      method: 'POST',
      body: { title, body, priority },
    });
    return res.id;
  }
  throw new Error('Cannot create Kanban task in Demo mode.');
}

export async function apiUpdateKanbanStatus(
  id: string,
  status: 'todo' | 'in_progress' | 'done' | 'blocked',
  dataMode: DataMode
): Promise<void> {
  if (dataMode === 'tauri') {
    await invoke('update_kanban_status', { id, status });
  } else if (dataMode === 'bridge') {
    await bridgeJson('/api/kanban/status', {
      method: 'POST',
      body: { id, status },
    });
  } else {
    throw new Error('Unavailable in Demo mode.');
  }
}

export async function apiDeleteKanbanTask(id: string, dataMode: DataMode): Promise<void> {
  if (dataMode === 'tauri') {
    await invoke('delete_kanban_task', { id });
  } else if (dataMode === 'bridge') {
    await bridgeJson('/api/kanban/delete', { method: 'POST', body: { id } });
  } else {
    throw new Error('Unavailable in Demo mode.');
  }
}

export async function apiTriggerCronJob(id: string, dataMode: DataMode): Promise<string> {
  if (dataMode === 'tauri') {
    return invoke<string>('trigger_cron_job', { id });
  }
  if (dataMode === 'bridge') {
    const res = await bridgeJson<{ message: string }>('/api/cron/run', {
      method: 'POST',
      body: { id },
    });
    return res.message;
  }
  throw new Error('Unavailable in Demo mode.');
}

export async function apiToggleCronJob(
  id: string,
  enabled: boolean,
  dataMode: DataMode
): Promise<void> {
  if (dataMode === 'tauri') {
    await invoke('toggle_cron_job', { id, enabled });
  } else if (dataMode === 'bridge') {
    await bridgeJson('/api/cron/toggle', {
      method: 'POST',
      body: { id, enabled },
    });
  } else {
    throw new Error('Unavailable in Demo mode.');
  }
}

export async function apiReadProcessLog(sessionId: string, dataMode: DataMode): Promise<string> {
  if (dataMode === 'tauri') {
    return invoke<string>('read_process_log', { sessionId });
  }
  if (dataMode === 'bridge') {
    const res = await bridgeJson<{ content: string }>(
      `/api/process/log?session_id=${encodeURIComponent(sessionId)}`
    );
    return res.content;
  }
  return '';
}

export async function apiKillProcess(pid: number, dataMode: DataMode): Promise<void> {
  if (dataMode === 'tauri') {
    await invoke('kill_process', { pid });
  } else if (dataMode === 'bridge') {
    await bridgeJson('/api/process/kill', { method: 'POST', body: { pid } });
  } else {
    throw new Error('Unavailable in Demo mode.');
  }
}
