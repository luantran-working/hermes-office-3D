import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { invoke } from '@tauri-apps/api/core';
import * as THREE from 'three';
import { MessageSquare, Users } from 'lucide-react';
import { CameraPreset } from './types/hermes';
import { AgentRosterPanel } from './components/hud/AgentRosterPanel';
import { InspectorAndStreamPanel } from './components/hud/InspectorAndStreamPanel';
import { ChatLaunchRequest } from './components/hud/SessionChatPanel';
import { Minimap2D } from './components/hud/Minimap2D';
import { TopBar } from './components/hud/TopBar';
import { BottomBar } from './components/hud/BottomBar';
import { ReplayBar } from './components/hud/ReplayBar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LabScene } from './components/three/LabScene';
import { LabModals } from './components/hud/LabModals';
import { ToastBubble } from './components/hud/ToastBubble';
import { SceneHealthOverlay } from './components/hud/SceneHealthOverlay';
import { PerfOverlay } from './components/hud/PerfOverlay';
import { getTranslations } from './utils/i18n';
import { hudStyleVars } from './utils/cameraSettings';
import { describeBridgeBase, isTauriEnv } from './utils/snapshotSource';
import { useLabSettings } from './hooks/useLabSettings';
import { useVoiceAnnouncer } from './hooks/useVoiceAnnouncer';
import { useLiveTokenCounter } from './hooks/useLiveTokenCounter';
import { useSnapshotFeed } from './hooks/useSnapshotFeed';
import { useDesktopNotifier, useLabNotifications } from './hooks/useLabNotifications';
import { useCelebration } from './hooks/useCelebration';
import { useLabAudio } from './hooks/useLabAudio';
import { useThemeClock } from './hooks/useThemeClock';
import { useUpdatePrompt } from './hooks/useUpdatePrompt';
import { useFullscreen, useGlobalHotkeys, useViewport } from './hooks/useUILayout';
import { useAutoFocusAgent } from './hooks/useAutoFocusAgent';
import { useReplayMode } from './hooks/useReplayMode';
import {
  useLabCallbacks,
  type MobileSheetTab,
  type RequestedTab,
} from './hooks/useLabCallbacks';

// The 3D scene is imported eagerly (see the import block): a lazy chunk
// silently stalled the WebView2 build (Suspense fallback forever, no error), so
// reliability wins over the ~85 kB the split saved.

