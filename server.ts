import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FORM_STORE_DIR = path.resolve(__dirname, '.data');
const FORM_STORE_FILE = path.join(FORM_STORE_DIR, 'form-submissions.json');
const DEFAULT_WEEK_MONDAY = '2026-12-07';

interface FormSlotAvailability {
  startTime: string;
  endTime: string;
  role?: string;
}

interface FormDayAvailability {
  available: boolean;
  startTime: string;
  endTime: string;
  role?: string;
  slots?: FormSlotAvailability[];
  note?: string;
}

interface StoredFormSubmission {
  id: string;
  employeeId?: string;
  employeeName: string;
  weekMonday: string;
  submittedAt: string;
  source: string;
  entriesByDate: Record<string, FormDayAvailability>;
}

const DAY_SHORT_TO_OFFSET: Record<string, number> = {
  T2: 0,
  'THỨ 2': 0,
  'THỨ HAI': 0,
  MON: 0,
  T3: 1,
  'THỨ 3': 1,
  'THỨ BA': 1,
  TUE: 1,
  T4: 2,
  'THỨ 4': 2,
  'THỨ TƯ': 2,
  WED: 2,
  T5: 3,
  'THỨ 5': 3,
  'THỨ NĂM': 3,
  THU: 3,
  T6: 4,
  'THỨ 6': 4,
  'THỨ SÁU': 4,
  FRI: 4,
  T7: 5,
  'THỨ 7': 5,
  'THỨ BẢY': 5,
  SAT: 5,
  CN: 6,
  'CHỦ NHẬT': 6,
  SUN: 6,
};

function addDaysISO(mondayStr: string, offset: number): string {
  const [y, m, d] = mondayStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offset));
  return dt.toISOString().slice(0, 10);
}

function normalizeVietnameseKey(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/Đ/g, 'D')
    .replace(/\s+/g, ' ');
}

function parseTimeRangeText(
  rawValue: string
): { available: boolean; startTime: string; endTime: string; note?: string } {
  const text = rawValue.trim();
  const lower = text.toLowerCase();
  if (!text || lower.includes('off') || lower.includes('bận') || lower.includes('nghỉ')) {
    return {
      available: false,
      startTime: '00:00',
      endTime: '00:00',
      note: text && !/^off$/i.test(text) ? text : 'Xin nghỉ tuần',
    };
  }
  const match = text.match(/(\d{1,2})(?::(\d{2}))?\s*[–\-~đến]+\s*(\d{1,2})(?::(\d{2}))?/i);
  if (match) {
    const sh = String(Math.min(23, Math.max(0, Number(match[1])))).padStart(2, '0');
    const sm = String(Math.min(59, Math.max(0, Number(match[2] ?? '0')))).padStart(2, '0');
    const eh = String(Math.min(23, Math.max(0, Number(match[3])))).padStart(2, '0');
    const em = String(Math.min(59, Math.max(0, Number(match[4] ?? '0')))).padStart(2, '0');
    return {
      available: true,
      startTime: `${sh}:${sm}`,
      endTime: `${eh}:${em}`,
    };
  }
  return { available: true, startTime: '06:00', endTime: '14:00', note: text };
}

