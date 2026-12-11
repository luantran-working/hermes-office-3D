import { Dispatch, memo, SetStateAction } from 'react';
import type { AgentNode, ProjectInfo } from '../../types/hermes';
import type { LabSettings } from '../../utils/settingsStorage';
import type { Translations } from '../../utils/i18n';
import type { AvailableUpdate } from '../../utils/updatePrompt';
import type { DataMode } from '../../utils/snapshotSource';
import type { EnglishVoiceOption } from '../../utils/soundEffects';
import { SettingsModal } from './SettingsModal';
import { BoardDialog } from './BoardDialog';
import { LaunchWorkModal } from './LaunchWorkModal';
import { CommandPaletteModal } from './CommandPaletteModal';
import { TerminalFocusModal } from './TerminalFocusModal';
import { UpdateDialog } from './UpdateDialog';
import type { ChatLaunchRequest } from './SessionChatPanel';
import type { MobileSheetTab, RequestedTab } from '../../hooks/useLabCallbacks';

export interface LabModalsProps {
  tr: Translations;
  showToast: (msg: string) => void;

  // Update dialog
  pendingUpdate: AvailableUpdate | null;
  onDismissUpdate: () => void;

  // Settings
  settingsOpen: boolean;
  settings: LabSettings;
  setSettings: Dispatch<SetStateAction<LabSettings>>;
  settingsTab: 'general' | 'audio' | 'system';
  setSettingsTab: Dispatch<SetStateAction<'general' | 'audio' | 'system'>>;
  availableVoices: EnglishVoiceOption[];
  typingVol: number;
  dataFlowVol: number;
  alertVol: number;
  voiceVol: number;
  desktopRuntime: boolean;
  dataMode: DataMode;
  hermesHome: string;
  bridgeBase: string;
  bridgeInput: string;
  bridgeTokenInput: string;
  desktopBridgeToken: string;
  setBridgeInput: Dispatch<SetStateAction<string>>;
  setBridgeTokenInput: Dispatch<SetStateAction<string>>;
  setDesktopBridgeToken: Dispatch<SetStateAction<string>>;
  onApplyBridge: () => void;
  onToggleFullscreen: () => void;
  onCaptureScreenshot: () => void;
  onRefresh: () => void;
  onCloseSettings: () => void;

  // Board dialog (all kanban boards grouped by project)
  boardOpen: boolean;
  onCloseBoard: () => void;

  // Launch work
  launchOpen: boolean;
  projects: ProjectInfo[];
  compactViewport: boolean;
  setSelectedAgentId: Dispatch<SetStateAction<string | null>>;
  setMobileSheetTab: Dispatch<SetStateAction<MobileSheetTab>>;
  setRequestedTab: Dispatch<SetStateAction<RequestedTab>>;
  setLaunchRequest: Dispatch<SetStateAction<ChatLaunchRequest | null>>;
  onCloseLaunch: () => void;

  // Command palette
  paletteOpen: boolean;
  agents: AgentNode[];
  handleSelectAgent: (id: string | null) => void;
  onClosePalette: () => void;
  onCameraPreset: (preset: 'overview' | 'top' | 'core' | 'telemetry' | 'cron' | 'kanban') => void;
  onOpenNewModal: () => void;
  onToggleTheme: () => void;
  onToggleHud: () => void;
  onOpenSettings: (tab?: 'general' | 'audio' | 'system') => void;

  // Terminal focus
  terminalFocusAgent: AgentNode | null;
  commandsAvailable: boolean;
  onCloseTerminal: () => void;
}

/**
 * All modal surfaces of the lab shell (update prompt, settings, launch work,
 * command palette, terminal focus). Extracted from App so the shell itself only
 * wires state and the HUD.
 */
