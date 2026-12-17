export type Language = 'en' | 'vi';

export interface Translations {
  // Top bar & Camera presets
  online: string;
  offline: string;
  notConnected: string;
  errorsCount: (n: number) => string;
  camOverview: string;
  camTop: string;
  camCore: string;
  camTokens: string;
  camCron: string;
  tipAutoRotate: string;
  tipDrone: string;
  tipBubbles: string;
  tipThemeLight: string;
  tipThemeDark: string;
  tipLanguage: string;
  tipRefresh: string;
  tipToggleHud: string;
  tipTokensPill: string;
  tipSettings: string;
  settingsTitle: string;
  loadingScene: string;
  settingDrone: string;
  settingBubbles: string;
  settingPets: string;
  settingDecor: string;
  settingMinimap: string;
  settingPerfOverlay: string;
  settingShowHud: string;
  settingHideIdle: string;
  settingMaxDesks: string;
  settingSound: string;
  settingSoundMaster: string;
  settingMasterVolume: string;
  settingTypingSound: string;
  settingDataFlowSound: string;
  settingAlertSound: string;
  settingVoiceSound: string;
  settingAmbientSound: string;
  settingCelebration: string;
  settingCameraMode: string;
  cameraMode3d: string;
  cameraMode2d: string;
  cameraMode2dHint: string;
  settingFollowCam: string;
  settingAutoFocus: string;
  autoFocusOff: string;
  autoFocusErrors: string;
  autoFocusTasks: string;
  settingGraphicsQuality: string;
  settingGroupsLabel: string;
  settingGroupScene: string;
  settingGroupSceneShort: string;
  settingGroupCamera: string;
  settingGroupWorkstations: string;
  settingGroupWorkstationsShort: string;
  settingGroupHud: string;
  settingGroupHudShort: string;
  settingGroupEffects: string;
  settingCameraRotateSpeed: string;
  settingCameraFocusSpeed: string;
  settingZoomSensitivity: string;
  settingPitchLimit: string;
  settingAutoFocusEnabled: string;
  settingAutoFocusDelay: string;
  settingBubbleDensity: string;
  settingDetailLevel: string;
  settingShowMonitors: string;
  settingShowHudPanels: string;
  settingHudFontScale: string;
  settingGlassOpacity: string;
  levelLow: string;
  levelMedium: string;
  levelHigh: string;
  qualityAuto: string;
  qualityHigh: string;
  qualityBalanced: string;
  qualityLite: string;
  settingNotifications: string;
  settingVoiceMode: string;
  voiceModeAll: string;
  voiceModeImportant: string;
  settingVoiceActor: string;
  settingVoiceActorEn: string;
  settingVoiceActorVi: string;
  voiceActorAuto: string;
  settingVoiceRate: string;
  voiceMissingWarning: string;
  closeDialog: string;
  /** Accessible name for the bridge token fields (placeholder is not a label). */
  bridgeTokenLabel: string;
  bridgeLive: string;
  bridgePoll: string;
  bridgeLost: string;
  radarLabel: string;
  hostCpuRam: string;
  kanbanColTodo: string;
  kanbanColRunning: string;
  kanbanColDone: string;
  estimatedCostLabel: string;
  liveThroughputLabel: string;
  cmdPalettePlaceholder: string;
  cmdNoResults: string;
  mobileTabRoster: string;
  mobileTabInspector: string;
  cronRunNow: string;
  settingThemeSchedule: string;
  scheduleManual: string;
  scheduleAutoClock: string;
  settingWeather: string;
  weatherClear: string;
  weatherRain: string;
  settingBeamStyle: string;
  beamLaser: string;
  beamNeon: string;
  beamOff: string;
  tabSettingsGeneral: string;
  tabSettingsAudio: string;
  tabSettingsSystem: string;
  testSoundsLabel: string;
  btnTestKey: string;
  btnTestStream: string;
  btnTestVoice: string;
  btnTestError: string;
  settingResetDefaults: string;
  voiceSampleMsg: string;
  voiceTaskCompleted: (agent: string, task: string) => string;
  voiceTaskError: (agent: string, task: string) => string;
  actionCoffeeBreak: string;
  actionRestroomBreak: string;
  restroomSign: string;
  settingFullscreen: string;
  settingScreenshot: string;
  settingRefreshNow: string;
  settingUpdatesTitle: string;
  settingAppVersion: (v: string) => string;
  settingCheckUpdates: string;
  settingCheckingUpdates: string;
  settingUpdateAvailable: (v: string) => string;
  settingUpToDate: string;
  settingDownloadInstall: string;
  settingUpdateProgress: (percent: number) => string;
  settingUpdateRestart: string;
  settingUpdateError: (msg: string) => string;
  updatePromptTitle: string;
  updatePromptBody: (version: string, currentVersion: string) => string;
  updatePromptNotes: string;
  updatePromptLater: string;
  updatePromptNow: string;
  diagTitle: string;
  diagSceneStuck: string;
  diagWebglFail: string;
  diagNoErrors: string;
  diagCopy: string;
  diagCopied: string;
  diagClose: string;
  allProjects: string;
  newTaskBtn: string;
  newModalTitle: string;
  newSessionTab: string;
  newKanbanTab: string;
  fieldTitle: string;
  fieldPrompt: string;
  fieldProjectDir: string;
  fieldModel: string;
  fieldPriority: string;
  createTaskAction: string;
  startSessionAction: string;
  terminalFocusTitle: string;
  copiedLabel: string;
  screenshotSavedMsg: (path: string) => string;

