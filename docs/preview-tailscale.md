# Preview Hermes Office 3D qua Tailscale

Bản web (và app Android) không đọc được `~/.hermes` vì chúng chạy ngoài tiến trình desktop.
App desktop vì vậy mở một **telemetry bridge** HTTP nội bộ, còn frontend tự chọn nguồn dữ liệu:

| Nguồn | Khi nào | Có gì |
| --- | --- | --- |
| Tauri (`invoke`/event) | Chạy app desktop | Telemetry thật, chat/terminal chạy được |
| Bridge (`/api/snapshot`, `/api/stream`) | Browser/Android gọi được bridge | Telemetry thật, chỉ đọc |
| Demo feed | Không probe được bridge | Dữ liệu mô phỏng, tự nhích token |

## 1. Chạy app desktop (bật bridge)

```bash
cd D:/Freelance-Jobs/hermes-labs
npx tauri build --debug --no-bundle      # hoặc dùng bản release
./src-tauri/target/debug/hermes-office-3d.exe
```

Log khi khởi động: `[bridge] telemetry available at http://127.0.0.1:4789/api/snapshot`.

Biến môi trường:

- `HERMES_OFFICE_3D_BRIDGE_PORT` — mặc định `4789`, đặt `0` để tắt bridge.
- `HERMES_OFFICE_3D_BRIDGE_HOST` — mặc định `127.0.0.1`; đặt `0.0.0.0` nếu muốn gọi trực tiếp qua LAN/Tailscale IP (khi đó cần mở firewall).
- `HERMES_OFFICE_3D_BRIDGE_URL` — đổi target proxy của Vite khi build/preview.

## 2. Serve bản web + proxy /api

```bash
npm run build
npm run preview:lan        # 0.0.0.0:4173, proxy /api -> 127.0.0.1:4789
tailscale serve --bg 4173  # https://may-cong-ty-iit.tail30ae8f.ts.net/
```

`tailscale serve` chỉ proxy tới `127.0.0.1` nên **không cần mở firewall**; chứng chỉ HTTPS do
Tailscale cấp nên điện thoại mở là chạy (WebView/Chrome không chặn mixed content).

Kiểm nhanh:

```bash
curl -s https://may-cong-ty-iit.tail30ae8f.ts.net/api/health   # {"ok":true,...}
curl -s https://may-cong-ty-iit.tail30ae8f.ts.net/api/snapshot | head -c 200
tailscale serve status
```

Tắt: `tailscale serve --bg off` (hoặc `tailscale serve reset`).

## 3. Chọn bridge trong UI

Badge trên thanh tiêu đề hiện `BRIDGE LIVE` / `BRIDGE · POLL` / `DEMO DATA`.
Trong **Settings → Telemetry bridge** có ô nhập URL: nhập `https://may-cong-ty-iit.tail30ae8f.ts.net`
hoặc `http://100.67.145.45:4789` (khi bridge bind `0.0.0.0`), bấm **Connect**.
URL được lưu ở `localStorage['hermes-office-3d:bridge-url']`; có thể override tạm bằng `?bridge=<url>`.
Bản build production dùng `VITE_BRIDGE_URL` trong `.env.production` làm mặc định.

## 4. APK Android

```bash
npx tauri android init --ci         # lần đầu, cần ANDROID_HOME + NDK_HOME
npx tauri android build --debug --apk --target x86_64    # emulator
npx tauri android build --debug --apk --target aarch64   # máy thật
```

APK là client: cần app desktop + bridge đang chạy (qua Tailscale). Nếu không tới được bridge
app rơi về demo feed. Chỉ cài lên emulator khi kiểm thử; không cài lên máy thật của anh Luân
trừ khi được yêu cầu.

- APK universal rất lớn (~280 MB) nên dùng `--split-per-abi` (x86_64 ~139 MB, arm64 tương tự).
- Emulator không có MagicDNS: `may-cong-ty-iit.tail30ae8f.ts.net` **không resolve** trong guest.
  Kiểm chứng bằng `adb -s emulator-5554 reverse tcp:4789 tcp:4789` rồi build với
  `VITE_BRIDGE_URL=http://127.0.0.1:4789` (env của shell thắng `.env.production`); bản debug bật
  `usesCleartextTraffic` nên HTTP localhost chạy được.
- Trên app, badge `BRIDGE LIVE` = đang đọc bridge; `DEMO DATA` = không tới được bridge.

## Ghi chú kỹ thuật

- Bridge là TCP server thuần `std` trong `src-tauri/src/bridge.rs`, dùng lại `collect_snapshot`.
- Toàn bộ API tray/main-window được `#[cfg(desktop)]` để target Android compile được.
- Frontend: `src/utils/snapshotSource.ts` (chọn nguồn, SSE + polling fallback) và
  `src/utils/demoSnapshot.ts` (dữ liệu mô phỏng).
- Màn hẹp (<900px) bật `compact`: HUD xếp dọc, mặc định ẩn để thấy phòng 3D, chất lượng render
  `lite` (tắt shadow, dpr 1) cho GPU điện thoại.
