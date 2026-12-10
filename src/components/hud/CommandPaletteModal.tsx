import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Cpu,
  MessageCircle,
  Moon,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sliders,
  Terminal,
  User,
  Volume2,
  X,
} from 'lucide-react';
import { AgentNode, CameraPreset } from '../../types/hermes';
import { getTranslations, Language } from '../../utils/i18n';
import { useModalA11y } from '../../hooks/useModalA11y';
import { formatCompactTokens } from '../../utils/labLayout';

export interface CommandItem {
  id: string;
  label: string;
  subtitle: string;
  category: 'view' | 'action' | 'agent';
  shortcut?: string;
  onRun: () => void;
}

interface CommandPaletteModalProps {
  agents: AgentNode[];
  lang: Language;
  onClose: () => void;
  onSelectAgent: (id: string, openChat?: boolean) => void;
  onCameraPreset: (preset: Exclude<CameraPreset, 'focus'>) => void;
  onOpenSettings: (tab?: 'general' | 'audio' | 'system') => void;
  onOpenNewModal: () => void;
  onToggleTheme: () => void;
  onToggleHud: () => void;
  onToggleFullscreen: () => void;
  onRefresh: () => void;
}

export function CommandPaletteModal({
  agents,
  lang,
  onClose,
  onSelectAgent,
  onCameraPreset,
  onOpenSettings,
  onOpenNewModal,
  onToggleTheme,
  onToggleHud,
  onToggleFullscreen,
  onRefresh,
}: CommandPaletteModalProps) {
  const tr = getTranslations(lang);
  const dialogRef = useRef<HTMLDivElement>(null);
  useModalA11y(dialogRef, onClose);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const items = useMemo<CommandItem[]>(() => {
    const base: CommandItem[] = [
      {
        id: 'view-overview',
        label: `${tr.camOverview}`,
        subtitle: 'Camera preset',
        category: 'view',
        shortcut: '1',
        onRun: () => onCameraPreset('overview'),
      },
      {
        id: 'view-top',
        label: `${tr.camTop}`,
        subtitle: 'Camera preset',
        category: 'view',
        shortcut: '2',
        onRun: () => onCameraPreset('top'),
      },
      {
        id: 'view-core',
        label: `${tr.camCore}`,
        subtitle: 'Zoom to Hermes Gateway Core',
        category: 'view',
        shortcut: '3',
        onRun: () => onCameraPreset('core'),
      },
      {
        id: 'view-tokens',
        label: `${tr.camTokens}`,
        subtitle: 'Zoom to 3D Token Wallboard',
        category: 'view',
        shortcut: '4',
        onRun: () => onCameraPreset('telemetry'),
      },
      {
        id: 'view-cron',
        label: `${tr.camCron}`,
        subtitle: 'Zoom to Cron Dispatch Station',
        category: 'view',
        shortcut: '5',
        onRun: () => onCameraPreset('cron'),
      },
      {
        id: 'view-kanban',
        label: 'Kanban 3D Board',
        subtitle: 'Zoom to Left Glass Kanban Wallboard',
        category: 'view',
        onRun: () => onCameraPreset('kanban'),
      },
      {
        id: 'act-new',
        label: tr.newModalTitle,
        subtitle: 'Start Hermes session or create Kanban task',
        category: 'action',
        onRun: onOpenNewModal,
      },
      {
        id: 'act-settings-audio',
        label: `${tr.settingsTitle} — ${tr.tabSettingsAudio}`,
        subtitle: 'Volume mixer, keystrokes, voice TTS',
        category: 'action',
        onRun: () => onOpenSettings('audio'),
      },
      {
        id: 'act-settings',
        label: `${tr.settingsTitle} — ${tr.tabSettingsGeneral}`,
        subtitle: 'Drone, pets, 3D quality, Follow-Cam',
        category: 'action',
        onRun: () => onOpenSettings('general'),
      },
      {
        id: 'act-theme',
        label: 'Toggle Day / Night Theme',
        subtitle: 'Switch 3D environment light/dark mode',
        category: 'action',
        shortcut: 'T',
        onRun: onToggleTheme,
      },
      {
        id: 'act-hud',
        label: tr.settingShowHud,
        subtitle: 'Show or hide HUD panels',
        category: 'action',
        shortcut: 'H',
        onRun: onToggleHud,
      },
      {
        id: 'act-fs',
        label: tr.settingFullscreen,
        subtitle: 'Toggle fullscreen window',
        category: 'action',
        shortcut: 'F11',
        onRun: onToggleFullscreen,
      },
      {
        id: 'act-refresh',
        label: tr.settingRefreshNow,
        subtitle: 'Refresh Hermes telemetry',
        category: 'action',
        onRun: onRefresh,
      },
    ];

    const agentItems: CommandItem[] = agents.flatMap((ag) => [
      {
        id: `ag-focus-${ag.id}`,
        label: ag.name,
        subtitle: `${ag.model} · ${formatCompactTokens(ag.input_tokens + ag.output_tokens)} tok · Focus 3D`,
        category: 'agent',
        onRun: () => onSelectAgent(ag.id, false),
      },
      {
        id: `ag-chat-${ag.id}`,
        label: `Chat: ${ag.name}`,
        subtitle: `${ag.title || ag.id} · Open Session Chat`,
        category: 'agent',
        onRun: () => onSelectAgent(ag.id, true),
      },
    ]);

    return [...agentItems, ...base];
  }, [
    agents,
    tr,
    onCameraPreset,
    onOpenNewModal,
    onOpenSettings,
    onToggleTheme,
    onToggleHud,
    onToggleFullscreen,
    onRefresh,
    onSelectAgent,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items.slice(0, 14);
    return items
      .filter(
        (it) =>
          it.label.toLowerCase().includes(q) ||
          it.subtitle.toLowerCase().includes(q)
      )
      .slice(0, 14);
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const runSelected = (item?: CommandItem) => {
    const target = item ?? filtered[activeIndex];
    if (!target) return;
    target.onRun();
    onClose();
  };

  return (
    <div className="dialog-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="dialog-modal"
        role="dialog"
        aria-modal="true"
        aria-label={tr.cmdPalettePlaceholder}
        style={{ width: 'min(520px, 100%)', padding: '12px' }}
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActiveIndex((i) => (filtered.length ? (i + 1) % filtered.length : 0));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActiveIndex((i) =>
              filtered.length ? (i - 1 + filtered.length) % filtered.length : 0
            );
          } else if (e.key === 'Enter') {
            e.preventDefault();
            runSelected();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          }
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', paddingBottom: '8px', borderBottom: '1px solid var(--panel-border)' }}>
          <Search size={15} color="#0ea5e9" />
          <input
            autoFocus
            type="text"
            className="search-box"
            style={{ flex: 1, border: 'none', background: 'transparent', padding: '4px 0', fontSize: '13px' }}
            placeholder={tr.cmdPalettePlaceholder}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <button type="button" className="icon-btn" onClick={onClose} title="Esc" aria-label={tr.closeDialog}>
            <X size={13} />
          </button>
        </div>

        <div className="scroll-area" style={{ maxHeight: '340px', paddingTop: '6px' }}>
          {filtered.length === 0 ? (
            <div style={{ padding: '18px', textAlign: 'center', fontSize: '12px', color: 'var(--text-muted)' }}>
              {tr.cmdNoResults}
            </div>
          ) : (
            filtered.map((item, idx) => {
              const Icon =
                item.category === 'view'
                  ? Camera
                  : item.id.startsWith('ag-chat')
                    ? MessageCircle
                    : item.category === 'agent'
                      ? User
                      : item.id.includes('audio')
                        ? Volume2
                        : item.id.includes('theme')
                          ? Moon
                          : item.id.includes('new')
                            ? Plus
                            : item.id.includes('refresh')
                              ? RefreshCw
                              : item.id.includes('settings')
                                ? Settings
                                : item.id.includes('hud')
                                  ? Sliders
                                  : item.id.includes('fs')
                                    ? Terminal
                                    : Cpu;
              return (
                <button
                  key={item.id}
                  type="button"
                  className="setting-row"
                  style={{
                    width: '100%',
                    marginBottom: '4px',
                    borderColor:
                      idx === activeIndex ? 'rgba(56, 189, 248, 0.7)' : undefined,
                    background:
                      idx === activeIndex ? 'rgba(14, 165, 233, 0.14)' : undefined,
                  }}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => runSelected(item)}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: '9px', minWidth: 0, textAlign: 'left' }}>
                    <Icon size={14} color="#38bdf8" style={{ flexShrink: 0 }} />
                    <span style={{ display: 'flex', flexDirection: 'column', minWidth: 0 }}>
                      <span style={{ fontWeight: 600, fontSize: '12px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.label}
                      </span>
                      <span style={{ fontSize: '10.5px', color: 'var(--text-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {item.subtitle}
                      </span>
                    </span>
                  </span>
                  {item.shortcut && (
                    <span className="pill mono" style={{ fontSize: '10px', padding: '1px 6px' }}>
                      {item.shortcut}
                    </span>
                  )}
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