function readStoredSubmissions(): StoredFormSubmission[] {
  try {
    if (!fs.existsSync(FORM_STORE_FILE)) return [];
    const raw = fs.readFileSync(FORM_STORE_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStoredSubmissions(items: StoredFormSubmission[]): void {
  try {
    fs.mkdirSync(FORM_STORE_DIR, { recursive: true });
    fs.writeFileSync(FORM_STORE_FILE, JSON.stringify(items, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist form submissions:', err);
  }
}

const STANDARD_SLOTS = [
  { startTime: '06:00', endTime: '10:00', hours: 4 },
  { startTime: '10:00', endTime: '14:00', hours: 4 },
  { startTime: '18:00', endTime: '22:00', hours: 4 },
  { startTime: '06:00', endTime: '14:00', hours: 8 },
  { startTime: '10:00', endTime: '18:00', hours: 8 },
  { startTime: '14:00', endTime: '22:00', hours: 8 },
];

interface ScheduleRequestBody {
  employees?: Array<{
    id: string;
    name: string;
    contractType: string;
    skills: string[];
    targetHours: number;
    daysPerWeek?: number;
    note?: string;
  }>;
  weekDays?: Array<{
    dateStr: string;
    dayShort: string;
    dayFull: string;
    displayDate: string;
  }>;
  existingShifts?: Array<{
    employeeId: string;
    date: string;
    role: string;
    subLabel?: string;
    startTime: string;
    endTime: string;
    isManual: boolean;
    note?: string;
  }>;
  availability?: Record<
    string,
    {
      available: boolean;
      startTime: string;
      endTime: string;
      role?: string;
      slots?: FormSlotAvailability[];
      note?: string;
    }
  >;
  events?: Array<{
    date: string;
    title: string;
    startTime: string;
    endTime: string;
    note?: string;
  }>;
  availabilityAuditSummary?: string;
}

function buildCompactAvailability(
  employees: NonNullable<ScheduleRequestBody['employees']>,
  weekDays: NonNullable<ScheduleRequestBody['weekDays']>,
  existingShifts: NonNullable<ScheduleRequestBody['existingShifts']>,
  availability: NonNullable<ScheduleRequestBody['availability']>
) {
  const weekDateSet = new Set(weekDays.map((d) => d.dateStr));
  const manualLockedShifts = existingShifts.filter(
    (s) => weekDateSet.has(s.date) && s.isManual
  );

  return employees.map((emp) => {
    const daysInfo = weekDays.map((day) => {
      const key = `${emp.id}_${day.dateStr}`;
      const av = availability[key];
      const locked = manualLockedShifts.filter(
        (s) => s.employeeId === emp.id && s.date === day.dateStr
      );
      const status = !av
        ? 'CHƯA ĐĂNG KÝ'
        : av.available
          ? 'ĐÃ ĐĂNG KÝ RẢNH'
          : 'BẬN / OFF';
      const slotList =
        av && av.available && Array.isArray(av.slots) && av.slots.length > 0
          ? av.slots
          : av && av.available
            ? [{ startTime: av.startTime, endTime: av.endTime, role: av.role }]
            : [];
      return {
        date: day.dateStr,
        day: `${day.dayShort} ${day.displayDate}`,
        registrationStatus: status,
        registeredAvailable: av ? av.available : false,
        window:
          slotList.length > 0
            ? slotList.map((sl) => `${sl.startTime}-${sl.endTime}${sl.role ? ` (${sl.role})` : ''}`).join(' & ')
            : av
              ? 'OFF'
              : 'UNREGISTERED',
        preferredSlots: slotList,
        availabilityNote: av?.note ?? null,
        manualLockedShifts: locked.map((l) => ({
          role: l.role,
          subLabel: l.subLabel ?? null,
          startTime: l.startTime,
          endTime: l.endTime,
        })),
      };
    });

    return {
      employeeId: emp.id,
      name: emp.name,
      contractType: emp.contractType,
      daysPerWeek: emp.daysPerWeek ?? (emp.contractType === 'FT' ? 6 : 5),
      targetHours: emp.targetHours,
      skills: emp.skills.filter((s) => s !== 'OFF'),
      profileNote: emp.note ?? null,
      weekAvailability: daysInfo,
    };
  });
}

async function generateWithRetry(
  ai: GoogleGenAI,
  params: Parameters<typeof ai.models.generateContent>[0],
  maxAttempts = 3
) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await ai.models.generateContent(params);
    } catch (err) {
      lastError = err;
      const status = (err as { status?: number })?.status;
      const isRetryable = status === 429 || (typeof status === 'number' && status >= 500);
      if (!isRetryable || attempt === maxAttempts) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
    }
  }
  throw lastError;
}

function getFriendlyGeminiError(err: unknown): { status: number; message: string } {
  const errObj = err as { status?: number; message?: string };
  const rawMessage = errObj?.message ?? String(err);
  const status = typeof errObj?.status === 'number' ? errObj.status : 500;

  if (
    status === 400 ||
    status === 403 ||
    rawMessage.includes('API_KEY_INVALID') ||
    rawMessage.includes('PERMISSION_DENIED')
  ) {
    return {
      status: status === 403 ? 403 : 400,
      message:
        'Khóa Gemini API chưa hợp lệ hoặc chưa được cấp quyền. Vui lòng kiểm tra GEMINI_API_KEY trong phần Settings > Secrets.',
    };
  }
  if (status === 429 || rawMessage.includes('RESOURCE_EXHAUSTED')) {
    return {
      status: 429,
      message:
        'Hệ thống AI đang quá tải hoặc hết hạn mức tạm thời. Vui lòng thử lại sau ít giây.',
    };
  }
  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: `Lỗi khi gọi AI xếp ca: ${rawMessage}`,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Step 1: AI inspects the "Đăng ký thời gian" tab first before scheduling
  app.post('/api/ai-review-availability', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error:
          'Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra khóa API trong Settings > Secrets.',
      });
      return;
    }

    const body = (req.body ?? {}) as ScheduleRequestBody;
    const employees = Array.isArray(body.employees) ? body.employees : [];
    const weekDays = Array.isArray(body.weekDays) ? body.weekDays : [];
    const existingShifts = Array.isArray(body.existingShifts) ? body.existingShifts : [];
    const availability =
      body.availability && typeof body.availability === 'object' ? body.availability : {};
    const events = Array.isArray(body.events) ? body.events : [];

    if (employees.length === 0 || weekDays.length === 0) {
      res.status(400).json({
        error: 'Thiếu danh sách nhân sự hoặc ngày trong tuần để kiểm tra đăng ký thời gian.',
      });
      return;
    }

    const weekDateSet = new Set(weekDays.map((d) => d.dateStr));
    const compactAvailability = buildCompactAvailability(
      employees,
      weekDays,
      existingShifts,
      availability
    );

    const reviewInstruction = `Bạn là trợ lý điều phối FOH Operations.
Bước 1: Hãy ĐỌC KỸ toàn bộ bảng "Đăng ký thời gian" (weekAvailability), ghi chú từng ngày (availabilityNote), ghi chú hồ sơ (profileNote), và các ngày sự kiện để nắm tình hình nhân sự rảnh/bận trước khi xếp ca.
Hãy kiểm tra xem:
- Có bao nhiêu người đăng ký rảnh mỗi ngày?
- Ngày nào thiếu vị trí bắt buộc (1 Shift leader, 1 Cashier, 1 Booking, 2 Host, Server) hoặc ít người rảnh cần điều phối chéo / tách ca 4h / tăng cường?
Trả về JSON ngắn gọn, rõ ràng bằng tiếng Việt.`;

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await generateWithRetry(ai, {
        model: 'gemini-4-hydrogen',
        contents: `Hãy kiểm tra và tóm tắt dữ liệu bên tab "Đăng ký thời gian" cho tuần ${weekDays[0]?.displayDate} – ${weekDays[weekDays.length - 1]?.displayDate} trước khi xếp lịch.\nDữ liệu:\n${JSON.stringify({
          requiredPerDay: { 'Shift leader': 1, Cashier: 1, Booking: 1, Host: 2, Server: '>=1' },
          events: events.filter((e) => weekDateSet.has(e.date)),
          staffAndAvailability: compactAvailability,
        })}`,
        config: {
          systemInstruction: reviewInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overview: {
                type: Type.STRING,
                description:
                  '1-2 câu tiếng Việt tóm tắt những gì AI đã đọc được từ Đăng ký thời gian (số người rảnh, ngày thiếu người, lưu ý đặc biệt).',
              },
              tightDays: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: 'Các ngày dự kiến thiếu người hoặc cần điều phối chéo (ví dụ "T6 16/10: ít người rảnh Booking").',
              },
            },
            required: ['overview'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        overview?: string;
        tightDays?: string[];
      };

      res.json({
        overview: parsed.overview ?? '',
        tightDays: Array.isArray(parsed.tightDays) ? parsed.tightDays : [],
      });
    } catch (err) {
      const friendly = getFriendlyGeminiError(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  // Step 2: AI schedules shifts onto "Lịch xếp" based on the inspected "Đăng ký thời gian"
  app.post('/api/ai-schedule', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      res.status(500).json({
        error:
          'Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra khóa API trong Settings > Secrets.',
      });
      return;
    }

    const body = (req.body ?? {}) as ScheduleRequestBody;
    const employees = Array.isArray(body.employees) ? body.employees : [];
    const weekDays = Array.isArray(body.weekDays) ? body.weekDays : [];
    const existingShifts = Array.isArray(body.existingShifts) ? body.existingShifts : [];
    const availability = body.availability && typeof body.availability === 'object' ? body.availability : {};
    const events = Array.isArray(body.events) ? body.events : [];
    const availabilityAuditSummary =
      typeof body.availabilityAuditSummary === 'string'
        ? body.availabilityAuditSummary.trim()
        : '';

    if (employees.length === 0 || weekDays.length === 0) {
      res.status(400).json({ error: 'Thiếu danh sách nhân sự hoặc ngày trong tuần để xếp ca.' });
      return;
    }

    const weekDateSet = new Set(weekDays.map((d) => d.dateStr));
    const compactAvailability = buildCompactAvailability(
      employees,
      weekDays,
      existingShifts,
      availability
    );

    const systemInstruction = `Bạn là chuyên gia điều phối ca làm việc nhà hàng F&B (FOH Operations).
Nhiệm vụ của bạn là căn cứ vào kết quả đã kiểm tra ở tab "Đăng ký thời gian" (weekAvailability), hồ sơ nhân sự (skills, daysPerWeek, targetHours, profileNote), các ca đã khóa chỉnh tay (manualLockedShifts), và danh sách sự kiện (+ SK) để xếp lịch sang trang "Lịch xếp" KHÔNG ĐỂ KHOẢNG TRỐNG — kể cả khi thiếu nhân sự.

QUY TẮC BẮT BUỘC:
1. CHỈ ĐƯỢC XẾP 6 KHUNG GIỜ CỐ ĐỊNH SAU (không tự ý tạo giờ khác):
   - 06:00 đến 10:00 (4h)
   - 10:00 đến 14:00 (4h)
   - 18:00 đến 22:00 (4h)
   - 06:00 đến 14:00 (8h)
   - 10:00 đến 18:00 (8h)
   - 14:00 đến 22:00 (8h)
   Nếu nhân viên nghỉ thì trả về role: "OFF", startTime: "00:00", endTime: "00:00".

2. ĐỊNH BIÊN TỐI THIỂU MỖI NGÀY (KHÔNG ĐƯỢC ĐỂ KHOẢNG TRỐNG - tính tổng cả ca manualLockedShifts + ca bạn xếp):
   Mỗi ngày trong 7 ngày PHẢI CÓ ĐỦ TỐI THIỂU:
   - 1 ca "Shift leader"
   - 1 ca "Cashier" (subLabel: "Cashier dining")
   - 1 ca "Booking"
   - 2 ca "Host"
   - Đầy đủ ca "Server" (tối thiểu 1-3 ca Server/ngày, ưu tiên nhiều hơn nếu còn nhân sự rảnh hoặc ngày có sự kiện)

3. TÔN TRỌNG KHÓA CHỈNH TAY:
   - Bất kỳ ngày nào của nhân viên đã có manualLockedShifts (mảng không rỗng) thì KHÔNG xuất lại ca cho nhân viên+ngày đó trong assignments (giữ nguyên chỉnh tay).
   - Chỉ xếp ca cho các ô (employeeId, date) có manualLockedShifts rỗng.

4. CHIẾN LƯỢC XẾP LỊCH THEO THỨ TỰ ƯU TIÊN (TỰ ĐỘNG XỬ LÝ KHI THIẾU NGƯỜI):
   - Mức 1 (Đủ người): Xếp đúng khung giờ "window" khi registeredAvailable === true, đúng role trong "skills", tổng ngày làm trong tuần <= daysPerWeek, bám sát availabilityNote và profileNote.
   - Mức 2 (Thiếu người đúng chuyên môn): Nếu trong ngày không còn nhân sự rảnh có đúng skill còn thiếu, hãy điều phối chéo một nhân sự đang rảnh sang hỗ trợ vị trí phù hợp nhất:
     * Thiếu Shift leader -> ưu tiên Booking hoặc Cashier FT.
     * Thiếu Cashier -> ưu tiên Shift leader, Host hoặc Server FT.
     * Thiếu Booking -> ưu tiên Shift leader, BKT shipper, Training hoặc Host.
     * Thiếu Host -> ưu tiên Server, Booking, Cashier hoặc Dọn bàn.
     * Thiếu Server -> ưu tiên Dọn bàn, Host hoặc nhân sự rảnh bất kỳ.
     Ghi rõ trong trường note: "Hỗ trợ chéo vị trí khi thiếu người".
   - Mức 3 (Thiếu tổng số người rảnh trong ngày): Nếu tổng số người rảnh ít hơn 6 vị trí bắt buộc:
     * Cách A (Kiêm 2 ca 4h trong ngày): Có thể tách nhân sự rảnh khung dài (ví dụ 06:00-14:00 hoặc 14:00-22:00 hoặc 06:00-22:00) thành 2 ca 4h không trùng giờ (tổng <= 12h/ngày) để phủ 2 vị trí khác nhau (trả về 2 phần tử trong assignments cho cùng employeeId + date, khác khung giờ), ghi note: "Kiêm 2 ca 4h khi thiếu người".
     * Cách B (Tăng cường thêm ngày / điều động khẩn cấp): Nếu vẫn thiếu, ưu tiên chọn nhân sự rảnh đã chạm daysPerWeek (hoặc nhân sự CHƯA ĐĂNG KÝ trước, tránh người báo BẬN / OFF hoặc có ghi chú nghỉ cố định trong ngày đó), đặt isOverBudget: true và ghi note: "Tăng cường hỗ trợ khi thiếu người".

5. TRẢ VỀ JSON CHUẨN SCHEMA:
   - assignments: danh sách phân ca cho từng cặp (employeeId, date) CHƯA bị khóa manualLockedShifts.
   - summary: 1-2 câu tóm tắt ngắn gọn bằng tiếng Việt về kết quả xếp ca và phương án xử lý (nếu có thiếu người).`;

    const promptPayload = {
      standardAllowedSlots: STANDARD_SLOTS,
      requiredMinimumPerDay: {
        'Shift leader': 1,
        Cashier: 1,
        Booking: 1,
        Host: 2,
        Server: '>=1 (ưu tiên phủ sáng/chiều/tối)',
      },
      availabilityAuditSummary: availabilityAuditSummary || undefined,
      events: events.filter((e) => weekDateSet.has(e.date)),
      staffAndAvailability: compactAvailability,
    };

    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const response = await generateWithRetry(ai, {
        model: 'gemini-4-hydrogen',
        contents: `Bước 2: Căn cứ vào bảng "Đăng ký thời gian" đã kiểm tra ở trên${availabilityAuditSummary ? ` (${availabilityAuditSummary})` : ''}, hãy xếp lịch sang trang "Lịch xếp" cho tuần từ ${weekDays[0]?.displayDate} đến ${weekDays[weekDays.length - 1]?.displayDate}. Nếu ngày nào thiếu người, hãy tự động điều phối chéo vị trí, tách ca 4h hoặc tăng cường hợp lý để không bị trống vị trí bắt buộc.\nDữ liệu đầu vào:\n${JSON.stringify(promptPayload)}`,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              assignments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    employeeId: { type: Type.STRING },
                    date: { type: Type.STRING },
                    role: {
                      type: Type.STRING,
                      description:
                        'One of: Server, Host, Cashier, Shift leader, Booking, Dọn bàn, BKT shipper, Training, OFF',
                    },
                    subLabel: { type: Type.STRING },
                    startTime: { type: Type.STRING },
                    endTime: { type: Type.STRING },
                    isOverBudget: { type: Type.BOOLEAN },
                    note: { type: Type.STRING },
                  },
                  required: ['employeeId', 'date', 'role', 'startTime', 'endTime'],
                },
              },
              summary: { type: Type.STRING },
            },
            required: ['assignments'],
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const parsed = JSON.parse(rawText) as {
        assignments?: Array<{
          employeeId: string;
          date: string;
          role: string;
          subLabel?: string;
          startTime: string;
          endTime: string;
          isOverBudget?: boolean;
          note?: string;
        }>;
        summary?: string;
      };

      res.json({
        assignments: Array.isArray(parsed.assignments) ? parsed.assignments : [],
        summary: parsed.summary ?? '',
      });
    } catch (err) {
      const friendly = getFriendlyGeminiError(err);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  // Linked External Form Website Webhook + Store
  app.options('/api/form-submissions', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.sendStatus(204);
  });

  app.get('/api/form-submissions', (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const weekMonday =
      typeof req.query.weekMonday === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(req.query.weekMonday)
        ? req.query.weekMonday
        : null;
    const all = readStoredSubmissions();
    const filtered = weekMonday ? all.filter((item) => item.weekMonday === weekMonday) : all;
    res.json({ submissions: filtered });
  });

  app.post('/api/form-submissions', (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const body = (req.body ?? {}) as Record<string, unknown>;

    const employeeId =
      typeof body.employeeId === 'string' && body.employeeId.trim()
        ? body.employeeId.trim().slice(0, 80)
        : undefined;
    const rawName =
      typeof body.employeeName === 'string'
        ? body.employeeName
        : typeof body.name === 'string'
          ? body.name
          : typeof body.fullName === 'string'
            ? body.fullName
            : '';
    const employeeName = rawName.trim().slice(0, 120);

    if (!employeeName && !employeeId) {
      res.status(400).json({
        error: 'Thiếu employeeName hoặc employeeId từ form gửi lên.',
      });
      return;
    }

    const weekMonday =
      typeof body.weekMonday === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.weekMonday)
        ? body.weekMonday
        : DEFAULT_WEEK_MONDAY;
    const source =
      typeof body.source === 'string' && body.source.trim()
        ? body.source.trim().slice(0, 60)
        : 'external-form';

    const entriesByDate: Record<string, FormDayAvailability> = {};

    const normalizeDayPayload = (v: Record<string, unknown>): FormDayAvailability => {
      const available = Boolean(v.available);
      if (!available) {
        return {
          available: false,
          startTime: '00:00',
          endTime: '00:00',
          note: typeof v.note === 'string' && v.note.trim() ? v.note.trim().slice(0, 180) : undefined,
        };
      }

      const rawSlots = Array.isArray(v.slots) ? v.slots : [];
      const cleanSlots: FormSlotAvailability[] = rawSlots
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .slice(0, 3)
        .map((sl) => ({
          startTime: typeof sl.startTime === 'string' ? sl.startTime.slice(0, 5) : '06:00',
          endTime: typeof sl.endTime === 'string' ? sl.endTime.slice(0, 5) : '14:00',
          role: typeof sl.role === 'string' && sl.role.trim() ? sl.role.trim().slice(0, 40) : undefined,
        }));

      const primaryStart =
        cleanSlots[0]?.startTime ??
        (typeof v.startTime === 'string' ? v.startTime.slice(0, 5) : '06:00');
      const primaryEnd =
        cleanSlots[0]?.endTime ??
        (typeof v.endTime === 'string' ? v.endTime.slice(0, 5) : '14:00');
      const primaryRole =
        cleanSlots[0]?.role ??
        (typeof v.role === 'string' && v.role.trim() ? v.role.trim().slice(0, 40) : undefined);

      return {
        available: true,
        startTime: primaryStart,
        endTime: primaryEnd,
        role: primaryRole,
        slots: cleanSlots.length > 0 ? cleanSlots : undefined,
        note: typeof v.note === 'string' && v.note.trim() ? v.note.trim().slice(0, 180) : undefined,
      };
    };

    // Support entriesByDate map directly
    if (body.entriesByDate && typeof body.entriesByDate === 'object' && !Array.isArray(body.entriesByDate)) {
      for (const [k, val] of Object.entries(body.entriesByDate as Record<string, unknown>)) {
        if (!val || typeof val !== 'object') continue;
        const targetDate = /^\d{4}-\d{2}-\d{2}$/.test(k)
          ? k
          : DAY_SHORT_TO_OFFSET[k.trim().toUpperCase()] !== undefined
            ? addDaysISO(weekMonday, DAY_SHORT_TO_OFFSET[k.trim().toUpperCase()])
            : null;
        if (!targetDate) continue;
        entriesByDate[targetDate] = normalizeDayPayload(val as Record<string, unknown>);
      }
    }

    // Support structured days array
    if (Array.isArray(body.days)) {
      for (const rawDay of body.days) {
        if (!rawDay || typeof rawDay !== 'object') continue;
        const d = rawDay as Record<string, unknown>;
        let dateStr =
          typeof d.dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.dateStr)
            ? d.dateStr
            : typeof d.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d.date)
              ? d.date
              : '';
        if (!dateStr && typeof d.dayShort === 'string') {
          const offset = DAY_SHORT_TO_OFFSET[d.dayShort.trim().toUpperCase()];
          if (offset !== undefined) dateStr = addDaysISO(weekMonday, offset);
        }
        if (!dateStr) continue;
        entriesByDate[dateStr] = normalizeDayPayload(d);
      }
    }

    // Support flat day strings like { T2: "06:00-14:00", T3: "OFF", ... }
    for (const [key, val] of Object.entries(body)) {
      const offset = DAY_SHORT_TO_OFFSET[key.trim().toUpperCase()];
      if (offset === undefined || typeof val !== 'string') continue;
      const dateStr = addDaysISO(weekMonday, offset);
      if (!entriesByDate[dateStr]) {
        entriesByDate[dateStr] = parseTimeRangeText(val);
      }
    }

    if (Object.keys(entriesByDate).length === 0) {
      res.status(400).json({
        error: 'Form gửi lên chưa có lịch ngày nào (T2–CN hoặc entriesByDate/days).',
      });
      return;
    }

    const now = new Date();
    const submittedAt = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')} ${String(now.getDate()).padStart(2, '0')}/${String(now.getMonth() + 1).padStart(2, '0')}/${now.getFullYear()}`;
    const normName = normalizeVietnameseKey(employeeName || employeeId || 'staff');
    const id = `${employeeId || normName}__${weekMonday}`;

    const record: StoredFormSubmission = {
      id,
      employeeId,
      employeeName: employeeName || employeeId || 'Nhân sự',
      weekMonday,
      submittedAt,
      source,
      entriesByDate,
    };

    const existing = readStoredSubmissions();
    const filtered = existing.filter((item) => {
      if (item.weekMonday !== weekMonday) return true;
      if (employeeId && item.employeeId === employeeId) return false;
      if (employeeName && normalizeVietnameseKey(item.employeeName) === normName) return false;
      return item.id !== id;
    });
    filtered.push(record);
    writeStoredSubmissions(filtered);

    res.json({ ok: true, submission: record });
  });

  app.delete('/api/form-submissions', (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const weekMonday =
      typeof req.query.weekMonday === 'string' ? req.query.weekMonday : null;
    const employeeId =
      typeof req.query.employeeId === 'string' ? req.query.employeeId : null;
    if (!weekMonday && !employeeId) {
      writeStoredSubmissions([]);
      res.json({ ok: true });
      return;
    }
    const remaining = readStoredSubmissions().filter((item) => {
      if (employeeId && item.employeeId === employeeId && (!weekMonday || item.weekMonday === weekMonday)) {
        return false;
      }
      if (!employeeId && weekMonday && item.weekMonday === weekMonday) {
        return false;
      }
      return true;
    });
    writeStoredSubmissions(remaining);
    res.json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const port = Number(process.env.PORT ?? 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
