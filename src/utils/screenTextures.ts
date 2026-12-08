import { AgentNode, RevenueMetrics } from '../types/hermes';

const CODE_SNIPPETS = [
  'export async function dispatchAgentTurn(sessionId: string) {',
  '  const lease = await stateDb.acquireTurnLease(sessionId);',
  '  if (!lease.ok) return retryWithBackoff(sessionId, 250);',
  '  const stream = await llm.chatCompletion({ model: "deepseek-v4.1" });',
  '  for await (const delta of stream.tokens()) {',
  '    telemetry.emit("agent.token", { sessionId, delta });',
  '    if (delta.toolCall) {',
  '      const out = await toolExecutor.run(delta.toolCall);',
  '      await stateDb.appendToolMessage(sessionId, out);',
  '    }',
  '  }',
  '  return { status: "completed", tokens: stream.usage };',
  '}',
  'const mesh = new THREE.Mesh(geometry, shaderMaterial);',
  'mesh.rotation.y += delta * 1.45;',
  'cargo build --manifest-path src-tauri/Cargo.toml --release',
  '✓ built dist/assets/hermes-labs.js in 412ms (0 errors)',
];

const TERMINAL_LINES = [
  '$ hermes gateway status -> RUNNING (pid=36768)',
  '[agent] API call #19 latency=1.42s cache=94.2%',
  '[tool]  terminal -> vite build (exit 0)',
  '[tool]  read_file -> src/components/three/LabScene.tsx',
  '[sync]  delegation handoff -> subagent_2e1fea5c',
  '[ok]    pushed telemetry frame to 3D Observatory',
];

