import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FORM_STORE_DIR = path.resolve(__dirname, '.data');
const FORM_STORE_FILE = path.join(FORM_STORE_DIR, 'form-submissions.json');
const STAFF_ROSTER_FILE = path.join(FORM_STORE_DIR, 'staff-roster.json');
const AUTH_ACCOUNTS_FILE = path.join(FORM_STORE_DIR, 'auth-accounts.json');
const ERROR_LOG_FILE = path.join(FORM_STORE_DIR, 'error-logs.json');
const SCHEDULE_DATA_MD_FILE = path.resolve(__dirname, 'SCHEDULE_DATA.md');
const SCHEDULE_ERRORS_MD_FILE = path.resolve(__dirname, 'SCHEDULE_ERRORS.md');
const VIETNAM_TIMEZONE = 'Asia/Ho_Chi_Minh';
const AUTH_SESSION_SECRET =
  process.env.AUTH_SESSION_SECRET?.trim() || crypto.randomBytes(32).toString('hex');

function getVietnamDateParts(now: Date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: VIETNAM_TIMEZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
  const parts = formatter.formatToParts(now);
  const read = (type: Intl.DateTimeFormatPartTypes): number =>
    Number(parts.find((p) => p.type === type)?.value ?? '0');
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour: read('hour') % 24,
    minute: read('minute'),
    second: read('second'),
  };
}

function getVietnamDefaultMonday(now: Date = new Date()): string {
  const { year, month, day } = getVietnamDateParts(now);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  const dow = utcDate.getUTCDay();
  const diff = dow === 0 ? -6 : 1 - dow;
  utcDate.setUTCDate(utcDate.getUTCDate() + diff);
  return utcDate.toISOString().slice(0, 10);
}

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
  staffCode?: string;
  employeeName: string;
  weekMonday: string;
  submittedAt: string;
  source: string;
  entriesByDate: Record<string, FormDayAvailability>;
}

interface StoredStaffMember {
  id: string;
  staffCode: string;
  name: string;
  contractType: string;
  skills: string[];
  targetHours: number;
  daysPerWeek?: number;
  note?: string;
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

function isValidIsoDate(input: unknown): input is string {
  if (typeof input !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input)) {
    return false;
  }
  const [y, m, d] = input.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    !Number.isNaN(dt.getTime()) &&
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

function addDaysISO(mondayStr: string, offset: number): string {
  const safeBase = isValidIsoDate(mondayStr) ? mondayStr : getVietnamDefaultMonday();
  const [y, m, d] = safeBase.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + offset));
  return dt.toISOString().slice(0, 10);
}

