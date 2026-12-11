import { AgentNode, CronJobInfo, HostMetrics, KanbanTask, SystemStats } from '../types/hermes';
import { getTranslations, Language } from './i18n';

function fmtTokens(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function wrapText(text: string, maxCols: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    if ((cur + ' ' + w).trim().length > maxCols) {
      if (cur) lines.push(cur);
      cur = w.slice(0, maxCols);
    } else {
      cur = (cur + ' ' + w).trim();
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

export function drawAgentPrimaryScreen(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  agent: AgentNode,
  tick: number,
  lang: Language = 'en'
) {
  const tr = getTranslations(lang);
  const isCoding =
    agent.status === 'tool_use' ||
    agent.status === 'working' ||
    Boolean(agent.current_tool);
  const isThinking = agent.status === 'thinking';

  ctx.fillStyle = '#070d1a';
  ctx.fillRect(0, 0, w, h);

  // Window Titlebar
  ctx.fillStyle = agent.has_error ? '#450a0a' : '#0f172a';
  ctx.fillRect(0, 0, w, 28);

  ['#ef4444', '#f59e0b', '#10b981'].forEach((c, idx) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(14 + idx * 14, 14, 4.5, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = agent.has_error ? '#fca5a5' : '#cbd5e1';
  ctx.font = '600 11px "Geist Mono Variable", monospace';
  const headerLabel = agent.has_error
    ? `ALERT · ${agent.name}`
    : agent.current_tool
      ? `${agent.current_tool} · ${agent.name}`
      : `${agent.model.split('/').pop()} · ${agent.name}`;
  ctx.fillText(headerLabel.slice(0, 35), 62, 18);

  // Build REAL telemetry lines from agent's steps, active processes, and error
  const realLines: { tag: string; color: string; text: string }[] = [];

  if (agent.last_error) {
    realLines.push({ tag: 'ERR', color: '#f87171', text: agent.last_error });
  }
  for (const proc of agent.active_processes) {
    realLines.push({
      tag: `PID ${proc.pid}`,
      color: '#34d399',
      text: `$ ${proc.command}`,
    });
  }
  for (const step of agent.recent_steps.slice(-7)) {
    const tag = step.tool_name
      ? step.tool_name.slice(0, 10)
      : step.role.toUpperCase().slice(0, 9);
    const color =
      step.role === 'tool'
        ? '#fbbf24'
        : step.role === 'assistant'
          ? '#38bdf8'
          : '#a5b4fc';
    realLines.push({ tag, color, text: step.preview });
  }

  if (isCoding) {
    // Left workspace sidebar (real cwd + active tools)
    ctx.fillStyle = '#0b1222';
    ctx.fillRect(0, 28, 86, h - 28);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(86, 28, 1, h - 28);

    const cwdLeaf = agent.cwd
      ? agent.cwd.split(/[\\/]/).filter(Boolean).pop() || 'workspace'
      : agent.channel;

    ctx.fillStyle = '#7dd3fc';
    ctx.font = '700 10px "Geist Mono Variable", monospace';
    ctx.fillText(cwdLeaf.slice(0, 11), 8, 46);

    const toolList = Array.from(
      new Set(
        agent.recent_steps
          .map((s) => s.tool_name)
          .filter((x): x is string => Boolean(x))
      )
    );
    const sideItems =
      toolList.length > 0 ? toolList.slice(-5) : [agent.current_tool || 'agent'];

    sideItems.forEach((item, idx) => {
      const y = 68 + idx * 20;
      if (idx === tick % sideItems.length) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
        ctx.fillRect(4, y - 12, 78, 17);
        ctx.fillStyle = '#38bdf8';
      } else {
        ctx.fillStyle = '#64748b';
      }
      ctx.font = '10px "Geist Mono Variable", monospace';
      ctx.fillText(item.slice(0, 11), 8, y);
    });

    // Real execution feed
    const items =
      realLines.length > 0
        ? realLines
        : [{ tag: 'RUN', color: '#38bdf8', text: agent.current_thought || agent.title }];
    const scrollOffset = items.length > 4 ? tick % items.length : 0;

    let y = 46;
    for (let i = 0; i < Math.min(items.length, 6); i++) {
      const row = items[(scrollOffset + i) % items.length];
      if (y > h - 68) break;

      ctx.fillStyle = row.color;
      ctx.font = '700 10px "Geist Mono Variable", monospace';
      ctx.fillText(row.tag, 94, y);

      ctx.fillStyle = '#e2e8f0';
      ctx.font = '10px "Geist Mono Variable", monospace';
      ctx.fillText(row.text.slice(0, 32), 166, y);
      y += 17;
    }

    // Blinking cursor
    if (tick % 2 === 0) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(166 + ((tick * 13) % 120), Math.min(y, h - 72), 6, 11);
    }

    // Bottom live status / process bar
    const termY = h - 54;
    ctx.fillStyle = '#050811';
    ctx.fillRect(87, termY, w - 87, 54);
    ctx.fillStyle = '#334155';
    ctx.fillRect(87, termY, w - 87, 1);

    ctx.fillStyle = agent.has_error ? '#f87171' : '#34d399';
    ctx.font = '600 10px "Geist Mono Variable", monospace';
    const bottomText = agent.active_processes[0]
      ? `$ ${agent.active_processes[0].command}`
      : agent.current_thought || agent.title;
    ctx.fillText(bottomText.slice(0, 42), 96, termY + 20);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(
      `msgs:${agent.message_count}  tools:${agent.tool_call_count}  tok:${fmtTokens(agent.input_tokens + agent.output_tokens)}`,
      96,
      termY + 39
    );
  } else if (isThinking) {
    ctx.fillStyle = '#0a1628';
    ctx.fillRect(14, 40, w - 28, h - 52);
    ctx.strokeStyle = agent.has_error ? '#ef4444' : '#0284c7';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(14, 40, w - 28, h - 52);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 12px "Onest Variable", sans-serif';
    ctx.fillText(`${tr.screenReasoning} · ${agent.model.split('/').pop()}`, 26, 62);

    // Animated waveform
    ctx.beginPath();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    for (let x = 26; x < w - 26; x += 4) {
      const amp = 14 * Math.sin((x + tick * 18) * 0.08) * Math.cos((x - tick * 9) * 0.03);
      const wy = 98 + amp;
      if (x === 26) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '11px "Onest Variable", sans-serif';
    const wrapped = wrapText(agent.current_thought || agent.title, 42);
    wrapped.slice(0, 3).forEach((ln, idx) => {
      ctx.fillText(ln, 26, 138 + idx * 17);
    });

    ctx.fillStyle = '#1e293b';
    ctx.fillRect(26, h - 36, w - 52, 7);
    const barW = 70;
    const barX = 26 + ((tick * 24) % Math.max(40, w - 52 - barW));
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(barX, h - 36, barW, 7);
  } else {
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(18, 44, w - 36, h - 60);

    ctx.fillStyle = agent.has_error
      ? '#f87171'
      : agent.status === 'completed'
        ? '#818cf8'
        : '#94a3b8';
    ctx.font = '700 13px "Onest Variable", sans-serif';
    ctx.fillText(
      agent.has_error
        ? tr.screenError
        : agent.status === 'completed'
          ? tr.screenCompleted
          : tr.screenStandby,
      30,
      72
    );

    ctx.fillStyle = '#e2e8f0';
    ctx.font = '12px "Onest Variable", sans-serif';
    wrapText(agent.title, 38)
      .slice(0, 2)
      .forEach((ln, idx) => ctx.fillText(ln, 30, 98 + idx * 17));

    if (agent.last_error) {
      ctx.fillStyle = '#fca5a5';
      ctx.font = '10px "Geist Mono Variable", monospace';
      ctx.fillText(agent.last_error.slice(0, 42), 30, 142);
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px "Geist Mono Variable", monospace';
    ctx.fillText(
      `MSGS: ${agent.message_count}  |  TOOLS: ${agent.tool_call_count}`,
      30,
      172
    );
    ctx.fillText(
      `TOKENS: ${fmtTokens(agent.input_tokens + agent.output_tokens)}`,
      30,
      192
    );
  }
}

export function drawAgentSecondaryScreen(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  agent: AgentNode,
  tick: number,
  lang: Language = 'en'
) {
  const tr = getTranslations(lang);
  ctx.fillStyle = '#060b16';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = agent.has_error ? '#450a0a' : '#111c33';
  ctx.fillRect(0, 0, w, 26);
  ctx.fillStyle = agent.has_error ? '#fca5a5' : '#94a3b8';
  ctx.font = '600 10px "Geist Mono Variable", monospace';
  ctx.fillText(agent.has_error ? tr.screenAlertMetrics : tr.screenLiveMetrics, 10, 17);

  const bars = 9;
  const isActive =
    agent.status === 'thinking' ||
    agent.status === 'tool_use' ||
    agent.status === 'working';

  for (let i = 0; i < bars; i++) {
    const val = isActive
      ? 0.28 + 0.65 * Math.abs(Math.sin(tick * 0.6 + i * 0.9))
      : 0.12 + 0.08 * Math.abs(Math.sin(i));
    const bh = val * 70;
    ctx.fillStyle = agent.has_error
      ? '#ef4444'
      : agent.status === 'tool_use'
        ? '#f59e0b'
        : agent.status === 'thinking'
          ? '#38bdf8'
          : '#818cf8';
    ctx.fillRect(14 + i * 18, 110 - bh, 11, bh);
  }

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 10px "Geist Mono Variable", monospace';
  ctx.fillText(tr.screenRecentFlow, 12, 134);

  const steps = agent.recent_steps.slice(-4);
  if (steps.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.fillText('No steps yet', 12, 156);
  } else {
    steps.forEach((s, idx) => {
      const y = 154 + idx * 20;
      ctx.fillStyle =
        s.role === 'tool' ? '#fbbf24' : s.role === 'assistant' ? '#38bdf8' : '#a5b4fc';
      ctx.fillText(`• ${(s.tool_name || s.role).slice(0, 18)}`, 12, y);
    });
  }
}

export function drawTelemetryBoard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  stats: SystemStats,
  agents: AgentNode[],
  tick: number,
  theme: 'dark' | 'light',
  lang: Language = 'en',
  hostMetrics?: HostMetrics
) {
  const tr = getTranslations(lang);
  ctx.fillStyle = theme === 'dark' ? '#050a18' : '#0b1326';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(56, 189, 248, 0.08)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx < w; gx += 40) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = 0; gy < h; gy += 40) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  ctx.fillStyle = '#0f1b33';
  ctx.fillRect(0, 0, w, 58);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 56, w, 2);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 21px "Onest Variable", sans-serif';
  ctx.fillText(tr.boardTelemetryTitle, 24, 36);

  const pulse = tick % 2 === 0;
  ctx.fillStyle = pulse ? '#38bdf8' : '#0ea5e9';
  ctx.beginPath();
  ctx.arc(w - 114, 29, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#7dd3fc';
  ctx.font = '700 13px "Geist Mono Variable", monospace';
  ctx.fillText('REALTIME', w - 100, 34);

  const totalTokens =
    stats.total_input_tokens + stats.total_output_tokens + stats.in_flight_tokens;
  const cacheRate =
    stats.total_input_tokens > 0
      ? Math.min(100, (stats.total_cache_read_tokens / stats.total_input_tokens) * 100)
      : 0;

  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(24, 78, 410, 145);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 78, 410, 145);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 13px "Onest Variable", sans-serif';
  ctx.fillText(tr.boardSystemTokens, 42, 106);

  ctx.fillStyle = '#38bdf8';
  ctx.font = '800 36px "Geist Mono Variable", monospace';
  ctx.fillText(`${totalTokens.toLocaleString('en-US')}`, 42, 152);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 13px "Geist Mono Variable", monospace';
  ctx.fillText(
    `24h: ${fmtTokens(stats.today_tokens)}  ·  Cache: ${cacheRate.toFixed(1)}%  ·  Tools: ${stats.total_tool_calls.toLocaleString('en-US')}`,
    42,
    182
  );
  if (hostMetrics && hostMetrics.mem_total_mb > 0) {
    const gbUsed = (hostMetrics.mem_used_mb / 1024).toFixed(1);
    const gbTot = (hostMetrics.mem_total_mb / 1024).toFixed(0);
    ctx.fillStyle = hostMetrics.cpu_percent > 85 ? '#f87171' : '#34d399';
    ctx.font = '700 12px "Geist Mono Variable", monospace';
    ctx.fillText(
      `HOST CPU ${hostMetrics.cpu_percent.toFixed(1)}%  ·  RAM ${hostMetrics.mem_percent.toFixed(0)}% (${gbUsed}/${gbTot} GB)`,
      42,
      207
    );
  }

  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(452, 78, w - 476, 145);
  ctx.strokeStyle = 'rgba(129, 140, 248, 0.4)';
  ctx.strokeRect(452, 78, w - 476, 145);

  ctx.fillStyle = '#a5b4fc';
  ctx.font = '600 13px "Onest Variable", sans-serif';
  ctx.fillText(tr.boardAgentTokens, 470, 104);

  const topAgents = agents.slice(0, 8);
  const maxAgTok = Math.max(...topAgents.map((a) => a.input_tokens + a.output_tokens), 1);
  const chartX = 470;
  const chartY = 200;
  const barGap = 12;
  const count = Math.max(topAgents.length, 1);
  const barW = Math.floor((w - 510 - barGap * (count - 1)) / count);

  topAgents.forEach((ag, idx) => {
    const tok = ag.input_tokens + ag.output_tokens;
    const bh = Math.max(10, (tok / maxAgTok) * 76);
    const bx = chartX + idx * (barW + barGap);
    ctx.fillStyle = ag.has_error
      ? '#ef4444'
      : ag.has_active_lease
        ? '#10b981'
        : '#38bdf8';
    ctx.fillRect(bx, chartY - bh, barW, bh);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '10px "Geist Mono Variable", monospace';
    ctx.fillText(fmtTokens(tok), bx, chartY - bh - 4);
  });

  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(24, 242, 470, h - 264);
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.35)';
  ctx.strokeRect(24, 242, 470, h - 264);

  ctx.fillStyle = '#34d399';
  ctx.font = '700 13px "Onest Variable", sans-serif';
  ctx.fillText(
    `${tr.boardModelUsage} (${stats.total_sessions} SESSIONS · ${stats.total_messages.toLocaleString('en-US')} MSGS)`,
    42,
    268
  );

  stats.model_breakdown.slice(0, 4).forEach((m, idx) => {
    const sy = 298 + idx * 38;
    ctx.fillStyle = idx === 0 ? 'rgba(56, 189, 248, 0.14)' : 'rgba(30, 41, 59, 0.5)';
    ctx.fillRect(38, sy - 18, 442, 30);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 13px "Geist Mono Variable", monospace';
    ctx.fillText(m.model.slice(0, 26), 48, sy);

    ctx.fillStyle = '#7dd3fc';
    ctx.fillText(`${fmtTokens(m.total_tokens)} tok · ${m.tool_calls} tools`, 305, sy);
  });

  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(512, 242, w - 536, h - 264);
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
  ctx.strokeRect(512, 242, w - 536, h - 264);

  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 13px "Onest Variable", sans-serif';
  ctx.fillText(tr.boardTopAgents, 530, 268);

  const sortedByTok = [...agents].sort(
    (a, b) => b.input_tokens + b.output_tokens - (a.input_tokens + a.output_tokens)
  );
  sortedByTok.slice(0, 4).forEach((ag, idx) => {
    const ay = 298 + idx * 38;
    ctx.fillStyle = ag.has_error ? '#f87171' : ag.has_active_lease ? '#34d399' : '#e2e8f0';
    ctx.font = '600 13px "Onest Variable", sans-serif';
    ctx.fillText(`${idx + 1}. ${ag.name}`.slice(0, 22), 530, ay);

    ctx.fillStyle = '#fbbf24';
    ctx.font = '600 12px "Geist Mono Variable", monospace';
    ctx.fillText(
      `${fmtTokens(ag.input_tokens + ag.output_tokens)} · ${ag.tool_call_count}t`,
      w - 175,
      ay
    );
  });
}

