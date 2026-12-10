import type { VoiceContext, VoiceScenario } from './voiceLines';

export type VoiceLanguage = 'en' | 'vi';

const lastUsedIndex = new Map<string, number>();

function cleanSpeechToken(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const cleaned = raw
    .replace(/^#+/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\d{8}\s+\d{6}\s+[a-f0-9]+\b/gi, '')
    // Keep Unicode letters so Vietnamese diacritics survive (\w alone strips them)
    .replace(/[^\p{L}\p{N}\s.,'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || cleaned.length < 2) return fallback;
  return cleaned.slice(0, 46);
}

function pickVariant(scenario: VoiceScenario, options: string[]): string {
  if (options.length === 0) return '';
  if (options.length === 1) return options[0];
  const key = `vi:${scenario}`;
  const prev = lastUsedIndex.get(key) ?? -1;
  let idx = Math.floor(Math.random() * options.length);
  if (idx === prev) {
    idx = (idx + 1 + Math.floor(Math.random() * (options.length - 1))) % options.length;
  }
  lastUsedIndex.set(key, idx);
  return options[idx];
}

/**
 * Natural spoken Vietnamese for every lab scenario, so the employee voice
 * matches the UI language when the user picks Tiếng Việt.
 */
export function buildVietnameseVoiceLine(
  scenario: VoiceScenario,
  ctx: VoiceContext = {}
): string {
  const agent = cleanSpeechToken(ctx.agent, 'Nhân viên');
  const task = cleanSpeechToken(ctx.task, 'công việc hiện tại');
  const tool = cleanSpeechToken(ctx.tool, 'công cụ hệ thống');

  switch (scenario) {
    case 'completed':
      return pickVariant(scenario, [
        `${agent} đây. Công việc ${task} đã xong rồi nhé.`,
        `Hoàn tất ${task}. ${agent} xin báo cáo kết thúc.`,
        `${task} đã hoàn thành gọn gàng, không còn vướng mắc.`,
        `${agent} vừa làm xong ${task}, sẵn sàng nhận việc tiếp theo.`,
        `Chốt xong ${task}. Mọi thứ đều ổn.`,
        `Công việc ${task} đã khép lại sạch sẽ, không phát sinh lỗi.`,
      ]);

    case 'error':
      return pickVariant(scenario, [
        `Cảnh báo: ${agent} gặp lỗi khi làm ${task}.`,
        `${agent} báo lỗi trong lúc xử lý ${task}.`,
        `Có vấn đề với ${task}, ${agent} phát hiện lỗi thực thi.`,
        `Chú ý nhé, ${agent} đang kẹt ở ${task}.`,
        `Lỗi được ${agent} báo về ở ${task}. Anh xem giúp tab nhật ký.`,
      ]);

    case 'started':
      return pickVariant(scenario, [
        `${agent} nhận việc. Bắt đầu ${task}.`,
        `Khởi động ${task}, ${agent} đang xử lý.`,
        `${agent} đã online và bắt tay vào ${task}.`,
        `Nhận ${task} rồi nhé, chờ cập nhật.`,
        `Quy trình mới: ${agent} bắt đầu ${task}.`,
      ]);

    case 'thinking':
      return pickVariant(scenario, [
        `${agent} đang phân tích bước tiếp theo cho ${task}.`,
        `Đang suy luận sâu về ${task}.`,
        `${agent} đang vạch kế hoạch cho ${task}.`,
        `Cân nhắc kỹ các phương án cho ${task}.`,
      ]);

    case 'tool_use':
      return pickVariant(scenario, [
        `${agent} đang chạy ${tool} cho ${task}.`,
        `Mở ${tool} để đẩy ${task} tiến lên.`,
        `${agent} vừa gọi ${tool} trong ${task}.`,
        `Dùng công cụ ${tool} để kiểm tra ${task}.`,
        `Đang gọi ${tool} bên trong không gian làm việc ${task}.`,
      ]);

    case 'delegation':
      return pickVariant(scenario, [
        `Điều động nhân viên phụ ${agent} cho ${task}.`,
        `Chuyển một phần ${task} cho ${agent}.`,
        `Phối hợp đa nhân viên: ${agent} nhận phần việc của ${task}.`,
        `${agent} được gọi vào hỗ trợ ${task}.`,
      ]);

    case 'gateway_online':
      return pickVariant(scenario, [
        `Hermes Gateway Core đã online và đang truyền dữ liệu.`,
        `Gateway Core kết nối xong, mọi kênh nhân viên đã sẵn sàng.`,
        `Lõi Gateway đã đồng bộ và sẵn sàng điều phối.`,
      ]);

    case 'gateway_offline':
      return pickVariant(scenario, [
        `Thông báo: Hermes Gateway có vẻ đã mất kết nối.`,
        `Nhịp tim Gateway tạm dừng, đang chờ kết nối lại.`,
      ]);

    case 'cron':
      return pickVariant(scenario, [
        `Tác vụ định kỳ ${task} vừa kích hoạt.`,
        `Hẹn giờ tự động đã chạy cho ${task}.`,
        `Trạm cron vừa khởi chạy tác vụ ${task}.`,
      ]);

    case 'kanban_added':
      return pickVariant(scenario, [
        `Thêm việc mới vào Kanban: ${task}.`,
        `Đã đưa ${task} lên bảng Kanban.`,
        `Có thẻ mới trên bảng: ${task}.`,
      ]);

    case 'kanban_done':
      return pickVariant(scenario, [
        `Việc ${task} trên Kanban đã chuyển sang hoàn thành.`,
        `Đánh dấu xong ${task} trên bảng Kanban.`,
        `Cập nhật bảng: ${task} chính thức hoàn thành.`,
      ]);

    case 'coffee':
      return pickVariant(scenario, [
        `${agent} ghé quầy cà phê làm ly espresso.`,
        `Giờ nghỉ cà phê của ${agent}.`,
        `${agent} đang nạp cà phê trước chặng tiếp theo.`,
        `Làm ly latte nóng rồi chạy tiếp.`,
        `${agent} nghỉ giải lao một chút.`,
      ]);

    case 'restroom':
      return pickVariant(scenario, [
        `${agent} ghé nhà vệ sinh một lát.`,
        `Nghỉ vệ sinh nhanh của ${agent}.`,
        `${agent} vào nhà vệ sinh, quay lại ngay.`,
        `Dừng chân ở nhà vệ sinh chút thôi.`,
      ]);

    case 'pet_cat':
      return pickVariant(scenario, [
        `Mèo Mittens chào cả văn phòng từ lối đi.`,
        `Tiếng gừ gừ vang khắp Hermes Office 3D.`,
        `Chú mèo văn phòng đang canh từng bàn làm việc.`,
      ]);

    case 'pet_dog':
      return pickVariant(scenario, [
        `Cún Buddy đang tuần tra hành lang văn phòng.`,
        `Gâu! Cún ngoan đang ghé thăm từng bàn làm việc.`,
        `Cún văn phòng báo cáo không có lỗi ở lối đi.`,
      ]);

    case 'core':
      return pickVariant(scenario, [
        `Tín hiệu lõi Gateway Hermes đang bình thường.`,
        `Mọi đường dẫn nhân viên đã đồng bộ với Gateway Core.`,
        `Lõi Gateway đang chạy hết công suất.`,
      ]);

    case 'sample':
      return pickVariant(scenario, [
        `Công việc kiểm tra mã nguồn đã hoàn thành gọn gàng.`,
        `Hệ thống đều xanh, không gian nhân viên sẵn sàng nhận việc.`,
        `Kiểm tra triển khai xong, không có lỗi nào.`,
        `Dòng dữ liệu Hermes đã đồng bộ trên mọi máy trạm.`,
      ]);
  }
}
