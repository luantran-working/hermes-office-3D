import { invoke } from '@tauri-apps/api/core';
import type { AgentNode, ChatMessageItem } from '../types/hermes';
import { apiGetSessionMessages } from './hermesApi';
import type { DataMode } from './snapshotSource';

function formatUnix(unixSecs: number): string {
  if (!unixSecs) return '—';
  return new Date(unixSecs * 1000).toISOString();
}

export async function exportAgentMarkdownReport(
  agent: AgentNode,
  dataMode: DataMode
): Promise<string> {
  let messages: ChatMessageItem[] = [];
  try {
    messages = await apiGetSessionMessages(agent.id, dataMode);
  } catch {
    messages = [];
  }

  const lines: string[] = [
    `# Hermes Office 3D — Session Report: ${agent.name}`,
    '',
    `- **Session ID**: \`${agent.id}\``,
    `- **Title**: ${agent.title || 'Untitled session'}`,
    `- **Model**: \`${agent.model}\``,
    `- **Role / Channel**: ${agent.role} (${agent.channel})`,
    `- **Status**: ${agent.status}${agent.has_error ? ' (HAS ERROR)' : ''}`,
    agent.project_name ? `- **Project**: ${agent.project_name}` : '',
    agent.cwd ? `- **Workspace**: \`${agent.cwd}\`` : '',
    `- **Tokens (In / Out)**: ${agent.input_tokens.toLocaleString('en-US')} / ${agent.output_tokens.toLocaleString('en-US')}`,
    `- **Messages / Tool Calls**: ${agent.message_count} / ${agent.tool_call_count}`,
    `- **Started At**: ${formatUnix(agent.started_at)}`,
    `- **Last Activity**: ${formatUnix(agent.last_activity_at)}`,
    `- **Exported At**: ${new Date().toISOString()}`,
    '',
  ].filter((l) => l !== '');

  if (agent.last_error) {
    lines.push('## Latest Error', '', '```', agent.last_error, '```', '');
  }

  if (agent.active_processes.length > 0) {
    lines.push('## Active Processes', '');
    for (const p of agent.active_processes) {
      lines.push(`- **PID ${p.pid}**: \`${p.command}\` (cwd: \`${p.cwd}\`)`);
    }
    lines.push('');
  }

  if (agent.recent_steps.length > 0) {
    lines.push('## Recent Execution Steps', '');
    for (const s of agent.recent_steps) {
      const toolTag = s.tool_name ? ` → \`${s.tool_name}\`` : '';
      lines.push(`- **[${s.role.toUpperCase()}${toolTag}]** (${formatUnix(s.timestamp)}): ${s.preview}`);
    }
    lines.push('');
  }

  if (messages.length > 0) {
    lines.push('## Full Session Transcript', '');
    for (const m of messages) {
      const tag = m.tool_name ? `${m.role.toUpperCase()} · ${m.tool_name}` : m.role.toUpperCase();
      lines.push(`### ${tag} — ${formatUnix(m.timestamp)}`, '', m.content || '*(empty)*', '');
    }
  }

  const mdContent = lines.join('\n');
  const safeId = agent.name.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 32) || 'session';
  const fileName = `hermes-office-report-${safeId}-${Date.now()}.md`;

  if (dataMode === 'tauri') {
    const savedPath = await invoke<string>('save_session_report', {
      fileName,
      content: mdContent,
    });
    return savedPath;
  }

  const blob = new Blob([mdContent], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
  return fileName;
}
