import type { CellValidation, RoleConfig, ShiftEntry, ShiftRole } from '../types/schedule';

export const ROLE_CONFIGS: Record<ShiftRole, RoleConfig> = {
  Server: {
    id: 'Server',
    label: 'Server',
    filterLabel: 'Server',
    bgClass: 'bg-[#FEF9C3]',
    textClass: 'text-[#713F12]',
    borderClass: 'border-[#FDE047]',
    swatchColor: '#FEF08A',
    isWorkShift: true,
  },
  Host: {
    id: 'Host',
    label: 'Host',
    filterLabel: 'Host',
    bgClass: 'bg-[#DBEAFE]',
    textClass: 'text-[#1E40AF]',
    borderClass: 'border-[#BFDBFE]',
    swatchColor: '#BFDBFE',
    isWorkShift: true,
  },
  Cashier: {
    id: 'Cashier',
    label: 'Cashier',
    filterLabel: 'Cashier',
    bgClass: 'bg-[#F5E7EA]',
    textClass: 'text-[#744852]',
    borderClass: 'border-[#EAD2D7]',
    swatchColor: '#EBD0D5',
    isWorkShift: true,
  },
  'Shift leader': {
    id: 'Shift leader',
    label: 'Shift leader',
    filterLabel: 'Shift leader / supervisor',
    bgClass: 'bg-[#1D4ED8]',
    textClass: 'text-white',
    borderClass: 'border-[#1E40AF]',
    swatchColor: '#1D4ED8',
    isWorkShift: true,
  },
  Booking: {
    id: 'Booking',
    label: 'BKT (Booking)',
    filterLabel: 'BKT (Booking)',
    bgClass: 'bg-white',
    textClass: 'text-zinc-800',
    borderClass: 'border-[#D4D4D8]',
    swatchColor: '#FFFFFF',
    isWorkShift: true,
  },
  'Dọn bàn': {
    id: 'Dọn bàn',
    label: 'Dọn bàn (ngày chay)',
    filterLabel: 'Dọn bàn (ngày chay)',
    bgClass: 'bg-[#FFEDD5]',
    textClass: 'text-[#9A3412]',
    borderClass: 'border-[#FDBA74]',
    swatchColor: '#FDBA74',
    isWorkShift: true,
  },
  'BKT shipper': {
    id: 'BKT shipper',
    label: 'BKT đặt shipper (ngày chay)',
    filterLabel: 'BKT đặt shipper (ngày chay)',
    bgClass: 'bg-[#CCFBF1]',
    textClass: 'text-[#115E59]',
    borderClass: 'border-[#99F6E4]',
    swatchColor: '#99F6E4',
    isWorkShift: true,
  },
  Training: {
    id: 'Training',
    label: 'Training',
    filterLabel: 'Chuyên môn · họp · training',
    bgClass: 'bg-[#E5E7EB]',
    textClass: 'text-[#3F3F46]',
    borderClass: 'border-[#D1D5DB]',
    swatchColor: '#E4E4E7',
    isWorkShift: true,
  },
  OFF: {
    id: 'OFF',
    label: 'OFF',
    filterLabel: 'OFF',
    bgClass: 'bg-[#A1A1AA]',
    textClass: 'text-white',
    borderClass: 'border-[#9CA3AF]',
    swatchColor: '#A1A1AA',
    isWorkShift: false,
  },
};

export const ROLE_ORDER: ShiftRole[] = [
  'Server',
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
  'Server',
  'Host',
  'Cashier',
  'Shift leader',
  'Booking',
  'Dọn bàn',
  'BKT shipper',
  'Training',
];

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