export function drawAgentPrimaryScreen(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  agent: AgentNode,
  tick: number
) {
  const isCoding =
    agent.status === 'tool_use' ||
    agent.status === 'working' ||
    Boolean(agent.current_tool);
  const isThinking = agent.status === 'thinking';

  // Background
  ctx.fillStyle = '#070d1a';
  ctx.fillRect(0, 0, w, h);

  // Top IDE / Window Titlebar
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(0, 0, w, 28);

  // Traffic dots
  ['#ef4444', '#f59e0b', '#10b981'].forEach((c, idx) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.arc(14 + idx * 14, 14, 4.5, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 11px "Geist Mono Variable", monospace';
  const headerLabel = agent.current_tool
    ? `${agent.current_tool} — ${agent.name}`
    : `${agent.model.split('/').pop()} — ${agent.name}`;
  ctx.fillText(headerLabel.slice(0, 34), 62, 18);

  if (isCoding) {
    // Left file tree sidebar
    ctx.fillStyle = '#0b1222';
    ctx.fillRect(0, 28, 72, h - 28);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(72, 28, 1, h - 28);

    const files = ['App.tsx', 'LabScene', 'hermes.rs', 'Desk.tsx', 'store.ts'];
    files.forEach((f, idx) => {
      const y = 48 + idx * 20;
      if (idx === tick % files.length) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
        ctx.fillRect(2, y - 12, 68, 17);
        ctx.fillStyle = '#38bdf8';
      } else {
        ctx.fillStyle = '#64748b';
      }
      ctx.font = '10px "Geist Mono Variable", monospace';
      ctx.fillText(f, 8, y);
    });

    // Scrolling Syntax-Highlighted Code
    const codeAreaH = h - 92;
    const lineH = 15;
    const visibleLines = Math.floor(codeAreaH / lineH);
    const offset = tick % CODE_SNIPPETS.length;

    for (let i = 0; i < visibleLines; i++) {
      const lineIdx = (offset + i) % CODE_SNIPPETS.length;
      const line = CODE_SNIPPETS[lineIdx];
      const y = 46 + i * lineH;

      // Line number
      ctx.fillStyle = '#475569';
      ctx.font = '10px "Geist Mono Variable", monospace';
      ctx.fillText(String(lineIdx + 10).padStart(2, '0'), 80, y);

      // Syntax coloring heuristic
      if (line.trim().startsWith('export') || line.trim().startsWith('const') || line.trim().startsWith('if') || line.trim().startsWith('return') || line.trim().startsWith('for')) {
        ctx.fillStyle = '#7dd3fc';
      } else if (line.includes('✓') || line.includes('cargo')) {
        ctx.fillStyle = '#34d399';
      } else if (line.includes('"')) {
        ctx.fillStyle = '#fbbf24';
      } else {
        ctx.fillStyle = '#e2e8f0';
      }
      ctx.fillText(line.slice(0, 38), 102, y);
    }

    // Blinking cursor on active code line
    if (tick % 2 === 0) {
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(102 + ((tick * 17) % 140), 46 + 2 * lineH - 10, 6, 12);
    }

    // Bottom Terminal Pane
    const termY = h - 62;
    ctx.fillStyle = '#050811';
    ctx.fillRect(73, termY, w - 73, 62);
    ctx.fillStyle = '#334155';
    ctx.fillRect(73, termY, w - 73, 1);

    for (let j = 0; j < 3; j++) {
      const tline = TERMINAL_LINES[(tick + j) % TERMINAL_LINES.length];
      ctx.fillStyle = tline.startsWith('[ok]') ? '#34d399' : tline.startsWith('[tool]') ? '#fbbf24' : '#94a3b8';
      ctx.font = '10px "Geist Mono Variable", monospace';
      ctx.fillText(tline.slice(0, 40), 82, termY + 17 + j * 16);
    }
  } else if (isThinking) {
    // Neural Reasoning / Token Stream
    ctx.fillStyle = '#0a1628';
    ctx.fillRect(14, 42, w - 28, h - 56);
    ctx.strokeStyle = '#0284c7';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(14, 42, w - 28, h - 56);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 13px "Onest Variable", sans-serif';
    ctx.fillText('LLM REASONING STREAM', 26, 66);

    // Animated waveform
    ctx.beginPath();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2.2;
    for (let x = 26; x < w - 26; x += 4) {
      const amp = 16 * Math.sin((x + tick * 18) * 0.08) * Math.cos((x - tick * 9) * 0.03);
      const y = 112 + amp;
      if (x === 26) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Thought preview wrapped
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '11px "Onest Variable", sans-serif';
    const text = agent.current_thought || 'Đang phân tích ngữ cảnh...';
    ctx.fillText(text.slice(0, 42), 26, 158);
    if (text.length > 42) {
      ctx.fillText(text.slice(42, 84), 26, 176);
    }

    // Progress shimmer bar
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(26, h - 42, w - 52, 8);
    const barW = 70;
    const barX = 26 + ((tick * 24) % Math.max(40, w - 52 - barW));
    ctx.fillStyle = '#38bdf8';
    ctx.fillRect(barX, h - 42, barW, 8);
  } else {
    // Standby / Completed Summary
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(18, 46, w - 36, h - 64);

    ctx.fillStyle = agent.status === 'completed' ? '#818cf8' : '#64748b';
    ctx.font = '700 14px "Onest Variable", sans-serif';
    ctx.fillText(
      agent.status === 'completed' ? 'TASK COMPLETED' : 'STANDBY READY',
      32,
      78
    );

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '12px "Onest Variable", sans-serif';
    ctx.fillText(agent.title.slice(0, 38), 32, 108);

    ctx.fillStyle = '#94a3b8';
    ctx.font = '11px "Geist Mono Variable", monospace';
    ctx.fillText(`MSGS: ${agent.message_count}  |  TOOLS: ${agent.tool_call_count}`, 32, 144);
    ctx.fillText(
      `TOKENS: ${((agent.input_tokens + agent.output_tokens) / 1000).toFixed(1)}k`,
      32,
      166
    );
  }
}

export function drawAgentSecondaryScreen(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  agent: AgentNode,
  tick: number
) {
  ctx.fillStyle = '#060b16';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#111c33';
  ctx.fillRect(0, 0, w, 26);
  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 10px "Geist Mono Variable", monospace';
  ctx.fillText('LIVE METRICS', 10, 17);

  // CPU / Token Activity Bars
  const bars = 9;
  const isActive =
    agent.status === 'thinking' ||
    agent.status === 'tool_use' ||
    agent.status === 'working';

  for (let i = 0; i < bars; i++) {
    const val = isActive
      ? 0.28 + 0.65 * Math.abs(Math.sin(tick * 0.6 + i * 0.9))
      : 0.12 + 0.08 * Math.abs(Math.sin(i));
    const bh = val * 74;
    ctx.fillStyle =
      agent.status === 'tool_use'
        ? '#f59e0b'
        : agent.status === 'thinking'
          ? '#38bdf8'
          : '#818cf8';
    ctx.fillRect(14 + i * 18, 114 - bh, 11, bh);
  }

  // Recent tool badges
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 10px "Geist Mono Variable", monospace';
  ctx.fillText('RECENT FLOW', 12, 138);

  const steps = agent.recent_steps.slice(-4);
  if (steps.length === 0) {
    ctx.fillStyle = '#64748b';
    ctx.fillText('No steps yet', 12, 160);
  } else {
    steps.forEach((s, idx) => {
      const y = 158 + idx * 20;
      ctx.fillStyle = s.role === 'tool' ? '#fbbf24' : s.role === 'assistant' ? '#38bdf8' : '#a5b4fc';
      ctx.fillText(`• ${(s.tool_name || s.role).slice(0, 18)}`, 12, y);
    });
  }
}

export function drawRevenueBoard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  revenue: RevenueMetrics,
  agents: AgentNode[],
  tick: number,
  theme: 'dark' | 'light'
) {
  // Deep OLED board background (kept dark-contrast even in day mode like a real LED wallboard)
  ctx.fillStyle = theme === 'dark' ? '#050a18' : '#0b1326';
  ctx.fillRect(0, 0, w, h);

  // Subtle Grid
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

  // Header Bar
  ctx.fillStyle = '#0f1b33';
  ctx.fillRect(0, 0, w, 58);
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, 56, w, 2);

  ctx.fillStyle = '#f8fafc';
  ctx.font = '700 22px "Onest Variable", sans-serif';
  ctx.fillText('HERMES LABS // DOANH SỐ & VẬN HÀNH REALTIME', 24, 36);

  // Live indicator
  const pulse = tick % 2 === 0;
  ctx.fillStyle = pulse ? '#10b981' : '#34d399';
  ctx.beginPath();
  ctx.arc(w - 110, 29, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#34d399';
  ctx.font = '700 14px "Geist Mono Variable", monospace';
  ctx.fillText('LIVE SYNC', w - 96, 34);

  // Big Revenue KPI Card (Left)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(24, 78, 390, 145);
  ctx.strokeStyle = 'rgba(16, 185, 129, 0.45)';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 78, 390, 145);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 13px "Onest Variable", sans-serif';
  ctx.fillText('DOANH THU HÔM NAY (MÔ PHỎNG REALTIME)', 42, 106);

  ctx.fillStyle = '#34d399';
  ctx.font = '800 38px "Geist Mono Variable", monospace';
  ctx.fillText(`${revenue.todayRevenueVnd.toLocaleString('vi-VN')} ₫`, 42, 156);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 14px "Onest Variable", sans-serif';
  ctx.fillText(
    `Đơn hoàn tất: ${revenue.ordersCompleted}   ·   Tỷ lệ chốt: ${revenue.conversionRate.toFixed(1)}%   ·   +24.8%`,
    42,
    198
  );

  // Hourly Growth Chart (Right Top)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(434, 78, w - 458, 145);
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
  ctx.strokeRect(434, 78, w - 458, 145);

  ctx.fillStyle = '#7dd3fc';
  ctx.font = '600 13px "Onest Variable", sans-serif';
  ctx.fillText('TĂNG TRƯỞNG THEO GIỜ & LƯU LƯỢNG AGENT', 452, 104);

  const series = revenue.hourlySeries;
  const maxVal = Math.max(...series, 1);
  const chartX = 454;
  const chartY = 205;
  const barGap = 10;
  const barW = Math.floor((w - 498 - barGap * (series.length - 1)) / series.length);

  series.forEach((v, idx) => {
    const bh = Math.max(10, (v / maxVal) * 82);
    const bx = chartX + idx * (barW + barGap);
    ctx.fillStyle = idx === series.length - 1 ? '#34d399' : '#38bdf8';
    ctx.fillRect(bx, chartY - bh, barW, bh);
  });

  // Recent Live Transactions (Bottom Left)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(24, 242, 500, h - 264);
  ctx.strokeStyle = 'rgba(129, 140, 248, 0.35)';
  ctx.strokeRect(24, 242, 500, h - 264);

  ctx.fillStyle = '#a5b4fc';
  ctx.font = '700 13px "Onest Variable", sans-serif';
  ctx.fillText('GIAO DỊCH / TASK VỪA GHI NHẬN', 42, 268);

  revenue.recentSales.slice(0, 4).forEach((sale, idx) => {
    const sy = 298 + idx * 38;
    ctx.fillStyle = idx === 0 ? 'rgba(16, 185, 129, 0.14)' : 'rgba(30, 41, 59, 0.5)';
    ctx.fillRect(38, sy - 18, 472, 30);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 13px "Onest Variable", sans-serif';
    ctx.fillText(`${sale.id} · ${sale.item}`.slice(0, 32), 48, sy);

    ctx.fillStyle = '#34d399';
    ctx.font = '700 13px "Geist Mono Variable", monospace';
    ctx.fillText(`+${sale.amountVnd.toLocaleString('vi-VN')}₫`, 372, sy);
  });

  // Active Agents Leaderboard (Bottom Right)
  ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
  ctx.fillRect(542, 242, w - 566, h - 264);
  ctx.strokeStyle = 'rgba(245, 158, 11, 0.35)';
  ctx.strokeRect(542, 242, w - 566, h - 264);

  ctx.fillStyle = '#fbbf24';
  ctx.font = '700 13px "Onest Variable", sans-serif';
  ctx.fillText('HIỆU SUẤT NHÂN VIÊN AGENT', 560, 268);

  agents.slice(0, 4).forEach((ag, idx) => {
    const ay = 298 + idx * 38;
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '600 13px "Onest Variable", sans-serif';
    ctx.fillText(`${idx + 1}. ${ag.name}`.slice(0, 22), 560, ay);

    ctx.fillStyle = ag.has_active_lease ? '#38bdf8' : '#94a3b8';
    ctx.font = '600 12px "Geist Mono Variable", monospace';
    ctx.fillText(`${ag.tool_call_count} tools`, w - 120, ay);
  });
}