export const LabModals = memo(function LabModals(props: LabModalsProps) {
  const {
    tr,
    showToast,
    pendingUpdate,
    onDismissUpdate,
    settingsOpen,
    settings,
    setSettings,
    settingsTab,
    setSettingsTab,
    availableVoices,
    typingVol,
    dataFlowVol,
    alertVol,
    voiceVol,
    desktopRuntime,
    dataMode,
    hermesHome,
    bridgeBase,
    bridgeInput,
    bridgeTokenInput,
    desktopBridgeToken,
    setBridgeInput,
    setBridgeTokenInput,
    setDesktopBridgeToken,
    onApplyBridge,
    onToggleFullscreen,
    onCaptureScreenshot,
    onRefresh,
    onCloseSettings,
    boardOpen,
    onCloseBoard,
    launchOpen,
    projects,
    compactViewport,
    setSelectedAgentId,
    setMobileSheetTab,
    setRequestedTab,
    setLaunchRequest,
    onCloseLaunch,
    paletteOpen,
    agents,
    handleSelectAgent,
    onClosePalette,
    onCameraPreset,
    onOpenNewModal,
    onToggleTheme,
    onToggleHud,
    onOpenSettings,
    terminalFocusAgent,
    commandsAvailable,
    onCloseTerminal,
  } = props;

  return (
    <>
      {pendingUpdate && (
        <UpdateDialog tr={tr} update={pendingUpdate} onDismiss={onDismissUpdate} onToast={showToast} />
      )}

      {settingsOpen && (
        <SettingsModal
          tr={tr}
          settings={settings}
          setSettings={setSettings}
          settingsTab={settingsTab}
          setSettingsTab={setSettingsTab}
          voices={availableVoices}
          typingVol={typingVol}
          dataFlowVol={dataFlowVol}
          alertVol={alertVol}
          voiceVol={voiceVol}
          desktopRuntime={desktopRuntime}
          dataMode={dataMode}
          hermesHome={hermesHome}
          bridgeBase={bridgeBase}
          bridgeInput={bridgeInput}
          bridgeTokenInput={bridgeTokenInput}
          desktopBridgeToken={desktopBridgeToken}
          onChangeBridgeInput={setBridgeInput}
          onChangeBridgeTokenInput={setBridgeTokenInput}
          onChangeDesktopBridgeToken={setDesktopBridgeToken}
          onApplyBridge={onApplyBridge}
          onToggleFullscreen={onToggleFullscreen}
          onCaptureScreenshot={onCaptureScreenshot}
          onRefresh={onRefresh}
          onToast={showToast}
          onClose={onCloseSettings}
        />
      )}

      {boardOpen && (
        <BoardDialog tr={tr} onClose={onCloseBoard} onToast={showToast} />
      )}

      {launchOpen && (
        <LaunchWorkModal
          projects={projects}
          lang={settings.language}
          dataMode={dataMode}
          onClose={onCloseLaunch}
          onCreatedSession={(prompt, model, cwd) => {
            setSelectedAgentId(null);
            setSettings((prev) => ({ ...prev, showHudPanels: true }));
            if (compactViewport) setMobileSheetTab('inspector');
            setRequestedTab('chat');
            setLaunchRequest({ id: Date.now(), prompt, model, cwd });
          }}
          onCreatedKanbanTask={onRefresh}
        />
      )}

      {paletteOpen && (
        <CommandPaletteModal
          agents={agents}
          lang={settings.language}
          onClose={onClosePalette}
          onSelectAgent={(id, openChat) => {
            handleSelectAgent(id);
            setSettings((prev) => ({ ...prev, showHudPanels: true }));
            setRequestedTab(openChat ? 'chat' : 'inspector');
          }}
          onCameraPreset={onCameraPreset}
          onOpenSettings={onOpenSettings}
          onOpenNewModal={onOpenNewModal}
          onToggleTheme={onToggleTheme}
          onToggleHud={onToggleHud}
          onToggleFullscreen={onToggleFullscreen}
          onRefresh={onRefresh}
        />
      )}

      {terminalFocusAgent && (
        <TerminalFocusModal
          agent={terminalFocusAgent}
          lang={settings.language}
          dataMode={dataMode}
          commandsAvailable={commandsAvailable}
          onRefresh={onRefresh}
          onToast={showToast}
          onClose={onCloseTerminal}
          onOpenChat={(agentId) => {
            setSelectedAgentId(agentId);
            setSettings((prev) => ({ ...prev, showHudPanels: true }));
            if (compactViewport) setMobileSheetTab('inspector');
            setRequestedTab('chat');
          }}
        />
      )}
    </>
  );
});