export function App() {
  const { settings, setSettings } = useLabSettings();

  // ---- UI state ---------------------------------------------------------
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [projectFilter, setProjectFilter] = useState<string | null>(null);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>(settings.cameraPreset);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<'general' | 'audio' | 'system'>('general');
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [mobileSheetTab, setMobileSheetTab] = useState<MobileSheetTab>('roster');
  const [launchOpen, setLaunchOpen] = useState(false);
  const [terminalFocusAgentId, setTerminalFocusAgentId] = useState<string | null>(null);
  const [requestedTab, setRequestedTab] = useState<RequestedTab>(null);
  const [launchRequest, setLaunchRequest] = useState<ChatLaunchRequest | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [sceneReady, setSceneReady] = useState(false);

  const captureFnRef = useRef<(() => Promise<Blob | null>) | null>(null);
  const livePositionsRef = useRef<Map<string, THREE.Vector3>>(new Map());

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3500);
  }, []);

  // ---- Runtime + telemetry ---------------------------------------------
  const tauriAvailable = isTauriEnv();
  const isAndroidShell =
    tauriAvailable && typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
  const desktopRuntime = tauriAvailable && !isAndroidShell;
  const tr = getTranslations(settings.language);

  const {
    snapshot: liveSnapshot,
    dataMode,
    feedStatus,
    bridgeBase,
    bridgeInput,
    setBridgeInput,
    bridgeTokenInput,
    setBridgeTokenInput,
    desktopBridgeToken,
    setDesktopBridgeToken,
    refresh,
    applyBridge,
  } = useSnapshotFeed({ desktopRuntime, maxDesks: settings.maxDesks, onError: showToast });

  // Replay 24h owns the HUD + 3D scene; notifications/audio stay on the live feed.
  const handleReplayUnavailable = useCallback(
    () => showToast(tr.replayUnavailable),
    [showToast, tr]
  );
  const replay = useReplayMode({
    desktopRuntime,
    dataMode,
    maxDesks: settings.maxDesks,
    onUnavailable: handleReplayUnavailable,
  });
  const snapshot = replay.active && replay.snapshot ? replay.snapshot : liveSnapshot;
  const { active: replayActive, open: openReplay, close: closeReplay } = replay;
  const toggleReplay = useCallback(() => {
    if (replayActive) closeReplay();
    else openReplay();
  }, [replayActive, closeReplay, openReplay]);

  const commandsAvailable = dataMode === 'tauri' || dataMode === 'bridge';
  // Perf overlay (t_34dd1855): Settings toggle or `?perf=1`; dev only, never default on.
  const perfEnabled = useMemo(() => {
    if (settings.showPerfOverlay) return true;
    try {
      return new URLSearchParams(window.location.search).has('perf');
    } catch {
      return false;
    }
  }, [settings.showPerfOverlay]);
  const { compactViewport } = useViewport();
  const effectiveTheme = useThemeClock(settings);
  const { pendingUpdate, dismissUpdate } = useUpdatePrompt(desktopRuntime);

  useEffect(() => {
    if (window.innerWidth >= 900) return;
    setSettings((prev) => (prev.showHudPanels ? { ...prev, showHudPanels: false } : prev));
  }, [setSettings]);

  useEffect(() => {
    if (!desktopRuntime) return;
    invoke('set_max_desks', { maxDesks: settings.maxDesks }).catch(console.error);
  }, [desktopRuntime, settings.maxDesks]);

  const selectedAgent = useMemo(
    () => snapshot.agents.find((a) => a.id === selectedAgentId) ?? null,
    [snapshot.agents, selectedAgentId]
  );

  const terminalFocusAgent = useMemo(
    () => snapshot.agents.find((a) => a.id === terminalFocusAgentId) ?? null,
    [snapshot.agents, terminalFocusAgentId]
  );

  const activeCount = useMemo(
    () =>
      snapshot.agents.filter(
        (a) => a.status === 'thinking' || a.status === 'tool_use' || a.status === 'working'
      ).length,
    [snapshot.agents]
  );

  const errorAgentCount = useMemo(
    () => snapshot.agents.filter((a) => a.has_error).length,
    [snapshot.agents]
  );
  const systemTotalTokens = useMemo(
    () =>
      snapshot.stats.total_input_tokens +
      snapshot.stats.total_output_tokens +
      snapshot.stats.in_flight_tokens,
    [snapshot.stats]
  );
  const liveSystemTotalTokens = useMemo(
    () =>
      liveSnapshot.stats.total_input_tokens +
      liveSnapshot.stats.total_output_tokens +
      liveSnapshot.stats.in_flight_tokens,
    [liveSnapshot.stats]
  );
  const liveActiveCount = useMemo(
    () =>
      liveSnapshot.agents.filter(
        (a) => a.status === 'thinking' || a.status === 'tool_use' || a.status === 'working'
      ).length,
    [liveSnapshot.agents]
  );
  // Raw total goes to leaf <TokenCounter/>s (TopBar/BottomBar animate locally);
  // the hook here only derives tokensPerSec/isFlowing at snapshot cadence.
  const { tokensPerSec: liveTokensPerSec, isFlowing: liveIsFlowing } = useLiveTokenCounter(
    liveSystemTotalTokens,
    { animate: false }
  );
  const liveHasActiveFlow = useMemo(
    () => liveIsFlowing || liveSnapshot.flows.some((f) => f.active),
    [liveIsFlowing, liveSnapshot.flows]
  );
  // The replay clock sits in the past, so no live throughput is shown while it runs.
  const tokensPerSec = replay.active ? 0 : liveTokensPerSec;
  const isFlowing = replay.active ? false : liveIsFlowing;

  // ---- Audio, voice, notifications -------------------------------------
  const { typingVol, dataFlowVol, alertVol, voiceVol } = useLabAudio({
    settings,
    effectiveTheme,
    activeCount: liveActiveCount,
    isFlowing: liveIsFlowing,
    hasActiveFlow: liveHasActiveFlow,
  });

  const { availableVoices, sayVoice } = useVoiceAnnouncer(settings, setSettings, voiceVol);

  const sendDesktopNotification = useDesktopNotifier({
    settings,
    setSettings,
    setSelectedAgentId,
    setRequestedTab,
  });

  useLabNotifications({
    snapshot: liveSnapshot,
    soundEnabled: settings.soundEnabled,
    alertVol,
    sayVoice,
    sendDesktopNotification,
  });

  const { celebration } = useCelebration(liveSnapshot, {
    enabled: settings.celebrationEnabled,
    volume: alertVol,
  });

  // Auto-focus the camera on an employee that starts a task or errors out.
  useAutoFocusAgent({
    // `autoFocusEnabled` is the master switch; the mode picks what to chase.
    mode: replay.active || !settings.autoFocusEnabled ? 'off' : settings.autoFocusAgent,
    agents: liveSnapshot.agents,
    selectedAgentId,
    cameraPreset,
    setSelectedAgentId,
    setCameraPreset,
    delayMs: settings.autoFocusDelayMs,
  });

  // ---- Window, shortcuts, HUD callbacks --------------------------------
  const { toggleFullscreen } = useFullscreen({ tauriAvailable, settings, setSettings });

  const {
    handleCameraPreset,
    handleSelectAgent,
    handleCaptureScreenshot,
    handleInspectTerminal,
    handleFocusTelemetry,
    handleFocusCron,
    handleFocusKanban,
    handleFocusCore,
    handleRegisterCapture,
    handleSceneReady,
    handleClearSelection,
    handleConsumeRequestedTab,
    handleConsumeLaunchRequest,
    handleOpenNewModal,
    handleChangeMaxDesks,
    handleToggleHideIdle,
    handleHideMinimap,
    handleToggleAutoRotate,
    handleToggleTheme,
    handleToggleLanguage,
    handleToggleHud,
    handleOpenPalette,
    handleOpenSettings,
    handleOpenBoard,
    handleCloseBoard,
    handleInteractBookshelf,
    handleInteractSfx,
    handleAgentBreak,
  } = useLabCallbacks({
    settings,
    setSettings,
    desktopRuntime,
    compactViewport,
    effectiveTheme,
    alertVol,
    sayVoice,
    showToast,
    tr,
    captureFnRef,
    setSelectedAgentId,
    setCameraPreset,
    setMobileSheetTab,
    setRequestedTab,
    setPaletteOpen,
    setSettingsOpen,
    setBoardOpen,
    setLaunchOpen,
    setTerminalFocusAgentId,
    setSceneReady,
    setLaunchRequest,
  });

  useGlobalHotkeys({
    setSettings,
    onCameraPreset: handleCameraPreset,
    toggleFullscreen,
    effectiveTheme,
    paletteOpen,
    settingsOpen,
    boardOpen,
    launchOpen,
    terminalFocusAgentId,
    onToggleReplay: toggleReplay,
    setPaletteOpen,
    setSettingsOpen,
    setBoardOpen,
    setLaunchOpen,
    setTerminalFocusAgentId,
    setSelectedAgentId,
  });

  // ---- Derived view data -----------------------------------------------
  const modeLabel = desktopRuntime
    ? snapshot.gateway.running
      ? tr.online
      : tr.offline
    : dataMode === 'bridge'
      ? feedStatus === 'polling'
        ? tr.bridgePoll
        : feedStatus === 'lost'
          ? tr.bridgeLost
          : tr.bridgeLive
      : 'DEMO DATA';

  const modeTitle = desktopRuntime
    ? `Live Hermes · ${snapshot.hermes_home}`
    : dataMode === 'bridge'
      ? `Telemetry bridge · ${describeBridgeBase(bridgeBase)}`
      : 'Simulated telemetry — no desktop bridge reachable';

  const sceneQuality =
    settings.graphicsQuality !== 'auto'
      ? settings.graphicsQuality
      : compactViewport && tauriAvailable
        ? 'lite'
        : 'high';

  const rosterNode = (
    <AgentRosterPanel
      agents={snapshot.agents}
      selectedAgentId={selectedAgentId}
      maxDesks={settings.maxDesks}
      hideIdle={settings.hideIdle}
      projectFilter={projectFilter}
      lang={settings.language}
      onChangeMaxDesks={handleChangeMaxDesks}
      onToggleHideIdle={handleToggleHideIdle}
      onChangeProjectFilter={setProjectFilter}
      onOpenNewModal={handleOpenNewModal}
      onSelectAgent={handleSelectAgent}
    />
  );

  const inspectorNode = (
    <InspectorAndStreamPanel
      selectedAgent={selectedAgent}
      agents={snapshot.agents}
      events={snapshot.events}
      errors={snapshot.errors}
      processes={snapshot.processes}
      kanbanTasks={snapshot.kanban_tasks}
      cronJobs={snapshot.cron_jobs}
      stats={snapshot.stats}
      hostMetrics={snapshot.host_metrics}
      delegations={snapshot.delegations}
      lang={settings.language}
      dataMode={dataMode}
      tokensPerSec={tokensPerSec}
      requestedTab={requestedTab}
      launchRequest={launchRequest}
      onConsumeRequestedTab={handleConsumeRequestedTab}
      onConsumeLaunchRequest={handleConsumeLaunchRequest}
      onClearSelection={handleClearSelection}
      onSelectAgent={handleSelectAgent}
      onFocusTelemetryBoard={handleFocusTelemetry}
      onFocusCronStation={handleFocusCron}
      onFocusKanbanBoard={handleFocusKanban}
      onRefresh={refresh}
      onToast={showToast}
      commandsAvailable={commandsAvailable}
    />
  );

  return (
    <div
      className={`app-shell ${compactViewport ? 'compact' : ''}`}
      data-theme={effectiveTheme}
      data-mode={dataMode}
      style={hudStyleVars(settings) as CSSProperties}
    >
      {/* Fullscreen 3D Lab Viewport */}
      <div className="canvas-layer">
        <ErrorBoundary language={settings.language} scope="3D scene">
          <LabScene
            snapshot={snapshot}
            theme={effectiveTheme}
            lang={settings.language}
            selectedAgentId={selectedAgentId}
            projectFilter={projectFilter}
            onSelectAgent={handleSelectAgent}
            onInspectTerminal={handleInspectTerminal}
            onFocusTelemetry={handleFocusTelemetry}
            onFocusCron={handleFocusCron}
            onFocusKanban={handleFocusKanban}
            onFocusCore={handleFocusCore}
            onInteractBookshelf={handleInteractBookshelf}
            onInteractSfx={handleInteractSfx}
            onAgentBreak={handleAgentBreak}
            onRegisterCapture={handleRegisterCapture}
            onSceneReady={handleSceneReady}
            showAllBubbles={settings.showAllBubbles && !compactViewport}
            showDrone={settings.showDrone}
            showPets={settings.showPets}
            showDecor={settings.showDecor}
            beamStyle={settings.beamStyle}
            followCam={settings.followCam}
            weather={settings.weatherEffect}
            livePositionsRef={livePositionsRef}
            autoRotate={settings.autoRotate}
            hideIdle={settings.hideIdle}
            cameraPreset={cameraPreset}
            cameraMode={settings.cameraMode}
            maxDesks={settings.maxDesks}
            showHudPanels={settings.showHudPanels}
            cameraRotateSpeed={settings.cameraRotateSpeed}
            cameraFocusSpeed={settings.cameraFocusSpeed}
            zoomSensitivity={settings.zoomSensitivity}
            pitchLimit={settings.pitchLimit}
            detailLevel={settings.detailLevel}
            bubbleDensity={settings.bubbleDensity}
            showMonitors={settings.showMonitors}
            quality={sceneQuality}
            celebration={celebration}
          />
        </ErrorBoundary>
        <SceneHealthOverlay tr={tr} sceneReady={sceneReady} />
        {perfEnabled && <PerfOverlay snapshot={snapshot} />}
      </div>
      <div className="hud-layer">
        <TopBar
          tr={tr}
          hermesHome={snapshot.hermes_home}
          desktopRuntime={desktopRuntime}
          dataMode={dataMode}
          gatewayRunning={snapshot.gateway.running}
          modeLabel={modeLabel}
          modeTitle={modeTitle}
          liveTokens={systemTotalTokens}
          tokensPerSec={tokensPerSec}
          isFlowing={isFlowing}
          activeCount={activeCount}
          errorAgentCount={errorAgentCount}
          cameraPreset={cameraPreset}
          autoRotate={settings.autoRotate}
          effectiveTheme={effectiveTheme}
          language={settings.language}
          showHudPanels={settings.showHudPanels}
          replayActive={replay.active}
          replayAt={replay.active ? replay.at : null}
          onToggleReplay={toggleReplay}
          paletteOpen={paletteOpen}
          settingsOpen={settingsOpen}
          boardOpen={boardOpen}
          onCameraPreset={handleCameraPreset}
          onToggleAutoRotate={handleToggleAutoRotate}
          onToggleTheme={handleToggleTheme}
          onToggleLanguage={handleToggleLanguage}
          onToggleHud={handleToggleHud}
          onOpenPalette={handleOpenPalette}
          onOpenBoard={handleOpenBoard}
          onOpenSettings={handleOpenSettings}
        />

        {/* Side Panels (Desktop 2-Rail HUD vs Mobile Bottom Sheet) */}
        {settings.showHudPanels ? (
          compactViewport ? (
            <div className="middle-grid">
              <div className="mobile-sheet-tabs">
                <button
                  type="button"
                  className={`seg-btn ${mobileSheetTab === 'roster' ? 'active' : ''}`}
                  onClick={() => setMobileSheetTab('roster')}
                >
                  <Users size={12} /> {tr.mobileTabRoster} ({snapshot.agents.length})
                </button>
                <button
                  type="button"
                  className={`seg-btn ${mobileSheetTab === 'inspector' ? 'active' : ''}`}
                  onClick={() => setMobileSheetTab('inspector')}
                >
                  <MessageSquare size={12} /> {tr.mobileTabInspector}
                </button>
              </div>
              <div className="mobile-sheet-body">
                {mobileSheetTab === 'roster' ? rosterNode : inspectorNode}
              </div>
            </div>
          ) : (
            <div className="middle-grid">
              <div className="left-rail">{rosterNode}</div>
              <div className="right-rail">{inspectorNode}</div>
            </div>
          )
        ) : (
          <div style={{ flex: 1 }} />
        )}

        <div className="bottom-stack">
          {replay.active && replay.timeline && replay.at !== null && (
            <ReplayBar
              tr={tr}
              timeline={replay.timeline}
              at={replay.at}
              playing={replay.playing}
              speed={replay.speed}
              loading={replay.loading}
              theme={effectiveTheme}
              onSeek={replay.seek}
              onNudge={replay.nudge}
              onTogglePlay={replay.togglePlay}
              onChangeSpeed={replay.setSpeed}
              onClose={replay.close}
            />
          )}
          <BottomBar
            tr={tr}
            agentCount={snapshot.agents.length}
            activeCount={activeCount}
            kanbanCount={snapshot.kanban_tasks.length}
            cronCount={snapshot.cron_jobs.length}
            totalToolCalls={snapshot.stats.total_tool_calls}
            liveTokens={systemTotalTokens}
            inFlightTokens={snapshot.stats.in_flight_tokens}
            hostMetrics={snapshot.host_metrics}
          />
        </div>
      </div>

      {settings.showMinimap && (
        <Minimap2D
          agents={snapshot.agents}
          selectedAgentId={selectedAgentId}
          livePositionsRef={livePositionsRef}
          hideIdle={settings.hideIdle}
          projectFilter={projectFilter}
          maxDesks={settings.maxDesks}
          theme={effectiveTheme}
          lang={settings.language}
          compact={compactViewport}
          showHudPanels={settings.showHudPanels}
          bottomLift={replay.active ? 92 : 0}
          onSelectAgent={handleSelectAgent}
          onCameraPreset={handleCameraPreset}
          onHideMinimap={handleHideMinimap}
        />
      )}

      <ToastBubble message={toast} />

      <LabModals
        tr={tr}
        showToast={showToast}
        pendingUpdate={pendingUpdate}
        onDismissUpdate={dismissUpdate}
        settingsOpen={settingsOpen}
        settings={settings}
        setSettings={setSettings}
        settingsTab={settingsTab}
        setSettingsTab={setSettingsTab}
        availableVoices={availableVoices}
        typingVol={typingVol}
        dataFlowVol={dataFlowVol}
        alertVol={alertVol}
        voiceVol={voiceVol}
        desktopRuntime={desktopRuntime}
        dataMode={dataMode}
        hermesHome={snapshot.hermes_home}
        bridgeBase={bridgeBase}
        bridgeInput={bridgeInput}
        bridgeTokenInput={bridgeTokenInput}
        desktopBridgeToken={desktopBridgeToken}
        setBridgeInput={setBridgeInput}
        setBridgeTokenInput={setBridgeTokenInput}
        setDesktopBridgeToken={setDesktopBridgeToken}
        onApplyBridge={applyBridge}
        onToggleFullscreen={toggleFullscreen}
        onCaptureScreenshot={() => void handleCaptureScreenshot()}
        onRefresh={refresh}
        onCloseSettings={() => setSettingsOpen(false)}
        boardOpen={boardOpen}
        onCloseBoard={handleCloseBoard}
        launchOpen={launchOpen}
        projects={snapshot.projects}
        compactViewport={compactViewport}
        setSelectedAgentId={setSelectedAgentId}
        setMobileSheetTab={setMobileSheetTab}
        setRequestedTab={setRequestedTab}
        setLaunchRequest={setLaunchRequest}
        onCloseLaunch={() => setLaunchOpen(false)}
        paletteOpen={paletteOpen}
        agents={snapshot.agents}
        handleSelectAgent={handleSelectAgent}
        onClosePalette={() => setPaletteOpen(false)}
        onCameraPreset={handleCameraPreset}
        onOpenSettings={(tab) => {
          if (tab) setSettingsTab(tab);
          setSettingsOpen(true);
        }}
        onOpenNewModal={handleOpenNewModal}
        onToggleTheme={handleToggleTheme}
        onToggleHud={handleToggleHud}
        terminalFocusAgent={terminalFocusAgent}
        commandsAvailable={commandsAvailable}
        onCloseTerminal={() => setTerminalFocusAgentId(null)}
      />
    </div>
  );
}

export default App;
