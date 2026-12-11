# Baseline hiệu năng — guardrail P0/P1/P2 (card t_34dd1855)

Ngày ghi: 2026-12-11. Đo bằng `node scripts/perf-load.mjs` (payload hình
LabSnapshot, tái lập được bất cứ lúc nào). Payload KB không phụ thuộc code
React nên số này vừa là baseline "trước sửa" vừa là kỳ vọng "sau sửa".

## 1. Kích thước payload theo mức tải

| sessions | snapshot KB | events |
| -------- | ----------- | ------ |
| 4        | 7.1 KB      | 16     |
| 12       | 20.2 KB     | 48     |
| 20       | 33.4 KB     | 80     |

| chat msgs | chat JSON KB | bubble render (sau P1)              |
| --------- | ------------ | ----------------------------------- |
| 50        | 7.6 KB       | 50                                  |
| 200       | 30.7 KB      | 200                                 |
| 500       | 77.1 KB      | 200 + nút "Tải thêm tin cũ (300 tin)" |

## 2. Cách đo live (sau mỗi card P0/P1 cập nhật lại bảng dưới)

1. `npm run dev`, mở với `?perf=1` (demo feed, không cần bridge).
2. Settings → Max Workstations = 8 / 12 / 20 cho 3 mức tải.
3. Đọc overlay `PERF · dev only` góc phải-dưới:
   - FPS (rolling 60 frame), React renders/s
   - GL calls / tris (probe 1Hz từ LabScene)
   - payload KB, tick ms, minimap draws/s, sessions, events.
4. Minimap idle: kỳ vọng **0 draws/s** (rAF + dirty-flag, sweep chỉ chạy khi có agent active).
5. Chat 500 tin: cuộn mượt, chỉ 200 bubble mount, Markdown mỗi bubble parse đúng 1 lần (memo).

## 3. Kết quả sau tối ưu (điền khi đo live)

| mức tải | FPS | React/s | GL calls | payload KB | tick ms | minimap/s | ghi chú |
| ------- | --- | ------- | -------- | ---------- | ------- | --------- | ------- |
| 4 sess  | —   | —       | —        | ~7         | —       | —         |         |
| 12 sess | —   | —       | —        | ~20        | —       | —         |         |
| 20 sess | —   | —       | —        | ~33        | —       | —         |         |

Bật overlay: Settings → System → "Perf Overlay (P)", hoặc phím `P`, hoặc `?perf=1`.
Overlay chỉ hiện ở dev/khi bật, không ảnh hưởng bản release.