  // Roster panel
  agentsTitle: (shown: number, total: number) => string;
  hideIdle: string;
  desksUnit: (n: number) => string;
  tipHideIdle: string;
  tipMaxDesks: string;
  searchAgents: string;
  filterAll: string;
  filterActive: string;
  filterIdle: string;
  noMatchingAgents: string;

  // Agent statuses
  statusThinking: string;
  statusToolUse: string;
  statusWorking: string;
  statusCompleted: string;
  statusIdle: string;

  // Inspector & Tabs
  tabFlow: string;
  tabChat: string;
  tabTokens: string;
  tabBoard: string;
  tabLogs: string;
  tabProcs: string;
  chatPlaceholder: string;
  chatAttachFile: string;
  chatSend: string;
  chatStop: string;
  chatNewSession: string;
  chatResuming: (name: string) => string;
  chatEmpty: string;
  chatThinking: string;
  loadOlderMessages: (count: number) => string;
  tipClearSelection: string;
  openWorkingDir: string;
  recentErrorAlert: string;
  labelModel: string;
  labelRoleChannel: string;
  labelTokensInOut: string;
  labelLastActivity: string;
  runningProcesses: string;
  viewStdout: string;
  hideStdout: string;
  openFolder: string;
  stopPid: string;
  recentExecutionFlow: string;
  noStepsYet: string;

  // Token & KPI tab
  systemTotalTokens: string;
  zoom3dBoard: string;
  last24h: string;
  totalSessionsTools: string;
  tokensByRecentAgent: string;
  modelDistribution: string;
  noModelData: string;

  // Kanban & Cron tab
  cronDispatch: (n: number) => string;
  zoomCronStation: string;
  noCronJobs: string;
  kanbanTasks: (n: number) => string;
  noKanbanTasks: string;
  tipBoard: string;
  boardTitle: string;
  boardSearch: string;
  boardFilterAll: string;
  boardFilterTodo: string;
  boardFilterActive: string;
  boardFilterDone: string;
  boardNoResults: string;
  boardLoadError: string;
  boardLoading: string;
  boardRetry: string;
  boardCards: (n: number) => string;
  boardProjects: string;
  boardColTodo: string;
  boardColRunning: string;
  boardColBlocked: string;
  boardColDone: string;
  boardEmptyColumn: string;

  // Procs & Logs tabs
  noProcesses: string;
  filterLogsPlaceholder: string;
  noMatchingErrors: string;
  noMatchingLogs: string;

  // Bottom bar
  statAgents: string;
  statActive: string;
  statKanban: string;
  statCron: string;
  statTools: string;
  statTotalTokens: string;
  shortcutsHint: string;

  // 3D Wallboards
  boardTelemetryTitle: string;
  boardSystemTokens: string;
  boardAgentTokens: string;
  boardModelUsage: string;
  boardTopAgents: string;
  boardTokenTvTitle: string;
  boardKanbanTitle: (n: number) => string;
  boardCronTitle: (n: number) => string;
  boardNoCron: string;
  screenReasoning: string;
  screenError: string;
  screenCompleted: string;
  screenStandby: string;
  screenLiveMetrics: string;
  screenAlertMetrics: string;
  screenRecentFlow: string;

  // Replay 24h
  replayStamp: (time: string) => string;
  replayScrubber: string;
  replayAtTime: (time: string) => string;
  replayPlay: string;
  replayPause: string;
  replaySpeedLabel: string;
  replaySpeedTip: (speed: number) => string;
  replayLive: string;
  replayLiveTip: string;
  replayOpenTip: string;
  replayUnavailable: string;
  replayDigestSessions: string;
  replayDigestTokens: string;
  replayDigestCards: string;
  replayDigestCron: string;
  replayDigestErrors: string;
}