export function drawKanbanBoard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tasks: KanbanTask[],
  lang: Language = 'en'
) {
  const tr = getTranslations(lang);
  ctx.fillStyle = '#091124';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#111c36';
  ctx.fillRect(0, 0, w, 44);
  ctx.fillStyle = '#7dd3fc';
  ctx.font = '700 16px "Onest Variable", sans-serif';
  ctx.fillText(tr.boardKanbanTitle(tasks.length), 20, 28);

  const cols = [
    {
      title: tr.kanbanColTodo,
      color: '#94a3b8',
      items: tasks.filter((t) => t.status === 'todo' || t.status === 'triage'),
    },
    {
      title: tr.kanbanColRunning,
      color: '#f59e0b',
      items: tasks.filter(
        (t) =>
          t.status === 'in_progress' ||
          t.status === 'running' ||
          t.status === 'blocked'
      ),
    },
    {
      title: tr.kanbanColDone,
      color: '#10b981',
      items: tasks.filter((t) => t.status === 'done' || t.status === 'completed'),
    },
  ];

  const colW = (w - 64) / 3;
  cols.forEach((col, ci) => {
    const cx = 20 + ci * (colW + 12);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(cx, 58, colW, h - 76);

    ctx.fillStyle = col.color;
    ctx.font = '700 12px "Onest Variable", sans-serif';
    ctx.fillText(`${col.title} (${col.items.length})`, cx + 10, 80);

    col.items.slice(0, 4).forEach((item, ii) => {
      const cy = 96 + ii * 48;
      const isBlocked = item.status === 'blocked' || Boolean(item.last_failure_error);
      const barCol = isBlocked ? '#ef4444' : col.color;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(cx + 8, cy, colW - 16, 38);
      ctx.fillStyle = barCol;
      ctx.fillRect(cx + 8, cy, 4, 38);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 10.5px "Onest Variable", sans-serif';
      ctx.fillText(item.title.slice(0, 24), cx + 18, cy + 16);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px "Geist Mono Variable", monospace';
      ctx.fillText(`${item.id} · ${item.status}`, cx + 18, cy + 31);
    });
  });
}

