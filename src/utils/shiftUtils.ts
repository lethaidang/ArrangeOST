import type { CellValidation, RoleConfig, ShiftEntry, ShiftRole } from '../types/schedule';

export const ROLE_CONFIGS: Record<ShiftRole, RoleConfig> = {
  Service: {
    id: 'Service',
    label: 'Service',
    filterLabel: 'Service',
    bgClass: 'bg-[#FEF0B8]',
    textClass: 'text-[#5C3A06]',
    borderClass: 'border-[#D99F2B]',
    swatchColor: '#E8A828',
    isWorkShift: true,
  },
  Host: {
    id: 'Host',
    label: 'Host',
    filterLabel: 'Host',
    bgClass: 'bg-[#D0EFF3]',
    textClass: 'text-[#0D434A]',
    borderClass: 'border-[#45A7B3]',
    swatchColor: '#36A8B5',
    isWorkShift: true,
  },
  Cashier: {
    id: 'Cashier',
    label: 'Cashier',
    filterLabel: 'Cashier',
    bgClass: 'bg-[#FADBD6]',
    textClass: 'text-[#6E2321]',
    borderClass: 'border-[#D98276]',
    swatchColor: '#DC7C70',
    isWorkShift: true,
  },
  'Shift leader': {
    id: 'Shift leader',
    label: 'Shift leader',
    filterLabel: 'Shift leader / supervisor',
    bgClass: 'bg-[#0F4C54]',
    textClass: 'text-white',
    borderClass: 'border-[#083036]',
    swatchColor: '#0F4C54',
    isWorkShift: true,
  },
  Booking: {
    id: 'Booking',
    label: 'BKT (Booking)',
    filterLabel: 'BKT (Booking)',
    bgClass: 'bg-white',
    textClass: 'text-[#0F2C30]',
    borderClass: 'border-[#66929A]',
    swatchColor: '#FFFFFF',
    isWorkShift: true,
  },
  'Dọn bàn': {
    id: 'Dọn bàn',
    label: 'Dọn bàn (ngày chay)',
    filterLabel: 'Dọn bàn (ngày chay)',
    bgClass: 'bg-[#FCE1C8]',
    textClass: 'text-[#733214]',
    borderClass: 'border-[#DF8B49]',
    swatchColor: '#E88A3E',
    isWorkShift: true,
  },
  'BKT shipper': {
    id: 'BKT shipper',
    label: 'BKT đặt shipper (ngày chay)',
    filterLabel: 'BKT đặt shipper (ngày chay)',
    bgClass: 'bg-[#CFF1E3]',
    textClass: 'text-[#0E4D3B]',
    borderClass: 'border-[#319F77]',
    swatchColor: '#28A275',
    isWorkShift: true,
  },
  Training: {
    id: 'Training',
    label: 'Training',
    filterLabel: 'Chuyên môn · họp · training',
    bgClass: 'bg-[#E0EBEE]',
    textClass: 'text-[#1A3D44]',
    borderClass: 'border-[#84A2A9]',
    swatchColor: '#8CA7AE',
    isWorkShift: true,
  },
  OFF: {
    id: 'OFF',
    label: 'OFF',
    filterLabel: 'OFF',
    bgClass: 'bg-[#4A6268]',
    textClass: 'text-white',
    borderClass: 'border-[#35494E]',
    swatchColor: '#4A6268',
    isWorkShift: false,
  },
};

export const ROLE_ORDER: ShiftRole[] = [
  'Service',
  'Host',
  'Cashier',
  'Shift leader',
  'Booking',
  'Dọn bàn',
  'BKT shipper',
  'Training',
  'OFF',
];

export const WORK_ROLES: ShiftRole[] = [
  'Service',
  'Host',
  'Cashier',
  'Shift leader',
  'Booking',
  'Dọn bàn',
  'BKT shipper',
  'Training',
];

export function normalizeShiftRole(raw: unknown): ShiftRole | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (trimmed === 'Server' || trimmed === 'server' || trimmed === 'Service' || trimmed === 'service') {
    return 'Service';
  }
  if (trimmed in ROLE_CONFIGS) {
    return trimmed as ShiftRole;
  }
  return undefined;
}

export interface StandardShiftSlot {
  id: string;
  label: string;
  startTime: string;
  endTime: string;
  hours: number;
}

export const STANDARD_SHIFT_SLOTS: StandardShiftSlot[] = [
  { id: '06:00-10:00', label: '06:00–10:00', startTime: '06:00', endTime: '10:00', hours: 4 },
  { id: '10:00-14:00', label: '10:00–14:00', startTime: '10:00', endTime: '14:00', hours: 4 },
  { id: '18:00-22:00', label: '18:00–22:00', startTime: '18:00', endTime: '22:00', hours: 4 },
  { id: '06:00-14:00', label: '06:00–14:00', startTime: '06:00', endTime: '14:00', hours: 8 },
  { id: '10:00-18:00', label: '10:00–18:00', startTime: '10:00', endTime: '18:00', hours: 8 },
  { id: '14:00-22:00', label: '14:00–22:00', startTime: '14:00', endTime: '22:00', hours: 8 },
];

export const STANDARD_HOUR_BOUNDARIES: string[] = ['06:00', '10:00', '14:00', '18:00', '22:00'];

export const HALF_HOUR_OPTIONS: string[] = STANDARD_HOUR_BOUNDARIES;