function normalizeHHMM(input: unknown, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  const match = input.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return fallback;
  const hh = Math.min(23, Math.max(0, Number(match[1])));
  const mm = Math.min(59, Math.max(0, Number(match[2])));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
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
    const shNum = Math.min(23, Math.max(0, Number(match[1])));
    const smNum = Math.min(59, Math.max(0, Number(match[2] ?? '0')));
    const ehNum = Math.min(23, Math.max(0, Number(match[3])));
    const emNum = Math.min(59, Math.max(0, Number(match[4] ?? '0')));
    const startTime = `${String(shNum).padStart(2, '0')}:${String(smNum).padStart(2, '0')}`;
    const endTime = `${String(ehNum).padStart(2, '0')}:${String(emNum).padStart(2, '0')}`;
    if (endTime <= startTime) {
      return {
        available: true,
        startTime: '06:00',
        endTime: '14:00',
        note: text,
      };
    }
    return {
      available: true,
      startTime,
      endTime,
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

function normalizeStaffCodeServer(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input.trim().toUpperCase().replace(/\s+/g, '');
}

function isValidStaffCodeServer(input: unknown): boolean {
  const code = normalizeStaffCodeServer(input);
  if (!code.includes('-')) return false;
  if (!/^[A-Z0-9]+(-[A-Z0-9]+)+$/.test(code)) return false;
  const stripped = code.replace(/-/g, '');
  if (stripped.length !== 8) return false;
  return /[A-Z]/.test(stripped) && /[0-9]/.test(stripped);
}

function readStoredRoster(): StoredStaffMember[] {
  try {
    if (!fs.existsSync(STAFF_ROSTER_FILE)) return [];
    const raw = fs.readFileSync(STAFF_ROSTER_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeStoredRoster(items: StoredStaffMember[]): void {
  try {
    fs.mkdirSync(FORM_STORE_DIR, { recursive: true });
    fs.writeFileSync(STAFF_ROSTER_FILE, JSON.stringify(items, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist staff roster:', err);
  }
}

interface StoredAuthAccount {
  id: string;
  email: string;
  displayName: string;
  salt: string;
  passwordHash: string;
  createdAt: string;
}

interface SessionUser {
  id: string;
  email: string;
  displayName: string;
}

function readAuthAccounts(): StoredAuthAccount[] {
  try {
    if (!fs.existsSync(AUTH_ACCOUNTS_FILE)) return [];
    const raw = fs.readFileSync(AUTH_ACCOUNTS_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAuthAccounts(items: StoredAuthAccount[]): void {
  try {
    fs.mkdirSync(FORM_STORE_DIR, { recursive: true });
    fs.writeFileSync(AUTH_ACCOUNTS_FILE, JSON.stringify(items, null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist auth accounts:', err);
  }
}

function hashPasswordScrypt(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

function verifyPasswordScrypt(password: string, salt: string, expectedHex: string): boolean {
  try {
    const computed = Buffer.from(hashPasswordScrypt(password, salt), 'hex');
    const expected = Buffer.from(expectedHex, 'hex');
    if (computed.length !== expected.length) return false;
    return crypto.timingSafeEqual(computed, expected);
  } catch {
    return false;
  }
}

function timingSafeEqualText(a: string, b: string): boolean {
  const digestA = crypto.createHash('sha256').update(a).digest();
  const digestB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function signAuthToken(user: SessionUser): string {
  const payload = Buffer.from(
    JSON.stringify({
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      exp: Date.now() + 24 * 60 * 60 * 1000,
    }),
    'utf-8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', AUTH_SESSION_SECRET)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function verifyAuthToken(token: string): SessionUser | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;
  const expectedSig = crypto
    .createHmac('sha256', AUTH_SESSION_SECRET)
    .update(payloadB64)
    .digest('base64url');
  const sigBuf = Buffer.from(sigB64);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
    return null;
  }
  try {
    const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as {
      id?: string;
      email?: string;
      displayName?: string;
      exp?: number;
    };
    if (
      typeof decoded.exp !== 'number' ||
      decoded.exp <= Date.now() ||
      typeof decoded.id !== 'string' ||
      typeof decoded.email !== 'string'
    ) {
      return null;
    }
    return {
      id: decoded.id,
      email: decoded.email,
      displayName:
        typeof decoded.displayName === 'string' && decoded.displayName.trim()
          ? decoded.displayName
          : decoded.email.split('@')[0],
    };
  } catch {
    return null;
  }
}

interface StoredErrorLog {
  timestamp: string;
  source: string;
  status: number;
  message: string;
  causeHint: string;
}

interface MarkdownSyncPayload {
  currentMonday?: string;
  weekDays?: Array<{
    dateStr: string;
    dayShort: string;
    dayFull: string;
    displayDate: string;
  }>;
  employees?: Array<{
    id: string;
    staffCode?: string;
    name: string;
    contractType: string;
    skills: string[];
    targetHours: number;
    daysPerWeek?: number;
    note?: string;
  }>;
  shifts?: Array<{
    id?: string;
    employeeId: string;
    date: string;
    role: string;
    subLabel?: string;
    startTime: string;
    endTime: string;
    isManual?: boolean;
    isOverBudget?: boolean;
    note?: string;
  }>;
  availability?: Record<string, FormDayAvailability>;
  events?: Array<{
    id?: string;
    date: string;
    title: string;
    startTime: string;
    endTime: string;
    note?: string;
  }>;
  lastScheduledAt?: string;
  aiReviewSummary?: string | null;
  aiTightDays?: string[];
  aiSummary?: string | null;
  aiShortageNotes?: string[];
  aiCoverageGaps?: Array<{ dateStr: string; dayLabel: string; missing: string[] }>;
  aiError?: string | null;
}

const MANDATORY_DAILY_ROLES = ['Host', 'Service', 'Booking', 'Cashier', 'Shift leader'] as const;

function formatNowVN(): string {
  const { year, month, day, hour, minute, second } = getVietnamDateParts(new Date());
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:${String(second).padStart(2, '0')} ${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}/${year}`;
}

function escapeMdCell(value: unknown): string {
  return String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\r?\n/g, ' ')
    .trim();
}

function timeToMinutesServer(timeStr: string): number {
  const [h, m] = String(timeStr || '00:00').split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

function getShiftHoursServer(role: string, startTime: string, endTime: string): number {
  if (role === 'OFF') return 0;
  const start = timeToMinutesServer(startTime);
  let end = timeToMinutesServer(endTime);
  if (end <= start) end += 24 * 60;
  return Math.max(0, (end - start) / 60);
}

function normalizeRoleLabel(role: string): string {
  return /^server$/i.test(role.trim()) ? 'Service' : role.trim();
}

function diagnoseErrorCause(status: number, message: string): string {
  const msg = message.toLowerCase();
  if (msg.includes('gemini_api_key') && msg.includes('chưa cấu hình')) {
    return 'Thiếu biến môi trường GEMINI_API_KEY trên máy chủ. Cần kiểm tra và thêm khóa tại Settings > Secrets.';
  }
  if (
    status === 400 ||
    status === 401 ||
    status === 403 ||
    msg.includes('api_key_invalid') ||
    msg.includes('permission_denied') ||
    msg.includes('unauthenticated') ||
    msg.includes('chưa hợp lệ')
  ) {
    return 'Khóa Gemini API không hợp lệ, hết hạn hoặc chưa bật quyền gọi model Gemini. Kiểm tra tại Settings > Secrets.';
  }
  if (
    status === 503 ||
    msg.includes('503') ||
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('quá tải cục bộ')
  ) {
    return 'Máy chủ model Gemini (gemini-4-hydrogen) quá tải tạm thời (503 UNAVAILABLE). Hệ thống đã tự thử model dự phòng nhưng dịch vụ AI đang cao điểm.';
  }
  if (status === 429 || msg.includes('hạn mức') || msg.includes('resource_exhausted')) {
    return 'Vượt giới hạn tốc độ / hạn mức (quota) của Gemini API. Chờ ít giây rồi bấm Xếp ca AI lại.';
  }
  if (msg.includes('thiếu danh sách nhân sự')) {
    return 'Chưa có nhân viên nào trong danh sách (Hồ sơ nhân sự đang trống) khi gọi AI xếp ca.';
  }
  if (msg.includes('chưa có lịch ngày nào')) {
    return 'Payload gửi vào /api/form-submissions không chứa ngày hợp lệ (T2–CN / entriesByDate / days).';
  }
  return 'Lỗi kết nối mạng, phản hồi JSON từ AI không đúng cấu trúc hoặc sự cố máy chủ nội bộ.';
}

function readErrorLogs(): StoredErrorLog[] {
  try {
    if (!fs.existsSync(ERROR_LOG_FILE)) return [];
    const parsed = JSON.parse(fs.readFileSync(ERROR_LOG_FILE, 'utf-8'));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeErrorLogs(logs: StoredErrorLog[]): void {
  try {
    fs.mkdirSync(FORM_STORE_DIR, { recursive: true });
    fs.writeFileSync(ERROR_LOG_FILE, JSON.stringify(logs.slice(0, 30), null, 2), 'utf-8');
  } catch (err) {
    console.error('Failed to persist error logs:', err);
  }
}

let lastMarkdownSnapshot: MarkdownSyncPayload = {};

function recordErrorLog(source: string, status: number, message: string): void {
  const cleanMsg = String(message || 'Lỗi không xác định').trim();
  if (!cleanMsg) return;
  const existing = readErrorLogs();
  const top = existing[0];
  // Avoid duplicating identical consecutive error messages (e.g. backend API + client sync)
  if (top && top.message === cleanMsg) {
    existing[0] = {
      ...top,
      source: source.startsWith('/api/') ? source : top.source,
      timestamp: formatNowVN(),
      status: source.startsWith('/api/') ? status : top.status,
      causeHint: diagnoseErrorCause(source.startsWith('/api/') ? status : top.status, cleanMsg),
    };
    writeErrorLogs(existing);
  } else {
    existing.unshift({
      timestamp: formatNowVN(),
      source,
      status,
      message: cleanMsg,
      causeHint: diagnoseErrorCause(status, cleanMsg),
    });
    writeErrorLogs(existing.slice(0, 30));
  }
  writeMarkdownReports(lastMarkdownSnapshot);
}

function buildScheduleDataMarkdown(payload: MarkdownSyncPayload): string {
  const nowStr = formatNowVN();
  const weekDays = Array.isArray(payload.weekDays) ? payload.weekDays : [];
  const employees = Array.isArray(payload.employees) ? payload.employees : [];
  const shifts = Array.isArray(payload.shifts) ? payload.shifts : [];
  const availability = payload.availability && typeof payload.availability === 'object' ? payload.availability : {};
  const events = Array.isArray(payload.events) ? payload.events : [];
  const weekDateSet = new Set(weekDays.map((d) => d.dateStr));
  const weekRangeText =
    weekDays.length > 0
      ? `${weekDays[0].dayShort} (${weekDays[0].displayDate}) – ${weekDays[weekDays.length - 1].dayShort} (${weekDays[weekDays.length - 1].displayDate})`
      : payload.currentMonday || getVietnamDefaultMonday();

  const lines: string[] = [];
  lines.push('# DỮ LIỆU XẾP LỊCH & PHÂN TÍCH THUẬT TOÁN (FOH Operations)');
  lines.push('');
  lines.push(`- **Cập nhật lúc:** ${nowStr}`);
  lines.push(`- **Tuần làm việc:** ${weekRangeText}`);
  lines.push(`- **Lần AI xếp gần nhất:** ${payload.lastScheduledAt || 'Chưa chạy AI xếp ca'}`);
  lines.push(`- **Tổng số nhân sự:** ${employees.length} người`);
  lines.push('');

  // Section 1: Staff roster
  lines.push('## 1. Thông tin nhân sự xếp lịch');
  lines.push('');
  if (employees.length === 0) {
    lines.push('_Chưa có nhân sự nào trong danh sách. Thêm nhân sự bằng nút **+ Thêm người** trong ứng dụng hoặc đồng bộ từ `/form`._');
  } else {
    lines.push('| STT | Họ và tên | Mã ID (Form) | Hợp đồng | Ngày/tuần | Giờ mục tiêu | Vị trí chuyên môn | Ghi chú |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- | --- |');
    employees.forEach((emp, idx) => {
      const skills = (emp.skills || [])
        .filter((s) => s !== 'OFF')
        .map(normalizeRoleLabel)
        .join(', ');
      const daysPerWeek = emp.daysPerWeek ?? (emp.contractType === 'FT' ? 6 : 5);
      lines.push(
        `| ${idx + 1} | ${escapeMdCell(emp.name)} | ${escapeMdCell(emp.staffCode || '—')} | ${escapeMdCell(emp.contractType)} | ${daysPerWeek} | ${emp.targetHours ?? daysPerWeek * 8}h | ${escapeMdCell(skills || 'Chưa gắn')} | ${escapeMdCell(emp.note || '—')} |`
      );
    });
  }
  lines.push('');

  // Section 2: Weekly hours & OFF summary per staff
  lines.push('## 2. Thống kê giờ công & ngày OFF tuần');
  lines.push('');
  if (employees.length === 0 || weekDays.length === 0) {
    lines.push('_Chưa có dữ liệu tuần để thống kê._');
  } else {
    lines.push('| Nhân sự | Hợp đồng | Ca làm | Ngày đi làm | Ngày OFF | Tổng giờ | Kiểm tra tối thiểu 1 OFF |');
    lines.push('| --- | --- | --- | --- | --- | --- | --- |');
    for (const emp of employees) {
      const empWeekShifts = shifts.filter(
        (s) => s.employeeId === emp.id && weekDateSet.has(s.date)
      );
      const workShifts = empWeekShifts.filter((s) => s.role !== 'OFF');
      const workDays = new Set(workShifts.map((s) => s.date)).size;
      const offDays = Math.max(0, weekDays.length - workDays);
      const totalHours = workShifts.reduce(
        (sum, s) => sum + getShiftHoursServer(s.role, s.startTime, s.endTime),
        0
      );
      const offStatus = offDays >= 1 ? `Đạt (${offDays} ngày OFF)` : 'Cảnh báo: 0 ngày OFF';
      lines.push(
        `| ${escapeMdCell(emp.name)} | ${escapeMdCell(emp.contractType)} | ${workShifts.length} | ${workDays}/${weekDays.length} | ${offDays} | ${totalHours.toFixed(1)}h | ${offStatus} |`
      );
    }
  }
  lines.push('');

  // Section 3: Availability data
  lines.push('## 3. Dữ liệu Đăng ký thời gian');
  lines.push('');
  if (employees.length === 0 || weekDays.length === 0) {
    lines.push('_Chưa có dữ liệu đăng ký thời gian._');
  } else {
    const headerCols = weekDays.map((d) => `${d.dayShort} ${d.displayDate}`);
    lines.push(`| Nhân sự | ${headerCols.join(' | ')} |`);
    lines.push(`| --- | ${headerCols.map(() => '---').join(' | ')} |`);
    for (const emp of employees) {
      const cells = weekDays.map((day) => {
        const av = availability[`${emp.id}_${day.dateStr}`];
        if (!av) return 'Chưa gửi form';
        if (!av.available) {
          return av.note ? `OFF (${escapeMdCell(av.note)})` : 'BẬN / OFF';
        }
        const slots =
          Array.isArray(av.slots) && av.slots.length > 0
            ? av.slots
            : [{ startTime: av.startTime, endTime: av.endTime, role: av.role }];
        const slotText = slots
          .map(
            (sl) =>
              `${sl.startTime}-${sl.endTime}${sl.role ? ` (${normalizeRoleLabel(sl.role)})` : ''}`
          )
          .join(' & ');
        return escapeMdCell(av.note ? `${slotText} · ${av.note}` : slotText);
      });
      lines.push(`| ${escapeMdCell(emp.name)} | ${cells.join(' | ')} |`);
    }
  }
  lines.push('');

  // Section 4: Daily schedule details + coverage check
  lines.push('## 4. Chi tiết Lịch xếp & Kiểm tra định biên theo từng ngày');
  lines.push('');
  if (weekDays.length === 0) {
    lines.push('_Chưa có khung ngày trong tuần._');
  } else {
    const empMap = new Map(employees.map((e) => [e.id, e]));
    for (const day of weekDays) {
      const dayShifts = shifts.filter((s) => s.date === day.dateStr);
      const dayEvents = events.filter((ev) => ev.date === day.dateStr);
      const roleCounts = new Map<string, number>();
      for (const s of dayShifts) {
        const role = normalizeRoleLabel(s.role);
        if (role !== 'OFF') {
          roleCounts.set(role, (roleCounts.get(role) ?? 0) + 1);
        }
      }
      const missingRoles = MANDATORY_DAILY_ROLES.filter(
        (r) => (roleCounts.get(r) ?? 0) < 1
      );

      lines.push(`### ${day.dayFull} (${day.displayDate})`);
      lines.push(
        `- **Định biên bắt buộc (1 Host, 1 Service, 1 Booking, 1 Cashier, 1 Shift leader):** ${
          missingRoles.length === 0
            ? 'ĐỦ 5/5 vị trí'
            : `THIẾU: ${missingRoles.join(', ')}`
        }`
      );
      if (dayEvents.length > 0) {
        lines.push(
          `- **Sự kiện (+ SK):** ${dayEvents
            .map((e) => `${escapeMdCell(e.title)} (${e.startTime}–${e.endTime})`)
            .join('; ')}`
        );
      }

      if (dayShifts.length === 0) {
        lines.push('- _Chưa có ca làm nào được xếp._');
      } else {
        lines.push('');
        lines.push('| Nhân sự | Khung giờ | Vị trí | Hình thức | Ghi chú |');
        lines.push('| --- | --- | --- | --- | --- |');
        for (const s of dayShifts) {
          const empName = empMap.get(s.employeeId)?.name ?? s.employeeId;
          const role = normalizeRoleLabel(s.role);
          const timeText = role === 'OFF' ? 'OFF cả ngày' : `${s.startTime}–${s.endTime}`;
          const posText = s.subLabel ? `${role} (${s.subLabel})` : role;
          const origin = s.isManual
            ? 'Chỉnh tay (giữ cố định)'
            : s.isOverBudget
              ? 'AI (Dư định biên)'
              : 'AI xếp';
          lines.push(
            `| ${escapeMdCell(empName)} | ${timeText} | ${escapeMdCell(posText)} | ${origin} | ${escapeMdCell(s.note || '—')} |`
          );
        }
      }
      lines.push('');
    }
  }

  // Section 5: Scheduling algorithm analysis & current week assessment
  lines.push('## 5. Phân tích cách xếp lịch (Quy trình AI + Bộ đối soát quy tắc)');
  lines.push('');
  lines.push('### A. Nguyên tắc & Kiến trúc xếp lịch');
  lines.push('1. **Luồng AI 2 bước tuần tự:**');
  lines.push('   - **Bước 1 (`/api/ai-review-availability`):** AI (`gemini-4-hydrogen`) đọc toàn bộ dữ liệu bên tab *Đăng ký thời gian* (trạng thái rảnh/bận, đa khung giờ `Ca 1 / Ca 2`, vị trí ưu tiên, ghi chú cá nhân, sự kiện `+ SK`) để phát hiện trước những ngày thiếu người.');
  lines.push('   - **Bước 2 (`/api/ai-schedule` + `reconcileAiSchedule`):** AI đề xuất phương án xếp ca, sau đó bộ đối soát quy tắc (`src/utils/autoScheduler.ts`) kiểm tra và hiệu chỉnh nghiêm ngặt trước khi lưu.');
  lines.push('2. **Ràng buộc cứng bắt buộc:**');
  lines.push('   - **Chỉ sử dụng 6 khung giờ chuẩn:** `06:00–10:00` (4h), `10:00–14:00` (4h), `18:00–22:00` (4h), `06:00–14:00` (8h), `10:00–18:00` (8h), `14:00–22:00` (8h).');
  lines.push('   - **Định biên tối thiểu mỗi ngày:** Đủ **1 Host, 1 Service, 1 Booking, 1 Cashier (`Cashier dining`), 1 Shift leader**.');
  lines.push('   - **Ngày nghỉ OFF bắt buộc:** Mọi nhân viên luôn có **tối thiểu 1 ngày OFF / tuần** (làm tối đa 6/7 ngày), ưu tiên đúng ngày đã đăng ký `BẬN / OFF` hoặc ghi chú nghỉ cố định.');
  lines.push('   - **Khóa chỉnh tay (`isManual`):** Mọi ca do quản lý chỉnh tay đều được giữ nguyên tuyệt đối.');
  lines.push('3. **Chiến lược tự xử lý thiếu người 4 tầng (khi tổng người rảnh ít hơn định biên):**');
  lines.push('   - **Tầng 1 & 1.5:** Ưu tiên nhân sự rảnh đúng kỹ năng; nếu thừa ở một vị trí khác (ví dụ nhiều `Service`), điều chuyển sang vị trí còn thiếu nếu có kỹ năng.');
  lines.push('   - **Tầng 2 & 2.5 (Điều phối chéo):** Khi thiếu đúng chuyên môn, chọn người có độ tương thích cao nhất (`Shift leader ↔ Booking/Cashier`, `Host ↔ Service`, `Service ↔ Dọn bàn/Host`).');
  lines.push('   - **Tầng 2.8:** Tận dụng đề xuất của AI cho nhân sự chưa gửi form (vẫn tôn trọng ngày `BẬN / OFF` và giữ tối thiểu 1 ngày OFF).');
  lines.push('   - **Tầng 3a (Kiêm ca 4h / Tách ca):** Ghép thêm ca 4h không trùng giờ (tổng ≤ 12h/ngày) hoặc tách ca `06:00–14:00` thành `06:00–10:00` + `10:00–14:00` cho 2 vị trí khác nhau mà không làm mất ngày OFF.');
  lines.push('   - **Tầng 3b & 4 (Tăng cường):** Tăng cường nhân sự còn quỹ nghỉ (đánh dấu `Dư định biên`) nhưng luôn chặn trần tối đa 6 ngày làm/tuần để không ai bị mất ngày OFF.');
  lines.push('');

  lines.push('### B. Phân tích kết quả xếp lịch tuần này');
  lines.push(`- **Đánh giá Bước 1 (AI đọc Đăng ký thời gian):** ${payload.aiReviewSummary || 'Chưa có dữ liệu phân tích từ AI.'}`);
  if (Array.isArray(payload.aiTightDays) && payload.aiTightDays.length > 0) {
    lines.push(`- **Ngày dự báo thiếu nhân sự:** ${payload.aiTightDays.join(' | ')}`);
  }
  lines.push(`- **Kết quả Bước 2 (AI xếp Lịch xếp):** ${payload.aiSummary || 'Chưa chạy AI xếp ca cho tuần này.'}`);
  if (Array.isArray(payload.aiShortageNotes) && payload.aiShortageNotes.length > 0) {
    lines.push('- **Các điều chỉnh bù thiếu nhân sự đã áp dụng:**');
    for (const note of payload.aiShortageNotes) {
      lines.push(`  - ${note}`);
    }
  }
  if (Array.isArray(payload.aiCoverageGaps) && payload.aiCoverageGaps.length > 0) {
    lines.push('- **Vị trí vẫn chưa đủ định biên sau tối ưu:**');
    for (const gap of payload.aiCoverageGaps) {
      lines.push(`  - **${gap.dayLabel}:** ${gap.missing.join(', ')}`);
    }
  } else if (employees.length > 0 && shifts.length > 0) {
    lines.push('- **Đánh giá định biên tuần:** Tất cả các ngày đã xếp đều đáp ứng tối thiểu 5 vị trí bắt buộc (1 Host, 1 Service, 1 Booking, 1 Cashier, 1 Shift leader).');
  }
  lines.push('');

  return lines.join('\n');
}

function buildScheduleErrorsMarkdown(payload: MarkdownSyncPayload): string {
  const nowStr = formatNowVN();
  const weekDays = Array.isArray(payload.weekDays) ? payload.weekDays : [];
  const employees = Array.isArray(payload.employees) ? payload.employees : [];
  const shifts = Array.isArray(payload.shifts) ? payload.shifts : [];
  const availability = payload.availability && typeof payload.availability === 'object' ? payload.availability : {};
  const weekDateSet = new Set(weekDays.map((d) => d.dateStr));
  const empMap = new Map(employees.map((e) => [e.id, e]));

  const diagnostics: Array<{ level: string; target: string; detail: string; reason: string }> = [];

  // 1. Mandatory daily coverage check (only report if shifts already exist for that week)
  const hasAnyWeekShift = shifts.some((s) => weekDateSet.has(s.date));
  if (hasAnyWeekShift && weekDays.length > 0) {
    for (const day of weekDays) {
      const counts = new Map<string, number>();
      for (const s of shifts) {
        if (s.date === day.dateStr) {
          const role = normalizeRoleLabel(s.role);
          if (role !== 'OFF') counts.set(role, (counts.get(role) ?? 0) + 1);
        }
      }
      const missing = MANDATORY_DAILY_ROLES.filter((r) => (counts.get(r) ?? 0) < 1);
      if (missing.length > 0) {
        diagnostics.push({
          level: 'Thiếu định biên',
          target: `${day.dayShort} ${day.displayDate}`,
          detail: `Thiếu vị trí bắt buộc: ${missing.join(', ')}`,
          reason:
            'Số nhân sự đăng ký rảnh trong ngày ít hơn 5 người hoặc chưa có người đủ điều kiện kiêm/tách ca cho vị trí này.',
        });
      }
    }
  }

  // 2. Per-cell shift conflict check (overlap, >12h, OFF conflict)
  for (const emp of employees) {
    let workDayCount = 0;
    for (const day of weekDays) {
      const cellShifts = shifts.filter(
        (s) => s.employeeId === emp.id && s.date === day.dateStr
      );
      const workShifts = cellShifts.filter((s) => s.role !== 'OFF');
      const offShifts = cellShifts.filter((s) => s.role === 'OFF');
      if (workShifts.length > 0) workDayCount++;

      if (offShifts.length > 0 && workShifts.length > 0) {
        diagnostics.push({
          level: 'Xung đột ca',
          target: `${emp.name} (${day.dayShort} ${day.displayDate})`,
          detail: 'Vừa có ca làm vừa có trạng thái OFF trong cùng một ngày',
          reason: 'Chỉnh sửa thủ công để lại cả ca làm và nhãn OFF trong cùng ô.',
        });
      }

      const dayHours = workShifts.reduce(
        (sum, s) => sum + getShiftHoursServer(s.role, s.startTime, s.endTime),
        0
      );
      if (dayHours > 12) {
        diagnostics.push({
          level: 'Vượt giờ ngày',
          target: `${emp.name} (${day.dayShort} ${day.displayDate})`,
          detail: `Tổng giờ làm trong ngày đạt ${dayHours.toFixed(1)}h (> 12h)`,
          reason: 'Ghép nhiều ca trong cùng ngày vượt quá ngưỡng an toàn 12 giờ/ngày.',
        });
      }

      const intervals = workShifts.map((s) => {
        const start = timeToMinutesServer(s.startTime);
        let end = timeToMinutesServer(s.endTime);
        if (end <= start) end += 24 * 60;
        return { start, end, label: `${s.startTime}-${s.endTime}` };
      });
      let overlapPair: string | null = null;
      for (let i = 0; i < intervals.length; i++) {
        for (let j = i + 1; j < intervals.length; j++) {
          if (intervals[i].start < intervals[j].end && intervals[j].start < intervals[i].end) {
            overlapPair = `${intervals[i].label} trùng ${intervals[j].label}`;
            break;
          }
        }
        if (overlapPair) break;
      }
      if (overlapPair) {
        diagnostics.push({
          level: 'Trùng giờ ca',
          target: `${emp.name} (${day.dayShort} ${day.displayDate})`,
          detail: overlapPair,
          reason: 'Hai ca làm việc trong cùng ngày có khung giờ chồng lấn nhau.',
        });
      }

      // 3. Invalid availability time window check
      const av = availability[`${emp.id}_${day.dateStr}`];
      if (av && av.available) {
        const slots =
          Array.isArray(av.slots) && av.slots.length > 0
            ? av.slots
            : [{ startTime: av.startTime, endTime: av.endTime }];
        for (const sl of slots) {
          if (timeToMinutesServer(sl.endTime) <= timeToMinutesServer(sl.startTime)) {
            diagnostics.push({
              level: 'Lỗi Đăng ký giờ',
              target: `${emp.name} (${day.dayShort} ${day.displayDate})`,
              detail: `Khung giờ không hợp lệ (${sl.startTime}–${sl.endTime})`,
              reason: 'Giờ kết thúc nhỏ hơn hoặc bằng giờ bắt đầu trong tab Đăng ký thời gian.',
            });
          }
        }
      }
    }

    if (hasAnyWeekShift && weekDays.length >= 7 && workDayCount >= 7) {
      diagnostics.push({
        level: 'Thiếu ngày OFF',
        target: emp.name,
        detail: `Đang bị xếp làm ${workDayCount}/7 ngày (0 ngày OFF)`,
        reason: 'Có ca chỉnh tay ép làm đủ 7 ngày trong tuần; quy tắc yêu cầu mỗi người tối thiểu 1 ngày OFF.',
      });
    }
  }

  // Also flag orphan shifts whose employeeId no longer exists
  for (const s of shifts) {
    if (weekDateSet.has(s.date) && !empMap.has(s.employeeId)) {
      diagnostics.push({
        level: 'Dữ liệu mồ côi',
        target: `${s.date} (${s.employeeId})`,
        detail: 'Tồn tại ca làm của nhân sự không còn trong danh sách',
        reason: 'Nhân sự có thể đã bị xóa hoặc dữ liệu đồng bộ chưa khớp ID.',
      });
    }
  }

  const runtimeLogs = readErrorLogs();

  const lines: string[] = [];
  lines.push('# BÁO LỖI & CHẨN ĐOÁN SỰ CỐ XẾP LỊCH');
  lines.push('');
  lines.push(`- **Cập nhật lúc:** ${nowStr}`);
  lines.push(`- **Số cảnh báo nghiệp vụ hiện tại:** ${diagnostics.length}`);
  lines.push(`- **Số lỗi hệ thống/AI đã ghi nhận:** ${runtimeLogs.length}`);
  lines.push('');

  lines.push('## 1. Lỗi & Cảnh báo nghiệp vụ trên lịch hiện tại');
  lines.push('');
  if (diagnostics.length === 0) {
    lines.push('_Không phát hiện xung đột lịch, lỗi khung giờ hay thiếu định biên nào trên dữ liệu hiện tại._');
  } else {
    lines.push('| Mức độ | Đối tượng / Ngày | Mô tả lỗi | Nguyên nhân |');
    lines.push('| --- | --- | --- | --- |');
    for (const d of diagnostics) {
      lines.push(
        `| ${escapeMdCell(d.level)} | ${escapeMdCell(d.target)} | ${escapeMdCell(d.detail)} | ${escapeMdCell(d.reason)} |`
      );
    }
  }
  lines.push('');

  lines.push('## 2. Nhật ký lỗi hệ thống / AI / Form (gần nhất ở trên)');
  lines.push('');
  if (runtimeLogs.length === 0) {
    lines.push('_Chưa ghi nhận lỗi máy chủ, lỗi khóa Gemini API hoặc lỗi kết nối nào._');
  } else {
    lines.push('| Thời gian | Nguồn / API | Mã | Nội dung lỗi | Nguyên nhân & Hướng xử lý |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const log of runtimeLogs) {
      lines.push(
        `| ${escapeMdCell(log.timestamp)} | ${escapeMdCell(log.source)} | ${log.status} | ${escapeMdCell(log.message)} | ${escapeMdCell(log.causeHint)} |`
      );
    }
  }
  lines.push('');

  return lines.join('\n');
}

function writeMarkdownReports(payload: MarkdownSyncPayload): {
  scheduleMarkdown: string;
  errorsMarkdown: string;
} {
  const scheduleMarkdown = buildScheduleDataMarkdown(payload);
  const errorsMarkdown = buildScheduleErrorsMarkdown(payload);
  try {
    fs.writeFileSync(SCHEDULE_DATA_MD_FILE, scheduleMarkdown, 'utf-8');
    fs.writeFileSync(SCHEDULE_ERRORS_MD_FILE, errorsMarkdown, 'utf-8');
  } catch (err) {
    console.error('Failed to write Markdown reports:', err);
  }
  return { scheduleMarkdown, errorsMarkdown };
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

function safeParseModelJson<T>(rawText: string, fallback: T): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  if (!cleaned) return fallback;
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const firstBrace = cleaned.indexOf('{');
    const lastBrace = cleaned.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

function extractGeminiErrorMeta(err: unknown): { status: number; rawMessage: string } {
  const errObj = err as { status?: number; code?: number; message?: string };
  const rawMessage = errObj?.message ?? String(err);
  let status =
    typeof errObj?.status === 'number'
      ? errObj.status
      : typeof errObj?.code === 'number'
        ? errObj.code
        : 500;

  // SDK often embeds JSON {"error":{"code":503,"status":"UNAVAILABLE",...}} inside message
  if (status === 500) {
    const codeMatch = rawMessage.match(/"code"\s*:\s*(\d{3})/);
    if (codeMatch) {
      status = Number(codeMatch[1]);
    } else if (rawMessage.includes('401') || rawMessage.includes('UNAUTHENTICATED')) {
      status = 401;
    } else if (rawMessage.includes('403') || rawMessage.includes('PERMISSION_DENIED')) {
      status = 403;
    } else if (rawMessage.includes('429') || rawMessage.includes('RESOURCE_EXHAUSTED')) {
      status = 429;
    } else if (rawMessage.includes('503') || rawMessage.includes('UNAVAILABLE')) {
      status = 503;
    }
  }
  return { status, rawMessage };
}

function isRetryableOverloadError(err: unknown): boolean {
  const { status, rawMessage } = extractGeminiErrorMeta(err);
  const lower = rawMessage.toLowerCase();
  return (
    status === 429 ||
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('resource_exhausted') ||
    lower.includes('timeout') ||
    lower.includes('fetch failed') ||
    lower.includes('econnreset')
  );
}

const AI_MODEL_CHAIN = ['gemini-4-hydrogen', 'gemini-3.5-flash-lite'] as const;

async function createJsonInteractionWithFallback(
  ai: GoogleGenAI,
  params: {
    input: string;
    systemInstruction: string;
    schema: Record<string, unknown>;
  }
): Promise<{ outputText: string; usedModel: string }> {
  let lastError: unknown;

  for (let mIdx = 0; mIdx < AI_MODEL_CHAIN.length; mIdx++) {
    const model = AI_MODEL_CHAIN[mIdx];
    const maxAttemptsPerModel = 2;

    for (let attempt = 1; attempt <= maxAttemptsPerModel; attempt++) {
      try {
        const interaction = await ai.interactions.create({
          model,
          input: params.input,
          system_instruction: params.systemInstruction,
          ...(model === 'gemini-4-hydrogen'
            ? { generation_config: { thinking_level: 'low' as const } }
            : {}),
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: params.schema,
          },
          store: false,
        });

        return {
          outputText: interaction.output_text ?? '{}',
          usedModel: model,
        };
      } catch (err) {
        lastError = err;
        const retryable = isRetryableOverloadError(err);
        if (!retryable) {
          // Non-retryable error (e.g. invalid API key 401/403 or bad schema 400) — fail immediately
          throw err;
        }
        if (attempt < maxAttemptsPerModel) {
          const jitter = Math.floor(Math.random() * 350);
          await new Promise((resolve) => setTimeout(resolve, 900 * attempt + jitter));
        }
      }
    }
    // Move to next fallback model in AI_MODEL_CHAIN when primary model is overloaded (503/429)
  }

  throw lastError;
}

function getFriendlyGeminiError(err: unknown): { status: number; message: string } {
  const { status, rawMessage } = extractGeminiErrorMeta(err);
  const lower = rawMessage.toLowerCase();

  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('access_token_type_unsupported') ||
    lower.includes('unauthenticated') ||
    lower.includes('permission_denied')
  ) {
    return {
      status: status === 403 ? 403 : 401,
      message:
        'Khóa Gemini API chưa hợp lệ hoặc chưa được cấp quyền. Vui lòng kiểm tra GEMINI_API_KEY trong phần Settings > Secrets.',
    };
  }

  if (status === 400) {
    return {
      status: 400,
      message:
        'Yêu cầu gửi tới AI không hợp lệ (400). Vui lòng kiểm tra lại dữ liệu lịch hoặc khóa API trong Settings > Secrets.',
    };
  }

  if (status === 503 || lower.includes('unavailable') || lower.includes('high demand')) {
    return {
      status: 503,
      message:
        'Máy chủ AI (gemini-4-hydrogen & dự phòng) đang quá tải tạm thời (503). Vui lòng đợi vài giây rồi bấm Xếp ca AI lại.',
    };
  }

  if (status === 429 || lower.includes('resource_exhausted')) {
    return {
      status: 429,
      message:
        'Hệ thống AI đang vượt hạn mức tạm thời (429). Vui lòng thử lại sau ít giây.',
    };
  }

  return {
    status: status >= 400 && status < 600 ? status : 500,
    message: `Lỗi kết nối khi gọi AI xếp ca (${status}): ${rawMessage.slice(0, 180)}`,
  };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Initialize .md report files at startup if missing
  if (!fs.existsSync(SCHEDULE_DATA_MD_FILE) || !fs.existsSync(SCHEDULE_ERRORS_MD_FILE)) {
    writeMarkdownReports(lastMarkdownSnapshot);
  }

  // Step 1: AI inspects the "Đăng ký thời gian" tab first before scheduling
  app.post('/api/ai-review-availability', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      const msg =
        'Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra khóa API trong Settings > Secrets.';
      recordErrorLog('/api/ai-review-availability', 500, msg);
      res.status(500).json({ error: msg });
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
      const msg =
        'Thiếu danh sách nhân sự hoặc ngày trong tuần để kiểm tra đăng ký thời gian.';
      recordErrorLog('/api/ai-review-availability', 400, msg);
      res.status(400).json({ error: msg });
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
Bước 1: Hãy ĐỌC KỸ toàn bộ bảng "Đăng ký thời gian" (weekAvailability), các khung giờ & vị trí ưu tiên (preferredSlots), ghi chú từng ngày (availabilityNote), ghi chú hồ sơ (profileNote), và các ngày sự kiện để nắm tình hình nhân sự rảnh/bận trước khi xếp ca.
Hãy kiểm tra xem:
- Có bao nhiêu người đăng ký rảnh mỗi ngày?
- Ngày nào thiếu vị trí bắt buộc (1 Host, 1 Service, 1 Booking, 1 Cashier, 1 Shift leader) hoặc nhân sự chưa có ngày OFF (mỗi người bắt buộc được nghỉ tối thiểu 1 ngày OFF/tuần)?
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

      const { outputText, usedModel } = await createJsonInteractionWithFallback(ai, {
        input: `Hãy kiểm tra và tóm tắt dữ liệu bên tab "Đăng ký thời gian" cho tuần ${weekDays[0]?.displayDate} – ${weekDays[weekDays.length - 1]?.displayDate} trước khi xếp lịch.\nDữ liệu:\n${JSON.stringify({
          requiredPerDay: { Host: 1, Service: 1, Booking: 1, Cashier: 1, 'Shift leader': 1 },
          minOffDaysPerEmployeePerWeek: 1,
          events: events.filter((e) => weekDateSet.has(e.date)),
          staffAndAvailability: compactAvailability,
        })}`,
        systemInstruction: reviewInstruction,
        schema: {
          type: 'object',
          properties: {
            overview: {
              type: 'string',
              description:
                '1-2 câu tiếng Việt tóm tắt những gì AI đã đọc được từ Đăng ký thời gian (số người rảnh, ngày thiếu người, lưu ý đặc biệt).',
            },
            tightDays: {
              type: 'array',
              items: { type: 'string' },
              description:
                'Các ngày dự kiến thiếu người hoặc cần điều phối chéo (ví dụ "T6 11/12: ít người rảnh Booking").',
            },
          },
          required: ['overview'],
        },
      });

      const parsed = safeParseModelJson<{
        overview?: string;
        tightDays?: string[];
      }>(outputText, {});

      res.json({
        overview: parsed.overview ?? '',
        tightDays: Array.isArray(parsed.tightDays) ? parsed.tightDays : [],
        usedModel,
      });
    } catch (err) {
      const friendly = getFriendlyGeminiError(err);
      recordErrorLog('/api/ai-review-availability', friendly.status, friendly.message);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  // Step 2: AI schedules shifts onto "Lịch xếp" based on the inspected "Đăng ký thời gian"
  app.post('/api/ai-schedule', async (req, res) => {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      const msg =
        'Chưa cấu hình GEMINI_API_KEY trên máy chủ. Vui lòng kiểm tra khóa API trong Settings > Secrets.';
      recordErrorLog('/api/ai-schedule', 500, msg);
      res.status(500).json({ error: msg });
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
      const msg = 'Thiếu danh sách nhân sự hoặc ngày trong tuần để xếp ca.';
      recordErrorLog('/api/ai-schedule', 400, msg);
      res.status(400).json({ error: msg });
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
Nhiệm vụ của bạn là căn cứ vào bảng "Đăng ký thời gian" (weekAvailability, preferredSlots), hồ sơ nhân sự (skills, daysPerWeek, profileNote), các ca đã khóa chỉnh tay (manualLockedShifts), và danh sách sự kiện (+ SK) để xếp lịch sang trang "Lịch xếp".

QUY TẮC BẮT BUỘC:
1. CHỈ ĐƯỢC XẾP 6 KHUNG GIỜ CỐ ĐỊNH SAU (không tự ý tạo giờ khác):
   - 06:00 đến 10:00 (4h)
   - 10:00 đến 14:00 (4h)
   - 18:00 đến 22:00 (4h)
   - 06:00 đến 14:00 (8h)
   - 10:00 đến 18:00 (8h)
   - 14:00 đến 22:00 (8h)
   Nếu nhân viên nghỉ thì trả về role: "OFF", startTime: "00:00", endTime: "00:00".

2. ĐỊNH BIÊN MỖI NGÀY LÀM (tính tổng cả ca manualLockedShifts + ca bạn xếp):
   Mỗi ngày trong tuần PHẢI CÓ ĐỦ 5 VỊ TRÍ SAU:
   - 1 Host
   - 1 Service (có thể xếp thêm Service nếu vẫn còn nhân sự rảnh trong định mức tuần)
   - 1 Booking
   - 1 Cashier (subLabel: "Cashier dining")
   - 1 Shift leader

3. MỖI NGƯỜI BẮT BUỘC ĐƯỢC 1 NGÀY OFF / TUẦN:
   - Trong 7 ngày của tuần, MỌI nhân viên PHẢI có ít nhất 1 ngày OFF (làm tối đa 6 ngày/tuần, không bao giờ xếp 7/7 ngày làm cho một người).
   - Nếu nhân viên đã đăng ký BẬN / OFF hoặc có ghi chú nghỉ cố định ngày nào thì ưu tiên cho họ OFF đúng ngày đó. Nếu họ đăng ký rảnh cả 7 ngày hoặc chưa đăng ký, hãy chủ động chọn luân phiên cho mỗi người 1 ngày OFF khác nhau trong tuần để không bị thiếu hụt cùng ngày.

4. TÔN TRỌNG KHÓA CHỈNH TAY:
   - Bất kỳ ngày nào của nhân viên đã có manualLockedShifts (mảng không rỗng) thì KHÔNG xuất lại ca cho nhân viên+ngày đó trong assignments (giữ nguyên chỉnh tay).
   - Chỉ xếp ca cho các ô (employeeId, date) có manualLockedShifts rỗng.

5. CHIẾN LƯỢC XẾP LỊCH THEO THỨ TỰ ƯU TIÊN (TỰ ĐỘNG XỬ LÝ KHI THIẾU NGƯỜI):
   - Mức 1 (Đủ người): Xếp đúng khung giờ & vị trí ưu tiên trong preferredSlots khi registeredAvailable === true, đúng role trong skills, tổng ngày làm <= min(daysPerWeek, 6) và luôn giữ >= 1 ngày OFF.
   - Mức 2 (Thiếu người đúng chuyên môn): Điều phối chéo nhân sự đang rảnh sang vị trí còn thiếu (ưu tiên Shift leader <-> Booking/Cashier, Host <-> Service, Service <-> Dọn bàn/Host), ghi note: "Hỗ trợ chéo vị trí khi thiếu người".
   - Mức 3 (Thiếu số người trong ngày): Có thể tách một nhân sự đang làm trong ngày thành 2 ca 4h không trùng giờ (tổng <= 12h/ngày) để kiêm 2 vị trí khác nhau (ghi note: "Kiêm 2 ca 4h khi thiếu người"), nhưng TUYỆT ĐỐI KHÔNG lấy mất ngày OFF duy nhất trong tuần của nhân viên.

6. TRẢ VỀ JSON CHUẨN SCHEMA:
   - assignments: danh sách phân ca cho từng cặp (employeeId, date) CHƯA bị khóa manualLockedShifts.
   - summary: 1-2 câu tóm tắt ngắn gọn bằng tiếng Việt về kết quả xếp ca (nêu rõ đã đảm bảo 1 Host, 1 Service, 1 Booking, 1 Cashier, 1 Shift leader mỗi ngày và mỗi người đều có ngày OFF).`;

    const promptPayload = {
      standardAllowedSlots: STANDARD_SLOTS,
      requiredMinimumPerDay: {
        Host: 1,
        Service: 1,
        Booking: 1,
        Cashier: 1,
        'Shift leader': 1,
      },
      minOffDaysPerEmployeePerWeek: 1,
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

      const { outputText, usedModel } = await createJsonInteractionWithFallback(ai, {
        input: `Bước 2: Căn cứ vào bảng "Đăng ký thời gian" đã kiểm tra ở trên${availabilityAuditSummary ? ` (${availabilityAuditSummary})` : ''}, hãy xếp lịch sang trang "Lịch xếp" cho tuần từ ${weekDays[0]?.displayDate} đến ${weekDays[weekDays.length - 1]?.displayDate}. Đảm bảo mỗi ngày đủ 1 Host, 1 Service, 1 Booking, 1 Cashier, 1 Shift leader và mỗi nhân viên đều có ít nhất 1 ngày OFF trong tuần.\nDữ liệu đầu vào:\n${JSON.stringify(promptPayload)}`,
        systemInstruction,
        schema: {
          type: 'object',
          properties: {
            assignments: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  employeeId: { type: 'string' },
                  date: { type: 'string' },
                  role: {
                    type: 'string',
                    description:
                      'One of: Service, Host, Cashier, Shift leader, Booking, Dọn bàn, BKT shipper, Training, OFF',
                  },
                  subLabel: { type: 'string' },
                  startTime: { type: 'string' },
                  endTime: { type: 'string' },
                  isOverBudget: { type: 'boolean' },
                  note: { type: 'string' },
                },
                required: ['employeeId', 'date', 'role', 'startTime', 'endTime'],
              },
            },
            summary: { type: 'string' },
          },
          required: ['assignments'],
        },
      });

      const parsed = safeParseModelJson<{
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
      }>(outputText, { assignments: [] });

      res.json({
        assignments: Array.isArray(parsed.assignments) ? parsed.assignments : [],
        summary: parsed.summary ?? '',
        usedModel,
      });
    } catch (err) {
      const friendly = getFriendlyGeminiError(err);
      recordErrorLog('/api/ai-schedule', friendly.status, friendly.message);
      res.status(friendly.status).json({ error: friendly.message });
    }
  });

  // Email + Password Authentication API (Bearer token in client memory, scrypt salted hashes)
  app.post('/api/auth/login', (req, res) => {
    const body = (req.body ?? {}) as Record<string, unknown>;
    const rawEmail = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';

    if (!rawEmail || !password || rawEmail.length > 200 || password.length > 128) {
      res.status(400).json({ error: 'Vui lòng nhập đầy đủ email và mật khẩu.' });
      return;
    }

    const envAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const envAdminPassword = process.env.ADMIN_PASSWORD;
    if (
      envAdminEmail &&
      envAdminPassword &&
      timingSafeEqualText(rawEmail, envAdminEmail) &&
      timingSafeEqualText(password, envAdminPassword)
    ) {
      const user: SessionUser = {
        id: 'admin_env',
        email: envAdminEmail,
        displayName: envAdminEmail.split('@')[0],
      };
      const token = signAuthToken(user);
      res.json({ ok: true, token, user });
      return;
    }

    const accounts = readAuthAccounts();
    const matched = accounts.find((acc) => acc.email.toLowerCase() === rawEmail);
    if (!matched || !verifyPasswordScrypt(password, matched.salt, matched.passwordHash)) {
      res.status(401).json({ error: 'Email hoặc mật khẩu chưa chính xác.' });
      return;
    }

    const user: SessionUser = {
      id: matched.id,
      email: matched.email,
      displayName: matched.displayName,
    };
    const token = signAuthToken(user);
    res.json({ ok: true, token, user });
  });

  app.post('/api/auth/register', (_req, res) => {
    res.status(403).json({ error: 'Tính năng đăng ký tài khoản đã bị tắt.' });
  });

  app.get('/api/auth/me', (req, res) => {
    const header = req.headers.authorization;
    const token =
      typeof header === 'string' && header.startsWith('Bearer ')
        ? header.slice(7).trim()
        : '';
    const user = token ? verifyAuthToken(token) : null;
    if (!user) {
      res.status(401).json({ authenticated: false, error: 'Chưa đăng nhập hoặc phiên đã hết hạn.' });
      return;
    }
    res.json({ authenticated: true, user });
  });

  app.post('/api/auth/logout', (_req, res) => {
    res.json({ ok: true });
  });

  // Staff Roster Sync & ID Verification for /form
  app.options('/api/staff-roster', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.sendStatus(204);
  });

  app.get('/api/staff-roster', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const roster = readStoredRoster();
    res.json({
      employees: roster.map(({ id, name, contractType, skills, targetHours, daysPerWeek }) => ({
        id,
        name,
        contractType,
        skills,
        targetHours,
        daysPerWeek,
      })),
    });
  });

  app.put('/api/staff-roster', (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const rawList = Array.isArray(req.body?.employees) ? req.body.employees : [];
    const existingRoster = readStoredRoster();
    const existingCodeById = new Map<string, string>();
    const existingCodeByName = new Map<string, string>();
    for (const prev of existingRoster) {
      if (prev.id && isValidStaffCodeServer(prev.staffCode)) {
        existingCodeById.set(prev.id, normalizeStaffCodeServer(prev.staffCode));
      }
      const normName = normalizeVietnameseKey(prev.name);
      if (normName && isValidStaffCodeServer(prev.staffCode)) {
        existingCodeByName.set(normName, normalizeStaffCodeServer(prev.staffCode));
      }
    }

    const sanitized: StoredStaffMember[] = rawList
      .filter((item: unknown): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item) => {
        const id = typeof item.id === 'string' ? item.id.trim().slice(0, 80) : '';
        const name = typeof item.name === 'string' ? item.name.trim().slice(0, 120) : '';
        const normName = normalizeVietnameseKey(name);
        const lockedCode =
          (id ? existingCodeById.get(id) : undefined) ??
          (normName ? existingCodeByName.get(normName) : undefined);
        return {
          id,
          staffCode: lockedCode ?? normalizeStaffCodeServer(item.staffCode),
          name,
          contractType: item.contractType === 'PT' ? 'PT' : 'FT',
          skills: Array.isArray(item.skills)
            ? item.skills.filter((s): s is string => typeof s === 'string').slice(0, 12)
            : ['Service'],
          targetHours: typeof item.targetHours === 'number' && Number.isFinite(item.targetHours) ? item.targetHours : 48,
          daysPerWeek: typeof item.daysPerWeek === 'number' && Number.isFinite(item.daysPerWeek) ? item.daysPerWeek : undefined,
          note: typeof item.note === 'string' && item.note.trim() ? item.note.trim().slice(0, 240) : undefined,
        };
      })
      .filter((item) => item.id && item.name && isValidStaffCodeServer(item.staffCode));

    writeStoredRoster(sanitized);
    res.json({ ok: true, count: sanitized.length });
  });

  app.options('/api/staff-roster/verify', (_req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.sendStatus(204);
  });

  app.post('/api/staff-roster/verify', (req, res) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    const body = (req.body ?? {}) as Record<string, unknown>;
    const employeeId = typeof body.employeeId === 'string' ? body.employeeId.trim() : '';
    const employeeName = typeof body.employeeName === 'string' ? body.employeeName.trim() : '';
    const staffCode = normalizeStaffCodeServer(body.staffCode);

    const roster = readStoredRoster();
    if (roster.length === 0) {
      res.status(400).json({
        valid: false,
        error: 'Chưa có danh sách nhân sự trong hệ thống.',
      });
      return;
    }

    const normTargetName = normalizeVietnameseKey(employeeName);
    const matchedEmp =
      (employeeId ? roster.find((emp) => emp.id === employeeId) : undefined) ??
      (normTargetName ? roster.find((emp) => normalizeVietnameseKey(emp.name) === normTargetName) : undefined);

    if (!matchedEmp) {
      res.status(403).json({
        valid: false,
        error: 'Tên nhân sự không tồn tại trong danh sách hệ thống.',
      });
      return;
    }

    if (!isValidStaffCodeServer(staffCode)) {
      res.status(400).json({
        valid: false,
        error: "ID phải gồm 8 chữ & số và có dấu '-' (ví dụ: A7K2-9M4P).",
      });
      return;
    }

    if (normalizeStaffCodeServer(matchedEmp.staffCode) !== staffCode) {
      res.status(403).json({
        valid: false,
        error: 'ID nhân sự không khớp với nhân sự đã chọn.',
      });
      return;
    }

    res.json({
      ok: true,
      valid: true,
      employee: {
        id: matchedEmp.id,
        name: matchedEmp.name,
      },
    });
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

    const requestedEmployeeId =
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
    const requestedEmployeeName = rawName.trim().slice(0, 120);
    const submittedStaffCode = normalizeStaffCodeServer(
      body.staffCode ?? body.idCode ?? body.employeeCode
    );

    if (!requestedEmployeeName && !requestedEmployeeId) {
      res.status(400).json({
        error: 'Vui lòng chọn họ và tên nhân sự trước khi gửi form.',
      });
      return;
    }

    const roster = readStoredRoster();
    if (roster.length === 0) {
      res.status(400).json({
        error: 'Hệ thống chưa có danh sách nhân sự. Quản lý cần thêm nhân sự trước khi điền form.',
      });
      return;
    }

    const requestedNormName = normalizeVietnameseKey(requestedEmployeeName);
    const matchedRosterEmp =
      (requestedEmployeeId
        ? roster.find((emp) => emp.id === requestedEmployeeId)
        : undefined) ??
      (requestedNormName
        ? roster.find((emp) => normalizeVietnameseKey(emp.name) === requestedNormName)
        : undefined);

    if (!matchedRosterEmp) {
      res.status(403).json({
        error: 'Tên nhân sự không nằm trong danh sách nhân sự hiện tại. Vui lòng chọn đúng tên nhân sự.',
      });
      return;
    }

    if (
      requestedNormName &&
      normalizeVietnameseKey(matchedRosterEmp.name) !== requestedNormName
    ) {
      res.status(403).json({
        error: 'Tên nhân sự không khớp với hồ sơ trong hệ thống.',
      });
      return;
    }

    if (!isValidStaffCodeServer(submittedStaffCode)) {
      res.status(400).json({
        error: "Vui lòng nhập ID nhân sự hợp lệ (gồm 8 chữ & số và có dấu '-', ví dụ: A7K2-9M4P).",
      });
      return;
    }

    if (normalizeStaffCodeServer(matchedRosterEmp.staffCode) !== submittedStaffCode) {
      res.status(403).json({
        error: 'ID nhân sự không đúng với tên nhân sự đã chọn. Chỉ khi nhập đúng tên và đúng ID mới được gửi form.',
      });
      return;
    }

    const employeeId = matchedRosterEmp.id;
    const employeeName = matchedRosterEmp.name;

    const weekMonday = isValidIsoDate(body.weekMonday)
      ? body.weekMonday
      : getVietnamDefaultMonday();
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

      const mapRoleName = (raw?: unknown) => {
        if (typeof raw !== 'string') return undefined;
        const trimmed = raw.trim().slice(0, 40);
        if (!trimmed) return undefined;
        return /^server$/i.test(trimmed) ? 'Service' : trimmed;
      };

      const rawSlots = Array.isArray(v.slots) ? v.slots : [];
      const cleanSlots: FormSlotAvailability[] = rawSlots
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .slice(0, 3)
        .map((sl) => ({
          startTime: normalizeHHMM(sl.startTime, '06:00'),
          endTime: normalizeHHMM(sl.endTime, '14:00'),
          role: mapRoleName(sl.role),
        }));

      const primaryStart =
        cleanSlots[0]?.startTime ?? normalizeHHMM(v.startTime, '06:00');
      const primaryEnd =
        cleanSlots[0]?.endTime ?? normalizeHHMM(v.endTime, '14:00');
      const primaryRole = cleanSlots[0]?.role ?? mapRoleName(v.role);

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
        const targetDate = isValidIsoDate(k)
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
        let dateStr = isValidIsoDate(d.dateStr)
          ? d.dateStr
          : isValidIsoDate(d.date)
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

    const submittedAt = formatNowVN();
    const normName = normalizeVietnameseKey(employeeName);
    const id = `${employeeId}__${weekMonday}`;

    const record: StoredFormSubmission = {
      id,
      employeeId,
      staffCode: matchedRosterEmp.staffCode,
      employeeName,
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

  app.get('/api/schedule-markdown', (_req, res) => {
    const scheduleMarkdown = fs.existsSync(SCHEDULE_DATA_MD_FILE)
      ? fs.readFileSync(SCHEDULE_DATA_MD_FILE, 'utf-8')
      : buildScheduleDataMarkdown(lastMarkdownSnapshot);
    const errorsMarkdown = fs.existsSync(SCHEDULE_ERRORS_MD_FILE)
      ? fs.readFileSync(SCHEDULE_ERRORS_MD_FILE, 'utf-8')
      : buildScheduleErrorsMarkdown(lastMarkdownSnapshot);
    res.json({ scheduleMarkdown, errorsMarkdown });
  });

  app.post('/api/schedule-markdown', (req, res) => {
    const payload = (req.body ?? {}) as MarkdownSyncPayload;
    lastMarkdownSnapshot = payload;
    if (typeof payload.aiError === 'string' && payload.aiError.trim()) {
      recordErrorLog('client/ai-schedule', 500, payload.aiError.trim());
    } else {
      writeMarkdownReports(payload);
    }
    res.json({ ok: true });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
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