const EN: Translations = {
  online: 'Online',
  offline: 'Offline',
  notConnected: 'Web Preview',
  errorsCount: (n) => `${n} err`,
  camOverview: 'Overview',
  camTop: 'Top',
  camCore: 'Core',
  camTokens: 'Tokens',
  camCron: 'Cron',
  tipAutoRotate: 'Auto-rotate camera (Space)',
  tipDrone: 'Toggle patrol drone',
  tipBubbles: 'Show status bubbles on all agents',
  tipThemeLight: 'Switch to Light mode (T)',
  tipThemeDark: 'Switch to Dark mode (T)',
  tipLanguage: 'Switch language (EN / VI)',
  tipRefresh: 'Refresh telemetry now',
  tipToggleHud: 'Show/hide side panels (H)',
  tipTokensPill: 'Zoom to 3D Token Wallboard (4)',
  tipSettings: 'Hermes Office 3D & telemetry settings',
  settingsTitle: 'Office 3D Settings',
  loadingScene: 'Loading 3D office…',
  settingDrone: 'Patrol Drone',
  settingBubbles: 'All Agent Bubbles',
  settingPets: 'Office Pets (Cat & Dog)',
  settingDecor: 'Fish Tank & Token Wall TV',
  settingMinimap: '2D Radar Minimap (M)',
  settingPerfOverlay: 'Perf Overlay: FPS / draws / tick (P)',
  settingShowHud: 'Side HUD Panels (H)',
  settingHideIdle: 'Hide Idle Desks',
  settingMaxDesks: 'Max Workstations',
  settingSound: 'Sound Alerts',
  settingSoundMaster: 'Enable All Audio',
  settingMasterVolume: 'Master Volume',
  settingTypingSound: 'Mechanical Keystrokes',
  settingDataFlowSound: 'Data Stream Telemetry',
  settingAlertSound: 'Completion & Error Alerts',
  settingVoiceSound: 'Employee Voice (TTS)',
  settingAmbientSound: 'Gateway Core Ambience',
  settingCelebration: 'Celebration FX on Task Done / Cron (🎉)',
  settingCameraMode: 'Camera Mode',
  cameraMode3d: '3D Free',
  cameraMode2d: '2D Fixed',
  cameraMode2dHint:
    'Fixed top-down orthographic view — fits portrait / vertical monitors, no orbit or zoom.',
  settingFollowCam: 'Follow-Cam on Focus',
  settingAutoFocus: 'Auto-Focus on Activity',
  autoFocusOff: 'Off',
  autoFocusErrors: 'Errors',
  autoFocusTasks: 'Tasks',
  settingGraphicsQuality: '3D Quality',
  settingGroupsLabel: '3D display groups',
  settingGroupScene: 'Scene & Environment',
  settingGroupSceneShort: 'Scene',
  settingGroupCamera: 'Camera',
  settingGroupWorkstations: 'Workstations',
  settingGroupWorkstationsShort: 'Desks',
  settingGroupHud: 'HUD & Overlays',
  settingGroupHudShort: 'HUD',
  settingGroupEffects: 'Effects',
  settingCameraRotateSpeed: 'Auto-Rotate Speed',
  settingCameraFocusSpeed: 'Fly-To Speed (focus agent)',
  settingZoomSensitivity: 'Zoom Sensitivity',
  settingPitchLimit: 'Max Downward Tilt',
  settingAutoFocusEnabled: 'Auto-Focus Camera',
  settingAutoFocusDelay: 'Auto-Focus Delay',
  settingBubbleDensity: 'Speech Bubble Density',
  settingDetailLevel: 'Detail Level',
  settingShowMonitors: 'Show Desk Monitors',
  settingShowHudPanels: 'Show HUD Panels',
  settingHudFontScale: 'HUD Text Size',
  settingGlassOpacity: 'Glass Panel Opacity',
  levelLow: 'Low',
  levelMedium: 'Medium',
  levelHigh: 'High',
  qualityAuto: 'Auto',
  qualityHigh: 'High',
  qualityBalanced: 'Mid',
  qualityLite: 'Eco',
  settingNotifications: 'OS Desktop Notifications',
  settingVoiceMode: 'Voice Verbosity',
  voiceModeAll: 'All Events',
  voiceModeImportant: 'Important Only',
  settingVoiceActor: 'Voice',
  settingVoiceActorEn: 'English Voice',
  settingVoiceActorVi: 'Vietnamese Voice',
  voiceActorAuto: 'Auto (Rotating)',
  settingVoiceRate: 'Speech Speed',
  voiceMissingWarning:
    'No Vietnamese voice is installed. Add one in Windows Settings → Time & Language → Speech, then reopen the app.',
  closeDialog: 'Close',
  bridgeTokenLabel: 'Bridge access token',
  bridgeLive: 'BRIDGE LIVE',
  bridgePoll: 'BRIDGE · POLL',
  bridgeLost: 'BRIDGE · LOST',
  radarLabel: 'RADAR',
  hostCpuRam: 'HOST CPU / RAM',
  kanbanColTodo: 'TODO / TRIAGE',
  kanbanColRunning: 'RUNNING / BLOCKED',
  kanbanColDone: 'DONE',
  estimatedCostLabel: 'Est. API Spend',
  liveThroughputLabel: 'LIVE THROUGHPUT (TOK/S)',
  cmdPalettePlaceholder: 'Jump to agent, view, command... (Ctrl+K)',
  cmdNoResults: 'No matching agents or commands.',
  mobileTabRoster: 'Roster',
  mobileTabInspector: 'Details & Chat',
  cronRunNow: 'Run Now',
  settingThemeSchedule: 'Day/Night Mode',
  scheduleManual: 'Manual',
  scheduleAutoClock: 'Auto Clock',
  settingWeather: 'Outdoor Weather',
  weatherClear: 'Clear Sky',
  weatherRain: 'Light Rain',
  settingBeamStyle: 'Data Beam Style',
  beamLaser: 'Laser',
  beamNeon: 'Neon',
  beamOff: 'Off',
  tabSettingsGeneral: 'Display & 3D',
  tabSettingsAudio: 'Audio & Voice',
  tabSettingsSystem: 'System',
  testSoundsLabel: 'Preview Audio Channels',
  btnTestKey: 'Typing',
  btnTestStream: 'Stream',
  btnTestVoice: 'Voice Done',
  btnTestError: 'Error',
  settingResetDefaults: 'Reset Defaults',
  voiceSampleMsg: 'Task code review has been completed successfully.',
  voiceTaskCompleted: (agent, task) => `${agent}: task ${task} has been completed.`,
  voiceTaskError: (agent, task) => `Alert from ${agent}: task ${task} encountered an error.`,
  actionCoffeeBreak: 'Coffee Break',
  actionRestroomBreak: 'Restroom',
  restroomSign: 'WC',
  settingFullscreen: 'Fullscreen (F11)',
  settingScreenshot: 'Capture Office 3D Screenshot',
  settingRefreshNow: 'Refresh Data Now',
  settingUpdatesTitle: 'Application Updates',
  settingAppVersion: (v) => `Version ${v}`,
  settingCheckUpdates: 'Check for Updates',
  settingCheckingUpdates: 'Checking…',
  settingUpdateAvailable: (v) => `Version ${v} is available`,
  settingUpToDate: 'You are on the latest version',
  settingDownloadInstall: 'Download & Install',
  settingUpdateProgress: (percent) => `Downloading… ${percent}%`,
  settingUpdateRestart: 'Restarting to finish the update…',
  settingUpdateError: (msg) => `Update failed: ${msg}`,
  updatePromptTitle: 'Update available',
  updatePromptBody: (version, currentVersion) =>
    `Version ${version} is ready — you are running ${currentVersion}. Install it now for the latest fixes?`,
  updatePromptNotes: "What's new",
  updatePromptLater: 'Later',
  updatePromptNow: 'Update now',
  diagTitle: 'Runtime errors captured',
  diagSceneStuck: 'The 3D office did not start',
  diagWebglFail: 'WebGL is unavailable in this window, so the 3D scene cannot render.',
  diagNoErrors: 'No error message was captured — copy this report for support.',
  diagCopy: 'Copy diagnostics',
  diagCopied: 'Copied to clipboard',
  diagClose: 'Dismiss',
  allProjects: 'All Projects',
  newTaskBtn: 'New',
  newModalTitle: 'Launch Agent / Kanban Task',
  newSessionTab: 'New Agent Session',
  newKanbanTab: 'New Kanban Task',
  fieldTitle: 'Task title',
  fieldPrompt: 'Prompt / Instructions',
  fieldProjectDir: 'Workspace directory (optional)',
  fieldModel: 'Model (optional)',
  fieldPriority: 'Priority',
  createTaskAction: 'Create Kanban Task',
  startSessionAction: 'Launch Agent',
  terminalFocusTitle: 'Live Workstation Focus',
  copiedLabel: 'Copied',
  screenshotSavedMsg: (p) => `Saved screenshot: ${p}`,

  agentsTitle: (shown, total) => `Agents (${shown}/${total})`,
  hideIdle: 'Active',
  desksUnit: (n) => `${n} desks`,
  tipHideIdle: 'Hide idle agents in 3D view',
  tipMaxDesks: 'Cycle max desks (8 / 12 / 20)',
  searchAgents: 'Search name, model, channel...',
  filterAll: 'All',
  filterActive: 'Active',
  filterIdle: 'Idle / Done',
  noMatchingAgents: 'No matching agents found.',

  statusThinking: 'Thinking',
  statusToolUse: 'Tool Use',
  statusWorking: 'Working',
  statusCompleted: 'Done',
  statusIdle: 'Idle',

  tabFlow: 'Flow',
  tabChat: 'Chat',
  tabTokens: 'Tokens',
  tabBoard: 'Tasks',
  tabLogs: 'Logs',
  tabProcs: 'Procs',
  chatPlaceholder: 'Message Hermes (Enter to send, Shift+Enter newline, drop/paste files)...',
  chatAttachFile: 'Attach files or images',
  chatSend: 'Send',
  chatStop: 'Stop',
  chatNewSession: 'New Hermes Session',
  chatResuming: (name) => `Session: ${name}`,
  chatEmpty: 'No messages in this session yet. Send a message or attach files to start.',
  chatThinking: 'Hermes is working...',
  loadOlderMessages: (count) => `Load older (${count} more)`,
  tipClearSelection: 'Deselect agent (Esc)',
  openWorkingDir: 'Open working folder',
  recentErrorAlert: 'RECENT ERROR ALERT',
  labelModel: 'Model',
  labelRoleChannel: 'Role / Channel',
  labelTokensInOut: 'Tokens (In / Out)',
  labelLastActivity: 'Last activity',
  runningProcesses: 'Running processes',
  viewStdout: 'View stdout',
  hideStdout: 'Hide stdout',
  openFolder: 'Open folder',
  stopPid: 'Kill PID',
  recentExecutionFlow: 'Recent execution flow',
  noStepsYet: 'No execution steps recorded yet.',

  systemTotalTokens: 'TOTAL SYSTEM TOKENS (LIVE)',
  zoom3dBoard: 'Zoom 3D',
  last24h: 'Last 24h',
  totalSessionsTools: 'Sessions & Tools',
  tokensByRecentAgent: 'TOKENS BY RECENT AGENT',
  modelDistribution: 'MODEL BREAKDOWN (STATE.DB)',
  noModelData: 'No model usage data yet.',

  cronDispatch: (n) => `CRON DISPATCH (${n})`,
  zoomCronStation: 'Zoom 3D',
  noCronJobs: 'No cron jobs configured.',
  kanbanTasks: (n) => `KANBAN.DB TASKS (${n})`,
  noKanbanTasks: 'No tasks in kanban.db.',
  tipBoard: 'All kanban boards by project (B)',
  boardTitle: 'Kanban Boards by Project',
  boardSearch: 'Search id, title, assignee...',
  boardFilterAll: 'All',
  boardFilterTodo: 'Todo',
  boardFilterActive: 'Active',
  boardFilterDone: 'Done',
  boardNoResults: 'No matching cards.',
  boardLoadError: 'Could not load boards.',
  boardLoading: 'Loading boards…',
  boardRetry: 'Retry',
  boardCards: (n) => `${n} cards`,
  boardProjects: 'Projects',
  boardColTodo: 'Todo',
  boardColRunning: 'Running',
  boardColBlocked: 'Blocked',
  boardColDone: 'Done',
  boardEmptyColumn: 'No cards.',

  noProcesses: 'No tracked processes in processes.json.',
  filterLogsPlaceholder: 'Filter by tool, session...',
  noMatchingErrors: 'No matching error alerts.',
  noMatchingLogs: 'No matching log events.',

  statAgents: 'Agents',
  statActive: 'Active',
  statKanban: 'Kanban',
  statCron: 'Cron',
  statTools: 'Tools',
  statTotalTokens: 'Total Tokens',
  shortcutsHint: 'Keys: 1-5 Views · B Boards · R Replay · T Theme · Space Orbit · H HUD · F11 Fullscreen · Esc Reset',

  boardTelemetryTitle: 'HERMES OFFICE 3D // TOKEN & AGENT TELEMETRY (LIVE DB)',
  boardSystemTokens: 'TOTAL SYSTEM TOKENS (IN + OUT)',
  boardAgentTokens: 'TOKEN USAGE BY RECENT AGENT SESSION',
  boardModelUsage: 'MODEL USAGE',
  boardTopAgents: 'TOP AGENTS BY TOKENS & TOOLS',
  boardTokenTvTitle: 'TOKEN WALL TV // LIVE USAGE',
  boardKanbanTitle: (n) => `KANBAN.DB // LIVE TASKS (${n})`,
  boardCronTitle: (n) => `CRON DISPATCH STATION (${n} JOBS)`,
  boardNoCron: 'No cron jobs in cron/jobs.json',
  screenReasoning: 'LLM REASONING',
  screenError: 'ERROR DETECTED',
  screenCompleted: 'TASK COMPLETED',
  screenStandby: 'STANDBY READY',
  screenLiveMetrics: 'LIVE METRICS',
  screenAlertMetrics: 'ALERT METRICS',
  screenRecentFlow: 'RECENT FLOW',

  replayStamp: (time) => `REPLAY ${time}`,
  replayScrubber: 'Replay timeline — drag, or use ← → to move 5 minutes',
  replayAtTime: (time) => `At ${time}`,
  replayPlay: 'Play replay',
  replayPause: 'Pause replay',
  replaySpeedLabel: 'Replay speed',
  replaySpeedTip: (speed) => `Play back at ${speed}× speed`,
  replayLive: 'LIVE',
  replayLiveTip: 'Leave replay and return to the live feed',
  replayOpenTip: 'Replay the last 24 hours (R)',
  replayUnavailable: 'Could not load the 24h history — still on the live feed.',
  replayDigestSessions: 'Sessions',
  replayDigestTokens: 'Tokens',
  replayDigestCards: 'Cards done',
  replayDigestCron: 'Cron',
  replayDigestErrors: 'Errors',
};