export function drawKanbanBoard(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  agents: AgentNode[]
) {
  ctx.fillStyle = '#091124';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#111c36';
  ctx.fillRect(0, 0, w, 44);
  ctx.fillStyle = '#7dd3fc';
  ctx.font = '700 17px "Onest Variable", sans-serif';
  ctx.fillText('HERMES KANBAN & PIPELINE', 20, 28);

  const cols = [
    {
      title: 'HÀNG ĐỢI',
      color: '#94a3b8',
      items: agents.filter((a) => a.status === 'idle'),
    },
    {
      title: 'ĐANG XỬ LÝ',
      color: '#f59e0b',
      items: agents.filter(
        (a) => a.status === 'thinking' || a.status === 'tool_use' || a.status === 'working'
      ),
    },
    {
      title: 'HOÀN TẤT',
      color: '#10b981',
      items: agents.filter((a) => a.status === 'completed'),
    },
  ];

  const colW = (w - 64) / 3;
  cols.forEach((col, ci) => {
    const cx = 20 + ci * (colW + 12);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.fillRect(cx, 58, colW, h - 76);

    ctx.fillStyle = col.color;
    ctx.font = '700 13px "Onest Variable", sans-serif';
    ctx.fillText(`${col.title} (${col.items.length})`, cx + 12, 82);

    col.items.slice(0, 4).forEach((item, ii) => {
      const cy = 98 + ii * 48;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(cx + 10, cy, colW - 20, 38);
      ctx.fillStyle = col.color;
      ctx.fillRect(cx + 10, cy, 4, 38);

      ctx.fillStyle = '#f8fafc';
      ctx.font = '600 11px "Onest Variable", sans-serif';
      ctx.fillText(item.name.slice(0, 20), cx + 20, cy + 16);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '10px "Onest Variable", sans-serif';
      ctx.fillText(item.title.slice(0, 22), cx + 20, cy + 31);
    });
  });
}