export function drawCronStationBoard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  jobs: CronJobInfo[],
  tick: number,
  lang: Language = 'en'
) {
  const tr = getTranslations(lang);
  ctx.fillStyle = '#07121e';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#0c2236';
  ctx.fillRect(0, 0, w, 46);
  ctx.fillStyle = '#34d399';
  ctx.fillRect(0, 44, w, 2);

  ctx.fillStyle = '#ecfdf5';
  ctx.font = '700 16px "Onest Variable", sans-serif';
  ctx.fillText(tr.boardCronTitle(jobs.length), 18, 29);

  if (jobs.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.font = '13px "Onest Variable", sans-serif';
    ctx.fillText(tr.boardNoCron, 20, 92);
    return;
  }

  jobs.slice(0, 4).forEach((job, idx) => {
    const y = 62 + idx * 62;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(16, y, w - 32, 52);

    const statusCol = !job.enabled
      ? '#64748b'
      : job.last_error
        ? '#ef4444'
        : tick % 2 === 0
          ? '#10b981'
          : '#34d399';
    ctx.fillStyle = statusCol;
    ctx.fillRect(16, y, 5, 52);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 13px "Onest Variable", sans-serif';
    ctx.fillText(job.name.slice(0, 34), 30, y + 21);

    ctx.fillStyle = '#7dd3fc';
    ctx.font = '11px "Geist Mono Variable", monospace';
    const nextPart = job.next_run_at ? job.next_run_at.slice(11, 16) : '--:--';
    ctx.fillText(
      `[${job.schedule_display}]  Next: ${nextPart}  (${job.last_status || job.state})`,
      30,
      y + 40
    );
  });
}

