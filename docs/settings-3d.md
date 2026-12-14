# Settings 3D — nhóm cài đặt & tuỳ chọn sâu (t_067b7f59)

Tab **Hiển thị 3D** (`Settings → Display & 3D`) không còn là một trang dài. Nó có
thêm một hàng sub-tab (`role="tablist"` / `role="tab"` + `aria-selected`) chia làm
5 nhóm; mỗi nhóm cuộn độc lập nên không phải lướt cả trang.

| Nhóm | Nội dung |
|---|---|
| **Scene** (Cảnh & Môi trường) | Patrol Drone, cá cảnh + Token Wall TV (decor), Outdoor Weather (Clear/Rain), Day/Night Mode (Manual/Auto Clock), 3D Quality (Auto/High/Balanced/Lite = chất lượng bóng) |
| **Camera** | Follow-Cam, Auto-Focus Camera (công tắc tổng), Auto-Focus on Activity (Off/Errors/Tasks), Fly-To Speed, Auto-Focus Delay, Auto-Rotate Speed, Zoom Sensitivity, Max Downward Tilt |
| **Desks** (Bàn làm việc) | Max Workstations 8/12/20, Hide Idle Desks, Show Desk Monitors, Detail Level (Low/Medium/High), Speech Bubble Density (Low/Medium/High), All Agent Bubbles |
| **HUD** (HUD & Lớp phủ) | Show HUD Panels, 2D Radar Minimap, Perf Overlay, HUD Text Size, Glass Panel Opacity |
| **Effects** (Hiệu ứng cảnh) | Office Pets, Data Beam Style (Laser/Neon/Off), Celebration FX |

Notifications / Fullscreen / Bridge / Reset Defaults chuyển sang tab **System** —
không còn trộn với tuỳ chọn 3D. Mixer âm lượng vẫn nằm nguyên ở tab **Audio**.

## Tuỳ chọn sâu mới (lưu ở `hermes-office-3d:settings:v1`)

| Khoá | Mặc định | Khoảng | Nơi tiêu thụ thật |
|---|---|---|---|
| `cameraRotateSpeed` | 0.65 | 0.1 – 3 | `OrbitControls.autoRotateSpeed` (LabScene) |
| `cameraFocusSpeed` | 4.5 | 1 – 12 | gain lerp fly-to + follow-cam trong `CameraRig` (`cameraTransitionStep`) |
| `zoomSensitivity` | 1 | 0.2 – 2 | `OrbitControls.zoomSpeed` |
| `pitchLimit` | 80 | 30 – 89 (độ) | `OrbitControls.maxPolarAngle` (đổi sang radian) |
| `autoFocusEnabled` | true | bool | công tắc tổng → `useAutoFocusAgent({ mode: autoFocusEnabled ? autoFocusAgent : 'off' })` |
| `bubbleDensity` | medium | low/medium/high | `shouldShowBubble()` → `BubbleSprite.visible` (AgentCharacter) |
| `detailLevel` | high | low/medium/high | `detailBudget()` → shadow-map edge (512/1024/2048) + dpr budget trong `LabScene` |
| `showMonitors` | true | bool | `WorkstationDesk` bỏ/giữ cụm dual-monitor |
| `hudFontScale` | 1 | 0.85 – 1.25 | CSS var `--hud-font-scale` (`.app-shell`), mọi `font-size: calc(… * var(--hud-font-scale))` |
| `glassOpacity` | 100 | 30 – 100 (%) | CSS var `--glass-alpha` → `rgba(var(--panel-rgb), calc(var(--panel-alpha) * var(--glass-alpha)))` |

Migration: `loadLabSettings()` đọc các khoá cũ (`cameraZoomSpeed`, `cameraPitchLimit`),
trường mới thiếu thì nhận default, giá trị sai kiểu/ngoài khoảng bị clamp — cấu hình
đã lưu không mất. Test: `src/utils/settingsStorage.test.ts`, `src/utils/cameraSettings.test.ts`.

## Bằng chứng đo thật (Chrome CDP, dev :5180, 2026-12-14)

`window.__cameraDebug()` và `window.__sceneDebug` (cùng quy ước với
`window.__rendererStats`) đọc giá trị **sống** của OrbitControls/renderer:

| Kéo slider | autoRotateSpeed đọc từ controls | Vòng quay đo được (azimuth/giây) |
|---|---|---|
| 0.25 | 0.25 | 3.00 °/s |
| 1.00 | 1.00 | 11.92 °/s |
| 2.50 | 2.50 | 29.87 °/s |

Các giá trị khác: `zoomSensitivity=0.3 → controls.zoomSpeed 0.3`; `pitchLimit=45 →
maxPolarAngle 45°`; `cameraFocusSpeed=11 → focusSpeed 11`; `detailLevel=low →
shadowMapSize 512, dpr [1,1]`, `high → 2048, [1,2]`; `hudFontScale 1.25 → chữ agent
card 12.5px → 15.625px`; `glassOpacity 40 → panel rgba(9,14,28,0.8) → rgba(9,14,28,0.32)`;
`showMonitors off` → màn hình biến mất (xem cặp ảnh close-up).

Ảnh chụp từng nhóm: `docs/media/settings-3d/*.png` (scene, camera, desks, hud,
effects, system, camera-rotate 0.25/1.0/2.5, monitors off/on + close-up).