export const AVAILABILITY_PRESETS: Array<{
  label: string;
  startTime: string;
  endTime: string;
}> = [
  ...STANDARD_SHIFT_SLOTS.map((s) => ({
    label: s.label,
    startTime: s.startTime,
    endTime: s.endTime,
  })),
  { label: '06:00–22:00 (Cả ngày)', startTime: '06:00', endTime: '22:00' },
];

export const SHIFT_PRESETS: Array<{
  label: string;
  startTime: string;
  endTime: string;
  hours: number;
}> = STANDARD_SHIFT_SLOTS.map((s) => ({
  label: s.label,
  startTime: s.startTime,
  endTime: s.endTime,
  hours: s.hours,
}));

export function timeToMinutes(timeStr: string): number {
  const [h, m] = timeStr.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function minutesToTime(minutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60, minutes));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function getShiftDurationHours(
  shift: Pick<ShiftEntry, 'role' | 'startTime' | 'endTime'>
): number {
  if (shift.role === 'OFF') return 0;
  const start = timeToMinutes(shift.startTime);
  let end = timeToMinutes(shift.endTime);
  if (end <= start) end += 24 * 60;
  return Math.max(0, (end - start) / 60);
}

/**
 * Formats hours using Vietnamese comma decimals, e.g. 38.0 -> "38,0" or 303.5 -> "303,50"
 */
export function formatHoursComma(hours: number, decimals = 1): string {
  return hours.toFixed(decimals).replace('.', ',');
}

export function validateDayShifts(shifts: ShiftEntry[]): CellValidation {
  const workShifts = shifts.filter((s) => s.role !== 'OFF');
  const offShifts = shifts.filter((s) => s.role === 'OFF');

  const totalHours = workShifts.reduce((sum, s) => sum + getShiftDurationHours(s), 0);
  const exceedsDailyLimit = totalHours > 12;
  const hasOffConflict = offShifts.length > 0 && workShifts.length > 0;

  let hasOverlap = false;
  const intervals = workShifts.map((s) => {
    const start = timeToMinutes(s.startTime);
    let end = timeToMinutes(s.endTime);
    if (end <= start) end += 24 * 60;
    return { start, end };
  });

  for (let i = 0; i < intervals.length; i++) {
    for (let j = i + 1; j < intervals.length; j++) {
      const a = intervals[i];
      const b = intervals[j];
      if (a.start < b.end && b.start < a.end) {
        hasOverlap = true;
        break;
      }
    }
    if (hasOverlap) break;
  }

  const warnings: string[] = [];
  if (hasOffConflict) warnings.push('Trùng ngày nghỉ OFF');
  if (hasOverlap) warnings.push('Trùng giờ ca');
  if (exceedsDailyLimit) warnings.push(`Quá 12h/ngày (${formatHoursComma(totalHours)}h)`);

  return {
    hasOverlap,
    exceedsDailyLimit,
    hasOffConflict,
    totalHours,
    warnings,
  };
}

export function sortShiftsByTime(shifts: ShiftEntry[]): ShiftEntry[] {
  return [...shifts].sort((a, b) => {
    if (a.role === 'OFF' && b.role !== 'OFF') return 1;
    if (b.role === 'OFF' && a.role !== 'OFF') return -1;
    return timeToMinutes(a.startTime) - timeToMinutes(b.startTime);
  });
}

export function createId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
}

export function normalizeVietnameseKey(input: string): string {
  return input
    .trim()
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/Đ/g, 'D')
    .replace(/\s+/g, ' ');
}

const STAFF_CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const STAFF_CODE_DIGITS = '23456789';
const STAFF_CODE_ALL = STAFF_CODE_LETTERS + STAFF_CODE_DIGITS;

export function normalizeStaffCode(input: unknown): string {
  if (typeof input !== 'string') return '';
  return input.trim().toUpperCase().replace(/\s+/g, '');
}

/**
 * Validates that the staff ID has exactly 8 alphanumeric chars (with at least 1 letter and 1 digit)
 * plus '-' separator(s), e.g. "A7K2-9M4P".
 */
export function isValidStaffCode(input: unknown): boolean {
  const code = normalizeStaffCode(input);
  if (!code.includes('-')) return false;
  if (!/^[A-Z0-9]+(-[A-Z0-9]+)+$/.test(code)) return false;
  const stripped = code.replace(/-/g, '');
  if (stripped.length !== 8) return false;
  return /[A-Z]/.test(stripped) && /[0-9]/.test(stripped);
}

export function generateStaffCode(existingCodes?: Set<string>): string {
  const pick = (pool: string) => pool[Math.floor(Math.random() * pool.length)];
  for (let attempt = 0; attempt < 200; attempt++) {
    const chars = [
      pick(STAFF_CODE_LETTERS),
      pick(STAFF_CODE_LETTERS),
      pick(STAFF_CODE_DIGITS),
      pick(STAFF_CODE_DIGITS),
      pick(STAFF_CODE_ALL),
      pick(STAFF_CODE_ALL),
      pick(STAFF_CODE_ALL),
      pick(STAFF_CODE_ALL),
    ];
    for (let i = chars.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [chars[i], chars[j]] = [chars[j], chars[i]];
    }
    const candidate = `${chars.slice(0, 4).join('')}-${chars.slice(4, 8).join('')}`;
    if (!existingCodes || !existingCodes.has(candidate)) {
      existingCodes?.add(candidate);
      return candidate;
    }
  }
  const fallback = `NV${Date.now().toString(36).toUpperCase().slice(-2)}-${Math.random()
    .toString(36)
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '7')
    .slice(0, 4)
    .padEnd(4, '9')}`;
  existingCodes?.add(fallback);
  return fallback;
}
