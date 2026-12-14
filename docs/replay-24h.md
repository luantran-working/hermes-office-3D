# Replay 24h — contract (card `t_fe0f318b`)

Mục tiêu: dựng lại văn phòng 3D tại thời điểm bất kỳ trong 24h qua từ `state.db` + log,
kèm timeline (sparkline hoạt động) và digest "ca làm việc".

Nguồn dữ liệu: `~/.hermes/state.db` (`sessions`, `messages`), `kanban.db` (`tasks`),
`cron.json`/`agent.log`/`error.log` qua các hàm sẵn có trong `src-tauri/src/hermes.rs`.

## Rust — `src-tauri/src/replay.rs`

```rust
pub struct ReplayMinute {
    pub ts: f64,            // unix secs, đầu phút
    pub messages: i64,
    pub tool_calls: i64,
    pub errors: i64,
    pub active_sessions: i64,
    pub tokens: i64,        // delta token ước tính trong phút (prorate theo session)
}

pub struct ReplayMarker {
    pub ts: f64,
    pub kind: String,       // "session_start" | "session_end" | "card_done" | "card_started" | "cron_run" | "error"
    pub label: String,
    pub session_id: Option<String>,
}

pub struct ReplaySessionSpan {
    pub id: String,
    pub name: String,
    pub model: String,
    pub project_name: Option<String>,
    pub started_at: f64,
    pub last_activity_at: f64,
    pub ended_at: Option<f64>,
    pub messages: i64,
    pub tool_calls: i64,
    pub tokens: i64,
}

pub struct ReplayDigest {
    pub sessions: i64,
    pub active_minutes: i64,   // số phút có hoạt động
    pub messages: i64,
    pub tool_calls: i64,
    pub tokens: i64,
    pub cards_done: i64,
    pub cron_runs: i64,
    pub errors: i64,
    pub busiest_minute_ts: f64,
}

pub struct LabTimeline {
    pub from_ts: f64,
    pub to_ts: f64,
    pub minutes: Vec<ReplayMinute>,   // đủ mọi phút trong [from,to], phút trống = 0
    pub markers: Vec<ReplayMarker>,   // <= 400 marker, mới nhất giữ lại
    pub sessions: Vec<ReplaySessionSpan>,
    pub digest: ReplayDigest,
}
```

Command (đăng ký trong `lib.rs::generate_handler!`):

- `get_lab_timeline(hours: Option<f64>) -> LabTimeline` — mặc định 24h, clamp 1..=72.
- `get_lab_snapshot_at(at: f64, max_desks: Option<usize>) -> LabSnapshot` — tái dựng snapshot.

Bridge (`bridge.rs`): thêm `GET /api/timeline?hours=24` trả `LabTimeline`,
`GET /api/snapshot?at=<unix>` trả snapshot tái dựng (cùng shape với `/api/snapshot`).

### Luật tái dựng `snapshot_at(at)`

- **Sessions**: `hidden=0`, `started_at <= at`, `(ended_at IS NULL OR ended_at >= at)`,
  có `message_count > 0` hoặc có message trước `at`. Sắp theo `last_activity_at DESC`, lấy `max_desks`.
- **Đếm theo thời điểm**: messages/tool_calls của session = `COUNT(*)` trong `messages`
  với `timestamp <= at`. Token prorate: `round(tokens_total * msgs<=at / max(message_count,1))`.
- **Status**: `ended_at <= at` → `completed`; có message trong `[at-120, at]` → `tool_use`
  nếu message cuối là `tool` hoặc `finish_reason = tool_calls`, ngược lại `working`;
  không có → `idle`. Không bao giờ trả `thinking` cho quá khứ.
- **has_active_lease** = false, **active_processes** = rỗng (không tái dựng được, đừng bịa).
- **kanban_tasks**: bỏ task `created_at > at`; status suy ra: `completed_at <= at` → `done`,
  `started_at <= at` → `in_progress`, còn lại `todo` (giữ nguyên status gốc nếu không có mốc).
