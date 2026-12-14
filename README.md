<div align="center">

<img src="docs/media/logo.png" alt="Hermes Office 3D Logo" width="128" />

# HERMES OFFICE 3D

**Interactive 3D Multi-Agent Observatory, Live Telemetry Hub & Session Cockpit for [Hermes Agent](https://github.com/NousResearch/hermes-agent)**

[![Tauri v2](https://img.shields.io/badge/Tauri-v2-FFC131?style=flat-square&logo=tauri&logoColor=111)](https://v2.tauri.app/)
[![React 18](https://img.shields.io/badge/React-18-61DAFB?style=flat-square&logo=react&logoColor=111)](https://react.dev/)
[![Three.js](https://img.shields.io/badge/Three.js-R3F-000000?style=flat-square&logo=threedotjs&logoColor=white)](https://threejs.org/)
[![Rust](https://img.shields.io/badge/Backend-Rust%20%2B%20SQLite-DEA584?style=flat-square&logo=rust&logoColor=111)](https://www.rust-lang.org/)
[![Platforms](https://img.shields.io/badge/Platforms-Windows%20%7C%20Web%20%7C%20Android-0EA5E9?style=flat-square)]()
[![Live demo](https://img.shields.io/badge/live%20demo-try%20in%20browser-0ea5e9?style=flat-square)](https://luantran-working.github.io/hermes-office-3D/)
[![Release](https://github.com/luantran-working/hermes-office-3D/actions/workflows/release.yml/badge.svg)](https://github.com/luantran-working/hermes-office-3D/actions/workflows/release.yml)
[![Release](https://img.shields.io/github/v/release/luantran-working/hermes-office-3D?style=flat-square&label=download&color=22c55e)](https://github.com/luantran-working/hermes-office-3D/releases/latest)

[🌐 Live demo in browser](https://luantran-working.github.io/hermes-office-3D/) · [🎬 Video Preview](#preview) · [📸 Screenshots](#screenshots) · [🇺🇸 English Docs](#english) · [🇻🇳 Tài liệu Tiếng Việt](#tieng-viet)

</div>

---

<a id="preview"></a>

## 🎬 Live App Preview

> Captured directly from **Hermes Office 3D** running in real time (`Dark/Night Shift` → `Gateway Core` → `3D Token Wallboard` → `Daytime Panorama` + `2D Radar Minimap`).

<div align="center">
  <img src="docs/media/preview.gif" alt="Hermes Office 3D Live Preview" width="900" />
</div>

- 🎥 **Full HD MP4 Recording (1280×800, H.264)**: [docs/media/preview.mp4](docs/media/preview.mp4)

---

<a id="screenshots"></a>

## 📸 Screenshots

| Dark Night Observatory & Full HUD | Daytime Landscape & Vietnamese HUD |
| :---: | :---: |
| ![Overview Dark](docs/media/overview-dark.png) | ![Overview Light VI](docs/media/overview-light-vi.png) |
| **3D Gateway Core Close-Up** | **Workstation Focus & Token Telemetry** |
| ![Gateway Core](docs/media/core-closeup.png) | ![Workstation Focus](docs/media/workstation-focus.png) |

<div align="center">
  <img src="docs/media/settings-dialog.png" alt="Hermes Office 3D Settings Dialog" width="760" />
  <br />
  <sub><em>Tabbed 3D Display, Audio/Voice Mixer, System Bridge & OS Notification Settings</em></sub>
</div>

<div align="center">
  <img src="docs/media/replay-24h-en.png" alt="Replay 24h timeline rebuilding the office at 12:30" width="880" />
  <br />
  <sub><em>Replay 24h — drag the timeline to rebuild the office at any past minute (with shift digest)</em></sub>
</div>

---

<a id="english"></a>

## 🇺🇸 English Documentation

### What is Hermes Office 3D?

**Hermes Office 3D** transforms your local Hermes Agent runtime (`~/.hermes` / `%LOCALAPPDATA%\hermes`) into a living 3D workspace. Instead of tailing raw JSON logs across scattered terminals, you see every active agent, delegated child session, cron job, Kanban card, background process, token stream, and system resource inside one real-time 3D command center — with built-in session chat to continue work directly from the UI.

### Key Features

- **Living 3D Office Environment**
  - **Hermes Gateway Reactor Core**: Animated wireframe/plasma orbital core connected to server racks, dispatching glowing data beam pulses to working workstations.
  - **Detailed Workstations (8 / 12 / 20 Desks)**: Dual live canvas-textured monitors (stdout/code stream + activity histogram), RGB mechanical keyboards, headphones stands, coffee mugs, status halo rings, and agent speech bubbles.
  - **Autonomous Agent & Pet Navigation**: Agents smoothly walk along collision-free aisles between desks, the coffee bar, and the restroom; a Chihuahua/Shiba dog and an office tabby cat patrol the hallways alongside a hovering security drone.
  - **Dynamic Day/Night & Outdoor Weather**: Supports manual Light/Dark switching (`T`) or real-clock day/night cycle (`Auto Clock`), animated rain particles, glass panoramic windows, exterior trees, and glowing night street lamps.
- **Live Wallboards & 2D Radar Minimap**
  - **In-Scene 3D Boards**: Interactive Telemetry Token Wallboard, Kanban 3D Board, and Cron Dispatch Station inside the 3D scene (`3`, `4`, `5` shortcuts or click directly in 3D).
  - **Toggleable 2D Radar Minimap (`M`)**: Real-time top-down radar showing workstation states, moving agents & pets, active camera FOV cone, and one-click spatial teleport.
- **Replay 24h & Shift Digest**
  - **Time-travel Scrubber (`R`)**: Drag the timeline under the HUD to rebuild the entire office — desks, roster, statuses, token counter, Kanban cards, cron state and error feed — exactly as it looked at any minute of the last 24 hours, reconstructed on demand from `state.db`, `kanban.db`, `cron/jobs.json` and the agent/error logs.
  - **Playback `1×` / `8×` / `32×` + `LIVE`**: Play the day back at speed (or step the playhead with `←` / `→` = 5 min, `Shift + ←` / `→` = 1 min), then hit `LIVE` to snap back to the real feed. The 24h sparkline draws per-minute messages, tool calls, errors and active sessions with ticks for session start/end, cards done and cron runs.
  - **Shift Digest**: Session count, tokens, cards completed, cron runs and errors for the replayed window. Notifications, audio, celebrations and camera auto-focus always stay on the live feed, so replaying never fires false alerts.
  - **Bridge endpoints**: `GET /api/timeline?hours=24` and `GET /api/snapshot?at=<unix>` expose the same reconstruction to web/mobile clients; demo mode synthesises a full 24h timeline so the standalone web build replays too.
- **Session Cockpit, Chat & Terminal Focus**
  - **Agent Roster & Search**: Filter by status (`All`, `Active`, `Idle / Done`), project workspace, or free-text search (`name`, `model`, `channel`).
  - **Interactive Session Chat (`Chat` tab)**: Continue any existing session or launch a new Hermes CLI run with file/image drag-and-drop & clipboard paste attachments, streamed Markdown tool outputs, and cancel support.
  - **Workstation Terminal Modal & Quick Reply**: Inspect live `stdout`, process PID controls (`Kill PID`), and send follow-up Quick Replies synced both locally in Tauri and remotely over the HTTP Bridge.
  - **Delegation Tree, Kanban/Cron & Markdown Export**: Visualize multi-agent parent→child delegation trees (`Tree`), trigger or pause cron jobs, create/move/delete `kanban.db` cards, and export full session reports to `.md`.
- **Telemetry, Audio Engine & Native Notifications**
  - **Live Metrics**: Real-time token counter (`+tok/s` sparkline), input/output/cache breakdown, estimated API spend, and Host CPU / Physical RAM telemetry.
  - **Procedural WebAudio + English TTS**: Synthesized mechanical keystrokes, data stream chirps, completion/error chimes, Day/Night core ambience, and multi-voice English speech announcements across all channels with individual volume sliders.
  - **Native OS Notifications & System Tray**: Integrated `tauri-plugin-notification` alerts for completed tasks, errors, cron triggers, and Kanban completions on Windows & Android (with Web Notification API fallback), plus Windows system tray tooltip & show/hide menu.
- **Three Runtime Modes (`src-tauri` + Web + Android)**
  - **Desktop (Tauri Native)**: Reads `~/.hermes` (`state.db`, `kanban.db`, `cron/jobs.json`, `processes.json`, `sessions/*.jsonl`, gateway state) every 400 ms and exposes a local HTTP/SSE remote-control bridge on `127.0.0.1:4789`.
  - **Web / Tailscale Preview (`Bridge Mode`)**: Connect any browser (or Tailscale HTTPS origin) via `?bridge=`, `/api` Vite proxy, or `Settings → System` with optional `X-Hermes-Token` authentication for both live telemetry and remote chat/cron/Kanban actions.
  - **Demo Mode**: Automatically falls back to an animated synthetic 3D workspace (`DEMO DATA`) when running standalone without a local Hermes installation.

### Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `1` – `5` | Camera presets: **Overview**, **Top**, **Core**, **Tokens**, **Cron** |
| `Space` | Toggle camera auto-orbit |
| `T` | Toggle Light / Dark theme (switches to Manual mode) |
| `H` | Show / hide side HUD panels |
| `R` | Toggle **Replay 24h** (time-travel scrubber for the last 24 hours) |
| `M` | Show / hide 2D Radar Minimap |
| `Ctrl + K` / `Cmd + K` | Open Command Palette |
| `F11` | Toggle Fullscreen (Desktop & Web) |
| `Esc` | Close active modal / reset selection to Overview |

### Tech Stack & Structure

```text
hermes-office-3d (repo)
├── src/
│   ├── App.tsx                       # App state, 400ms telemetry loop, shortcuts & notifications
│   ├── components/
│   │   ├── hud/                      # TopBar, BottomBar, SettingsModal, AgentRosterPanel,
│   │   │                             # InspectorAndStreamPanel, SessionChatPanel,
│   │   │                             # TerminalFocusModal, CommandPaletteModal, Minimap2D, LaunchWorkModal
│   │   └── three/                    # LabScene, LabEnvironment, OutdoorEnvironment,
│   │                                 # WorkstationDesk, AgentCharacter, DataFlowBeams, LabPets
│   ├── hooks/                        # useLiveTokenCounter, useSnapshotFeed, useReplayMode
│   ├── types/                        # TypeScript interfaces matching Rust snapshots
│   └── utils/                        # snapshotSource, hermesApi, notifications, soundEffects,
│                                     # voiceLines, i18n, labLayout, screenTextures, settingsStorage,
│                                     # replay (24h playback controller + demo timeline)
├── src-tauri/
│   ├── src/
│   │   ├── lib.rs                    # Tauri builder, tray menu, notification plugin, commands
│   │   ├── hermes.rs                 # SQLite/JSONL/process readers & Hermes CLI runner
│   │   ├── replay.rs                 # Point-in-time snapshot rebuild + 24h timeline/digest
│   │   └── bridge.rs                 # HTTP/SSE telemetry & remote-control server (:4789)
│   ├── capabilities/default.json     # Tauri v2 window & notification permissions
│   └── tauri.conf.json               # App window, bundle & product config
└── docs/
    ├── media/                        # Live captured screenshots & video previews
    ├── replay-24h.md                 # Replay 24h data contract (Rust <-> frontend)
    └── preview-tailscale.md          # LAN / Tailscale & Android emulator guide
```

### Quick Start & Build

**Prerequisites**: Node.js 18+, Rust toolchain (for desktop/Android builds), and optionally local Hermes Agent (`~/.hermes`).

```bash
# 1. Install dependencies
npm install

# 2. Run Web UI standalone (auto-connects to Bridge if running, else Demo Mode)
npm run dev

# 3. Run Desktop App in development mode (Windows / Tauri)
npx tauri dev

# 4. Type-check & build frontend production bundle
npm run build

# 5. Run Rust backend unit tests
cargo test --manifest-path src-tauri/Cargo.toml

# 6. Build Desktop installer
npx tauri build

# 7. Build Android APK (after `npx tauri android init --ci` & Android SDK/NDK setup)
npx tauri android build --debug --apk --target aarch64
```

**Environment Variables (Optional)**

- `HERMES_OFFICE_3D_BRIDGE_PORT` — Bridge port (default `4789`, set `0` to disable)
- `HERMES_OFFICE_3D_BRIDGE_HOST` — Bind address (default `127.0.0.1`)
- `HERMES_OFFICE_3D_BRIDGE_TOKEN` — Auth token required in `X-Hermes-Token` for remote control
- `HERMES_OFFICE_3D_BRIDGE_URL` / `VITE_BRIDGE_URL` — Vite proxy target / client default bridge URL

The legacy `HERMES_LABS_*` names are still accepted as a fallback.

See [docs/preview-tailscale.md](docs/preview-tailscale.md) for Tailscale HTTPS serving and Android setup notes.

**Mini-tray**: closing the window keeps the app running in the system tray (click the tray icon to reopen, *Quit* in the tray menu to exit for real). Relaunching the exe restores the existing window instead of starting a second copy.

> **Auto-update**: desktop builds check GitHub Releases on launch; open **Settings → System → Application Updates** to check, download and install a signed update in place. Each release ships `latest.json` + a `.sig` produced with the maintainer's minisign key.
>
> **Config files**: real env files (`.env`, `.env.local`, `.env.production`) are gitignored. Copy [`.env.example`](.env.example) → `.env.local` and set `VITE_BRIDGE_URL` only if you want to point the app at your own bridge. Never commit a private bridge hostname or token.

---

<a id="tieng-viet"></a>

## 🇻🇳 Tài liệu Tiếng Việt

### Giới thiệu Hermes Office 3D

**Hermes Office 3D** biến hệ thống **Hermes Agent** cục bộ (`~/.hermes` hoặc `%LOCALAPPDATA%\hermes`) thành một văn phòng 3D sống động theo thời gian thực. Thay vì phải mở nhiều cửa sổ terminal để soi log hay SQLite, bạn có thể quan sát trực quan toàn bộ nhân viên AI, luồng xử lý, cron job, bảng Kanban, tiến trình chạy nền, tốc độ token và tài nguyên máy — đồng thời chat tiếp phiên làm việc hoặc điều khiển từ xa qua Web/Mobile.

### Tính năng nổi bật

- **Văn phòng 3D trực quan & sinh động**
  - **Lò phản ứng Hermes Gateway Core**: Lõi năng lượng đa vòng quay phát tia dữ liệu trực tiếp tới từng bàn làm việc đang hoạt động.
  - **Bàn làm việc chi tiết (tùy chọn 8 / 12 / 20 bàn)**: Màn hình kép hiển thị terminal & biểu đồ live, bàn phím cơ RGB, tai nghe, cốc cà phê, vòng sáng trạng thái và bong bóng thoại.
  - **Di chuyển thông minh & Pet văn phòng**: Nhân viên tự động di chuyển mượt qua hành lang trống (không xuyên vật thể) để giải lao uống cà phê hoặc đi vệ sinh; kèm Mèo & Chó đi tuần tra và Drone bay giám sát.
  - **Cảnh quan Ngày / Đêm & Thời tiết ngoài sân**: Hỗ trợ chuyển thủ công hoặc tự động theo giờ thực (`Theo giờ thật`), kính nhìn ra sân vườn cây xanh, đèn đường ban đêm và hiệu ứng mưa nhẹ.
- **Bảng hiển thị 3D & Bản đồ Radar 2D**
  - **Bảng 3D trong phòng**: Bảng Token Telemetry, bảng Kanban 3D và trạm Cron Dispatch tương tác trực tiếp bằng chuột hoặc phím tắt.
  - **Minimap Radar 2D (`M`)**: Theo dõi vị trí nhân viên/pet đang di chuyển, góc nhìn camera hiện tại và click để nhảy góc camera tức thì.
- **Xem lại 24h (Replay) & Digest ca làm việc**
  - **Thanh thời gian tua lại (`R`)**: Kéo timeline ngay dưới HUD để dựng lại toàn bộ văn phòng — bàn làm việc, danh sách nhân viên, trạng thái, bộ đếm token, card Kanban, cron và danh sách lỗi — đúng như tại bất kỳ phút nào trong 24 giờ qua, dựng lại theo yêu cầu từ `state.db`, `kanban.db`, `cron/jobs.json` cùng log agent/error.
  - **Phát lại `1×` / `8×` / `32×` + `LIVE`**: Phát lại cả ngày với tốc độ tùy chọn (hoặc nhảy từng mốc bằng `←` / `→` = 5 phút, `Shift + ←` / `→` = 1 phút), bấm `LIVE` để quay về dữ liệu trực tiếp. Biểu đồ 24h vẽ số message / tool call / lỗi / session hoạt động theo từng phút, kèm vạch mốc session bắt đầu–kết thúc, card xong và cron chạy.
  - **Digest ca làm việc**: Số phiên, token, card hoàn thành, số lần cron chạy và số lỗi trong khoảng đang xem. Thông báo, âm thanh, hiệu ứng chúc mừng và camera tự focus luôn bám luồng trực tiếp nên xem lại không bao giờ bắn cảnh báo giả.
  - **Endpoint Bridge**: `GET /api/timeline?hours=24` và `GET /api/snapshot?at=<unix>` cho phép bản web/điện thoại dựng lại y hệt; Demo Mode tự sinh timeline 24h nên bản web độc lập vẫn xem lại được.
- **Quản lý phiên, Chat & Điều khiển từ xa**
  - **Danh sách nhân viên & Bộ lọc**: Lọc theo trạng thái (`Tất cả`, `Đang chạy`, `Chờ / Xong`), dự án hoặc tìm kiếm theo tên/model/kênh.
  - **Chat tiếp phiên làm việc (`Chat`)**: Nhắn tiếp vào session sẵn có hoặc khởi chạy agent mới, hỗ trợ kéo thả / dán file & ảnh, xem Markdown stream và nút dừng (`Stop`).
  - **Focus Terminal & Quick Reply**: Xem log `stdout` live, tắt tiến trình qua PID (`Kill PID`) và gửi phản hồi nhanh đồng bộ cả trên Desktop lẫn qua HTTP Bridge.
  - **Delegation Tree, Kanban/Cron & Xuất báo cáo `.md`**: Xem cây phân cấp agent cha–con (`Tree`), chạy thử hoặc bật/tắt Cron job, quản lý task trong `kanban.db` và xuất báo cáo Markdown chi tiết cho từng phiên.
- **Telemetry, Âm thanh & Thông báo Native**
  - **Chỉ số Realtime**: Bộ đếm token trực tiếp (`+tok/s`), ước tính chi phí API, phân bổ model (`state.db`), kèm chỉ số **CPU / RAM** của máy chủ.
  - **Hệ thống âm thanh WebAudio + Giọng nói tiếng Anh (TTS)**: Tiếng gõ phím cơ, âm đường truyền, âm báo lỗi/hoàn thành, âm nền ngày/đêm và giọng nói thông báo tiếng Anh cho toàn bộ sự kiện với thanh chỉnh âm lượng riêng từng kênh trong Settings.
  - **Native OS Notification & System Tray**: Sử dụng `tauri-plugin-notification` để bắn thông báo hệ điều hành thật trên Desktop (Windows) & Android (tự fallback sang Web Notification trên trình duyệt), kèm khay hệ thống (Tray) hiển thị số agent đang chạy/lỗi.
- **3 Chế độ vận hành linh hoạt**
  - **Desktop (Tauri Native)**: Đọc trực tiếp `~/.hermes` mỗi 400 ms và mở HTTP/SSE Bridge tại `127.0.0.1:4789`.
  - **Web / Tailscale (`Bridge Mode`)**: Mở trên trình duyệt hoặc điện thoại qua LAN/Tailscale, hỗ trợ nhập URL Bridge + Token xác thực trong **Cài đặt → Hệ thống**.
  - **Demo Mode (`DEMO DATA`)**: Tự động chạy dữ liệu mô phỏng đầy đủ tính năng khi mở bản Web độc lập.

### Phím tắt nhanh

| Phím tắt | Chức năng |
| :--- | :--- |
| `1` – `5` | Chuyển góc nhìn: **Toàn cảnh**, **Mặt bằng**, **Core**, **Token 3D**, **Cron 3D** |
| `Space` | Bật / tắt tự động xoay camera |
| `T` | Đổi giao diện Sáng / Tối |
| `H` | Ẩn / hiện 2 bảng điều khiển bên |
| `R` | Bật / tắt **Xem lại 24h** (tua lại văn phòng theo thời gian) |
| `M` | Bật / tắt bản đồ Radar 2D |
| `Ctrl + K` / `Cmd + K` | Mở bảng tìm kiếm nhanh (Command Palette) |
| `F11` | Bật / tắt toàn màn hình |
| `Esc` | Đóng hộp thoại hiện tại hoặc quay về Toàn cảnh |

### Cài đặt & Chạy dự án

```bash
# Cài package
npm install

# Chạy bản Web (tự kết nối Bridge nếu có, hoặc dùng Demo Mode)
npm run dev

# Chạy app Desktop Windows (Tauri dev)
npx tauri dev

# Build frontend & kiểm tra TypeScript
npm run build

# Chạy unit test Rust backend
cargo test --manifest-path src-tauri/Cargo.toml

# Đóng gói bản Desktop
npx tauri build

# Build APK Android (sau khi cấu hình Android SDK/NDK và `npx tauri android init --ci`)
npx tauri android build --debug --apk --target aarch64
```

Xem thêm hướng dẫn kết nối qua Tailscale HTTPS và chạy APK Android tại [docs/preview-tailscale.md](docs/preview-tailscale.md).

---

## 🚀 Releasing

Releases are built and signed in CI (`.github/workflows/release.yml`, `tauri-apps/tauri-action`):

```bash
npm version 0.2.0 --no-git-tag-version   # bump package.json/package-lock.json
# also bump src-tauri/tauri.conf.json + src-tauri/Cargo.toml to the same version
git commit -am "chore(release): 0.2.0"
git tag -a v0.2.0 -m "Hermes Office 3D v0.2.0"
git push origin master --tags
```

The workflow builds the NSIS installer on `windows-latest`, signs it with the updater key
(`TAURI_SIGNING_PRIVATE_KEY*` secrets), publishes the GitHub Release and regenerates
`latest.json` — which is exactly what installed apps read for auto-update. Run the workflow
manually (`workflow_dispatch`) to produce signed installers without publishing.

## 📄 License

Released under the [MIT License](LICENSE) © 2026 Luân Trần ([luantran-working](https://github.com/luantran-working)).

Built for [Hermes Agent](https://github.com/NousResearch/hermes-agent) — not affiliated with or endorsed by Nous Research. "Hermes" refers to the agent runtime this app visualises.