const VI: Translations = {
  online: 'Online',
  offline: 'Offline',
  notConnected: 'Web Preview',
  errorsCount: (n) => `${n} lỗi`,
  camOverview: 'Toàn cảnh',
  camTop: 'Mặt bằng',
  camCore: 'Core',
  camTokens: 'Token 3D',
  camCron: 'Cron 3D',
  tipAutoRotate: 'Tự động xoay camera (Space)',
  tipDrone: 'Bật/tắt Drone tuần tra',
  tipBubbles: 'Hiện bong bóng trạng thái trên đầu mọi nhân viên',
  tipThemeLight: 'Chuyển sang giao diện Sáng (T)',
  tipThemeDark: 'Chuyển sang giao diện Tối (T)',
  tipLanguage: 'Đổi ngôn ngữ (EN / VI)',
  tipRefresh: 'Làm mới dữ liệu Hermes',
  tipToggleHud: 'Ẩn/hiện bảng điều khiển (H)',
  tipTokensPill: 'Zoom đến Bảng Token 3D (Phím 4)',
  tipSettings: 'Cài đặt hiển thị Hermes Office 3D',
  settingsTitle: 'Cài đặt Office 3D',
  loadingScene: 'Đang tải văn phòng 3D…',
  settingDrone: 'Drone tuần tra',
  settingBubbles: 'Bong bóng nhân viên',
  settingPets: 'Pet Mèo & Chó 3D',
  settingDecor: 'Bể cá & TV Token treo tường',
  settingMinimap: 'Bản đồ Radar 2D (M)',
  settingPerfOverlay: 'Lớp phủ hiệu năng: FPS / draw / tick (P)',
  settingShowHud: 'Hiện bảng 2 bên (H)',
  settingHideIdle: 'Ẩn bàn đang nghỉ',
  settingMaxDesks: 'Số bàn tối đa',
  settingSound: 'Âm thanh thông báo',
  settingSoundMaster: 'Bật toàn bộ âm thanh',
  settingMasterVolume: 'Âm lượng tổng',
  settingTypingSound: 'Âm gõ phím cơ',
  settingDataFlowSound: 'Âm thanh đường truyền',
  settingAlertSound: 'Âm báo hoàn thành & lỗi',
  settingVoiceSound: 'Giọng nói nhân viên',
  settingAmbientSound: 'Âm nền Ngày / Đêm',
  settingCelebration: 'Hiệu ứng ăn mừng khi xong việc / cron (🎉)',
  settingCameraMode: 'Chế độ camera',
  cameraMode3d: '3D tự do',
  cameraMode2d: '2D cố định',
  cameraMode2dHint:
    'Góc nhìn thẳng từ trên xuống, cố định — hợp màn hình dọc, không xoay/zoom.',
  settingFollowCam: 'Camera đi theo nhân viên',
  settingAutoFocus: 'Tự focus khi có việc',
  autoFocusOff: 'Tắt',
  autoFocusErrors: 'Chỉ lỗi',
  autoFocusTasks: 'Việc mới',
  settingGraphicsQuality: 'Chất lượng đồ họa 3D',
  settingGroupsLabel: 'Nhóm cài đặt hiển thị 3D',
  settingGroupScene: 'Cảnh & Môi trường',
  settingGroupSceneShort: 'Cảnh',
  settingGroupCamera: 'Camera',
  settingGroupWorkstations: 'Bàn làm việc',
  settingGroupWorkstationsShort: 'Bàn',
  settingGroupHud: 'HUD & Lớp phủ',
  settingGroupHudShort: 'HUD',
  settingGroupEffects: 'Hiệu ứng',
  settingCameraRotateSpeed: 'Tốc độ quay camera',
  settingCameraFocusSpeed: 'Tốc độ bay khi focus agent',
  settingZoomSensitivity: 'Độ nhạy thu phóng',
  settingPitchLimit: 'Giới hạn góc nghiêng',
  settingAutoFocusEnabled: 'Tự động focus camera',
  settingAutoFocusDelay: 'Độ trễ tự focus',
  settingBubbleDensity: 'Mật độ bong bóng thoại',
  settingDetailLevel: 'Mức chi tiết',
  settingShowMonitors: 'Hiện monitor trên bàn',
  settingShowHudPanels: 'Hiện panel HUD',
  settingHudFontScale: 'Cỡ chữ HUD',
  settingGlassOpacity: 'Độ đục nền kính',
  levelLow: 'Thấp',
  levelMedium: 'Vừa',
  levelHigh: 'Cao',
  qualityAuto: 'Tự động',
  qualityHigh: 'Cao',
  qualityBalanced: 'Vừa',
  qualityLite: 'Tiết kiệm pin',
  settingNotifications: 'Thông báo hệ điều hành',
  settingVoiceMode: 'Mức độ giọng nói',
  voiceModeAll: 'Tất cả',
  voiceModeImportant: 'Chỉ việc chính',
  settingVoiceActor: 'Giọng đọc',
  settingVoiceActorEn: 'Giọng đọc tiếng Anh',
  settingVoiceActorVi: 'Giọng đọc tiếng Việt',
  voiceActorAuto: 'Tự động (Đa giọng)',
  settingVoiceRate: 'Tốc độ đọc',
  voiceMissingWarning:
    'Máy chưa cài giọng tiếng Việt. Vào Settings → Time & Language → Speech (Windows) để thêm, rồi mở lại ứng dụng.',
  closeDialog: 'Đóng',
  bridgeTokenLabel: 'Mã truy cập Bridge',
  bridgeLive: 'BRIDGE · TRỰC TIẾP',
  bridgePoll: 'BRIDGE · ĐANG HỎI',
  bridgeLost: 'BRIDGE · MẤT KẾT NỐI',
  radarLabel: 'RADAR',
  hostCpuRam: 'CPU / RAM MÁY CHỦ',
  kanbanColTodo: 'CẦN LÀM / PHÂN LOẠI',
  kanbanColRunning: 'ĐANG CHẠY / BỊ CHẶN',
  kanbanColDone: 'XONG',
  estimatedCostLabel: 'Chi phí API tạm tính',
  liveThroughputLabel: 'TỐC ĐỘ LIVE (TOK/S)',
  cmdPalettePlaceholder: 'Tìm nhanh nhân viên, góc camera, lệnh... (Ctrl+K)',
  cmdNoResults: 'Không tìm thấy kết quả phù hợp.',
  mobileTabRoster: 'Nhân viên',
  mobileTabInspector: 'Chi tiết & Chat',
  cronRunNow: 'Chạy ngay',
  settingThemeSchedule: 'Chế độ Ngày / Đêm',
  scheduleManual: 'Thủ công',
  scheduleAutoClock: 'Theo giờ thật',
  settingWeather: 'Thời tiết ngoài sân',
  weatherClear: 'Quang đãng',
  weatherRain: 'Mưa nhẹ',
  settingBeamStyle: 'Kiểu tia dữ liệu',
  beamLaser: 'Laser',
  beamNeon: 'Neon',
  beamOff: 'Tắt',
  tabSettingsGeneral: 'Hiển thị 3D',
  tabSettingsAudio: 'Âm thanh',
  tabSettingsSystem: 'Hệ thống',
  testSoundsLabel: 'Nghe thử hiệu ứng âm thanh',
  btnTestKey: 'Gõ phím',
  btnTestStream: 'Đường truyền',
  btnTestVoice: 'Giọng nói',
  btnTestError: 'Báo lỗi',
  settingResetDefaults: 'Khôi phục mặc định',
  voiceSampleMsg: 'Công việc kiểm tra hệ thống đã hoàn thành.',
  voiceTaskCompleted: (agent, task) => `${agent}: công việc ${task} đã hoàn thành.`,
  voiceTaskError: (agent, task) => `Cảnh báo từ ${agent}: công việc ${task} đang gặp lỗi.`,
  actionCoffeeBreak: 'Uống cà phê',
  actionRestroomBreak: 'Đi vệ sinh',
  restroomSign: 'WC',
  settingFullscreen: 'Toàn màn hình (F11)',
  settingScreenshot: 'Chụp ảnh Office 3D',
  settingRefreshNow: 'Làm mới dữ liệu ngay',
  settingUpdatesTitle: 'Cập nhật ứng dụng',
  settingAppVersion: (v) => `Phiên bản ${v}`,
  settingCheckUpdates: 'Kiểm tra cập nhật',
  settingCheckingUpdates: 'Đang kiểm tra…',
  settingUpdateAvailable: (v) => `Đã có phiên bản ${v}`,
  settingUpToDate: 'Bạn đang dùng phiên bản mới nhất',
  settingDownloadInstall: 'Tải và cài đặt',
  settingUpdateProgress: (percent) => `Đang tải… ${percent}%`,
  settingUpdateRestart: 'Khởi động lại để hoàn tất cập nhật…',
  settingUpdateError: (msg) => `Cập nhật thất bại: ${msg}`,
  updatePromptTitle: 'Có bản cập nhật mới',
  updatePromptBody: (version, currentVersion) =>
    `Phiên bản ${version} đã sẵn sàng — anh đang dùng ${currentVersion}. Cập nhật ngay để nhận bản sửa lỗi mới nhất?`,
  updatePromptNotes: 'Có gì mới',
  updatePromptLater: 'Để sau',
  updatePromptNow: 'Cập nhật ngay',
  diagTitle: 'Có lỗi khi chạy ứng dụng',
  diagSceneStuck: 'Văn phòng 3D không khởi động được',
  diagWebglFail: 'Cửa sổ này không có WebGL nên không thể dựng cảnh 3D.',
  diagNoErrors: 'Không bắt được thông báo lỗi — hãy sao chép báo cáo này để gửi hỗ trợ.',
  diagCopy: 'Sao chép chẩn đoán',
  diagCopied: 'Đã sao chép',
  diagClose: 'Đóng',
  allProjects: 'Tất cả dự án',
  newTaskBtn: 'Tạo mới',
  newModalTitle: 'Khởi chạy Agent / Tạo Task Kanban',
  newSessionTab: 'Phiên Agent mới',
  newKanbanTab: 'Task Kanban mới',
  fieldTitle: 'Tiêu đề task',
  fieldPrompt: 'Nội dung yêu cầu / Prompt',
  fieldProjectDir: 'Thư mục dự án (tùy chọn)',
  fieldModel: 'Model (tùy chọn)',
  fieldPriority: 'Độ ưu tiên',
  createTaskAction: 'Thêm vào Kanban',
  startSessionAction: 'Chạy Agent',
  terminalFocusTitle: 'Màn hình chi tiết nhân viên',
  copiedLabel: 'Đã copy',
  screenshotSavedMsg: (p) => `Đã lưu ảnh: ${p}`,

  agentsTitle: (shown, total) => `Nhân viên (${shown}/${total})`,
  hideIdle: 'Đang chạy',
  desksUnit: (n) => `${n} bàn`,
  tipHideIdle: 'Ẩn các bàn đang nghỉ trong phòng 3D',
  tipMaxDesks: 'Đổi số bàn tối đa (8 / 12 / 20)',
  searchAgents: 'Tìm tên, model, kênh...',
  filterAll: 'Tất cả',
  filterActive: 'Đang chạy',
  filterIdle: 'Chờ / Xong',
  noMatchingAgents: 'Không tìm thấy agent phù hợp.',

  statusThinking: 'Suy nghĩ',
  statusToolUse: 'Chạy Tool',
  statusWorking: 'Đang xử lý',
  statusCompleted: 'Hoàn tất',
  statusIdle: 'Đang chờ',

  tabFlow: 'Luồng',
  tabChat: 'Chat',
  tabTokens: 'Token',
  tabBoard: 'Task/Cron',
  tabLogs: 'Logs',
  tabProcs: 'Procs',
  chatPlaceholder: 'Nhắn cho Hermes (Enter gửi, Shift+Enter xuống dòng, kéo thả hoặc dán file)...',
  chatAttachFile: 'Đính kèm file hoặc ảnh',
  chatSend: 'Gửi',
  chatStop: 'Dừng',
  chatNewSession: 'Phiên Hermes mới',
  chatResuming: (name) => `Phiên: ${name}`,
  chatEmpty: 'Chưa có tin nhắn nào. Nhập nội dung hoặc đính kèm file để tiếp tục phiên này.',
  chatThinking: 'Hermes đang xử lý...',
  loadOlderMessages: (count) => `Tải thêm tin cũ (${count} tin)`,
  tipClearSelection: 'Bỏ chọn agent (Esc)',
  openWorkingDir: 'Mở thư mục làm việc',
  recentErrorAlert: 'CẢNH BÁO LỖI GẦN NHẤT',
  labelModel: 'Model',
  labelRoleChannel: 'Vai trò / Kênh',
  labelTokensInOut: 'Tokens (In / Out)',
  labelLastActivity: 'Hoạt động cuối',
  runningProcesses: 'Tiến trình đang chạy',
  viewStdout: 'Xem stdout',
  hideStdout: 'Ẩn stdout',
  openFolder: 'Mở folder',
  stopPid: 'Dừng PID',
  recentExecutionFlow: 'Luồng thực thi gần nhất',
  noStepsYet: 'Chưa ghi nhận bước thực thi chi tiết.',

  systemTotalTokens: 'TỔNG TOKENS HỆ THỐNG (THẬT)',
  zoom3dBoard: 'Zoom bảng 3D',
  last24h: '24h qua',
  totalSessionsTools: 'Tổng phiên / Lệnh',
  tokensByRecentAgent: 'TOKEN THEO AGENT GẦN NHẤT',
  modelDistribution: 'PHÂN BỔ THEO MODEL (STATE.DB)',
  noModelData: 'Chưa có dữ liệu model.',

  cronDispatch: (n) => `CRON DISPATCH (${n})`,
  zoomCronStation: 'Zoom trạm Cron',
  noCronJobs: 'Không có cron job nào.',
  kanbanTasks: (n) => `KANBAN.DB TASKS (${n})`,
  noKanbanTasks: 'Chưa có task trong kanban.db.',
  tipBoard: 'Tất cả board kanban theo project (B)',
  boardTitle: 'Board Kanban theo Project',
  boardSearch: 'Tìm theo id, tiêu đề, assignee...',
  boardFilterAll: 'Tất cả',
  boardFilterTodo: 'Cần làm',
  boardFilterActive: 'Đang chạy',
  boardFilterDone: 'Xong',
  boardNoResults: 'Không có card nào khớp.',
  boardLoadError: 'Không tải được board.',
  boardLoading: 'Đang tải board…',
  boardRetry: 'Thử lại',
  boardCards: (n) => `${n} card`,
  boardProjects: 'Project',
  boardColTodo: 'Cần làm',
  boardColRunning: 'Đang chạy',
  boardColBlocked: 'Blocked',
  boardColDone: 'Xong',
  boardEmptyColumn: 'Chưa có card.',

  noProcesses: 'Không có background process nào trong processes.json.',
  filterLogsPlaceholder: 'Lọc theo tool, session...',
  noMatchingErrors: 'Không có cảnh báo lỗi nào khớp bộ lọc.',
  noMatchingLogs: 'Không có log khớp bộ lọc.',

  statAgents: 'Nhân viên',
  statActive: 'Đang chạy',
  statKanban: 'Kanban',
  statCron: 'Cron',
  statTools: 'Tool calls',
  statTotalTokens: 'Tổng Tokens',
  shortcutsHint: 'Phím tắt: 1-5 Góc nhìn · B Board · R Xem lại · T Sáng/Tối · Space Tự xoay · H HUD · F11 Toàn màn hình · Esc Thoát',

  boardTelemetryTitle: 'HERMES OFFICE 3D // TOKEN & AGENT TELEMETRY (LIVE DB)',
  boardSystemTokens: 'TỔNG TOKENS TOÀN HỆ THỐNG (IN + OUT)',
  boardAgentTokens: 'PHÂN BỔ TOKEN THEO PHIÊN AGENT GẦN NHẤT',
  boardModelUsage: 'MODEL USAGE',
  boardTopAgents: 'TOP AGENT HOẠT ĐỘNG & TOOL CALLS',
  boardTokenTvTitle: 'TV TOKEN // SỬ DỤNG TRỰC TIẾP',
  boardKanbanTitle: (n) => `KANBAN.DB // LIVE TASKS (${n})`,
  boardCronTitle: (n) => `TRẠM CRON DISPATCH (${n} JOBS)`,
  boardNoCron: 'Không có cron job trong cron/jobs.json',
  screenReasoning: 'LLM REASONING',
  screenError: 'PHÁT HIỆN LỖI',
  screenCompleted: 'HOÀN TẤT TASK',
  screenStandby: 'SẴN SÀNG',
  screenLiveMetrics: 'CHỈ SỐ LIVE',
  screenAlertMetrics: 'CẢNH BÁO LỖI',
  screenRecentFlow: 'LUỒNG GẦN NHẤT',

  replayStamp: (time) => `XEM LẠI ${time}`,
  replayScrubber: 'Dòng thời gian xem lại — kéo chuột hoặc dùng ← → để nhảy 5 phút',
  replayAtTime: (time) => `Lúc ${time}`,
  replayPlay: 'Phát lại',
  replayPause: 'Tạm dừng',
  replaySpeedLabel: 'Tốc độ phát lại',
  replaySpeedTip: (speed) => `Phát lại nhanh gấp ${speed} lần`,
  replayLive: 'LIVE',
  replayLiveTip: 'Thoát xem lại, quay về dữ liệu trực tiếp',
  replayOpenTip: 'Xem lại 24 giờ qua (R)',
  replayUnavailable: 'Chưa tải được dữ liệu 24 giờ qua — vẫn đang ở luồng trực tiếp.',
  replayDigestSessions: 'Phiên',
  replayDigestTokens: 'Token',
  replayDigestCards: 'Card xong',
  replayDigestCron: 'Cron',
  replayDigestErrors: 'Lỗi',
};

export function getTranslations(lang: Language): Translations {
  return lang === 'vi' ? VI : EN;
}