- **cron_jobs**: giữ metadata; `last_run_at` chỉ giữ nếu `<= at`, `next_run_at` = null khi replay.
- **errors / events**: chỉ giữ bản ghi `timestamp <= at`, tối đa 40, mới nhất cuối.
- **gateway**: `running` = có session hoạt động trong 5 phút trước `at`, `pid` = null,
  `active_agents` = số agent status active.
- **stats**: cộng dồn từ sessions có `last_activity_at <= at`; `today_tokens` =
  token trong 24h trước `at`; `in_flight_tokens` = 0; `model_breakdown` tính lại trong cửa sổ.
- **host_metrics** = None. **collected_at** = `at`. `collect_ms` = thời gian dựng thật.

### Test bắt buộc (Rust)

Test dựng `state.db` tạm (rusqlite in-memory hoặc file temp) với 3 session:
chưa bắt đầu tại T (không xuất hiện), đang chạy tại T (`working`), kết thúc trước T (`completed`);
một task kanban tạo sau T (bị loại) và một task done trước T (status `done`).

## Frontend

`src/types/hermes.ts`: thêm 5 interface trên (camel-free, snake_case đúng như Rust).

- `src/hooks/useReplayMode.ts`
  - state: `active`, `at` (unix secs), `playing`, `speed` (1|8|32), `timeline`, `replaySnapshot`.
  - `open(at?)` / `close()` / `seek(at)` / `togglePlay()` / `setSpeed(n)`.
  - `open()` nạp timeline qua `invoke('get_lab_timeline', { hours: 24 })`
    (bridge: `GET /api/timeline`), mặc định đứng ở "now - 10 phút".
  - Khi `at` đổi: debounce 150 ms rồi `invoke('get_lab_snapshot_at', { at, maxDesks })`
    (bridge: `/api/snapshot?at=`); giữ snapshot cũ trong lúc chờ, bỏ response đến trễ (request id).
  - `playing` + `speed`: timer 500 ms, nhảy `at += 0.5 * speed` (32x ≈ 16 s/phút), dừng ở "now".
- `src/components/hud/ReplayBar.tsx`
  - Canvas ~84px: area chart hoạt động theo phút cho cả 24h (1 điểm/phút), vạch marker,
    playhead kéo được (chuột + cảm ứng), nhãn giờ ở 0h/6h/12h/18h/24h.
  - Nút: Play/Pause, tốc độ 1x/8x/32x, `LIVE` (đóng replay), nhãn "REPLAY HH:mm".
  - Digest chips: session, token, card done, cron, lỗi.
  - A11y: playhead là `role="slider"` có `aria-valuemin/max/now/text`, điều khiển bằng ←/→
    (5 phút) và Shift+←/→ (1 phút), nút có `aria-label`; không dùng div clickable.
- `src/App.tsx`
  - `const liveSnapshot = ...` từ `useSnapshotFeed`; `const snapshot = replay.active && replay.snapshot ? ... : liveSnapshot`.
  - Mọi hook thông báo/âm thanh/celebration phải nhận `liveSnapshot`, không nhận replay.
  - `R` mở/đóng replay (không khi đang gõ input); render `ReplayBar` ngay trên `BottomBar`.
- Demo mode: `buildDemoTimeline()` trong `src/utils/demoSnapshot.ts` sinh 24h bucket +
  marker + digest giả để bản web chạy được; `snapshotAt` demo = suy từ demo snapshot hiện có.
- i18n: mọi chuỗi mới vào `src/utils/i18n.ts` (vi + en), không hardcode.

## Nghiệm thu

`npm run build`, `npm test`, `npm run lint`, `cargo test --manifest-path src-tauri/Cargo.toml`
đều pass; kéo playhead văn phòng/roster/token counter đổi theo mốc; `LIVE` quay về feed thật.