/**
 * Wall-mounted TV token chart (t_b873ad95): live per-agent token bars
 * from the snapshot. Redrawn data-driven (no per-frame repaint) — the
 * caller bumps `tick` on a slow interval for the LIVE pulse only.
 */
export function drawTokenWallTV(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  stats: SystemStats,
  agents: AgentNode[],
  tick: number,
  lang: Language = 'en'
) {
  const tr = getTranslations(lang);
  ctx.fillStyle = '#04070f';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#0b1526';
  ctx.fillRect(0, 0, w, 46);
  ctx.fillStyle = '#a78bfa';
  ctx.fillRect(0, 44, w, 2);

  ctx.fillStyle = '#f5f3ff';
  ctx.font = '700 19px "Onest Variable", sans-serif';
  ctx.fillText(tr.boardTokenTvTitle, 18, 30);

  ctx.fillStyle = tick % 2 === 0 ? '#a78bfa' : '#7c3aed';
  ctx.beginPath();
  ctx.arc(w - 78, 23, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c4b5fd';
  ctx.font = '700 12px "Geist Mono Variable", monospace';
  ctx.fillText('LIVE', w - 66, 28);

  const total = stats.total_input_tokens + stats.total_output_tokens + stats.in_flight_tokens;
  ctx.fillStyle = '#a78bfa';
  ctx.font = '800 34px "Geist Mono Variable", monospace';
  ctx.fillText(total.toLocaleString('en-US'), 18, 92);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 12px "Geist Mono Variable", monospace';
  ctx.fillText(
    `IN ${fmtTokens(stats.total_input_tokens)} · OUT ${fmtTokens(stats.total_output_tokens)} · 24H ${fmtTokens(stats.today_tokens)}`,
    18,
    114
  );

  const top = [...agents]
    .sort((a, b) => b.input_tokens + b.output_tokens - (a.input_tokens + a.output_tokens))
    .slice(0, 7);
  const maxTok = Math.max(...top.map((a) => a.input_tokens + a.output_tokens), 1);
  const barX = 150;
  const barMax = w - barX - 92;
  top.forEach((ag, idx) => {
    const y = 140 + idx * 20;
    const tok = ag.input_tokens + ag.output_tokens;
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 11px "Geist Mono Variable", monospace';
    ctx.fillText(ag.name.slice(0, 15), 18, y);
    ctx.fillStyle = 'rgba(30, 41, 59, 0.9)';
    ctx.fillRect(barX, y - 10, barMax, 11);
    ctx.fillStyle = ag.has_error ? '#ef4444' : ag.has_active_lease ? '#34d399' : '#a78bfa';
    ctx.fillRect(barX, y - 10, Math.max(4, (tok / maxTok) * barMax), 11);
    ctx.fillStyle = '#94a3b8';
    ctx.fillText(fmtTokens(tok), barX + barMax + 6, y);
  });
}
