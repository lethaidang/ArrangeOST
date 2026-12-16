import type { DayColumn } from '../types/schedule';

const DAY_SHORTS = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const DAY_FULLS = [
  'Thứ Hai',
  'Thứ Ba',
  'Thứ Tư',
  'Thứ Năm',
  'Thứ Sáu',
  'Thứ Bảy',
  'Chủ Nhật',
];

export function formatDateISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseISODate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function getMondayOfWeek(date: Date): string {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const day = copy.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  copy.setDate(copy.getDate() + diff);
  return formatDateISO(copy);
}

export function addDays(dateStr: string, days: number): string {
  const date = parseISODate(dateStr);
  date.setDate(date.getDate() + days);
  return formatDateISO(date);
}

export function getWeekDays(mondayStr: string): DayColumn[] {
  return Array.from({ length: 7 }, (_, idx) => {
    const dateStr = addDays(mondayStr, idx);
    const d = parseISODate(dateStr);
    return {
      dateStr,
      dayShort: DAY_SHORTS[idx],
      dayFull: DAY_FULLS[idx],
      displayDate: `${d.getDate()}/${d.getMonth() + 1}`,
    };
  });
}

/**
 * Formats week range like "12–18/10/2026" when within the same month,
 * or "28/9–4/10/2026" when crossing months.
 */
export function formatCompactWeekRange(mondayStr: string): string {
  const start = parseISODate(mondayStr);
  const end = parseISODate(addDays(mondayStr, 6));
  const startD = start.getDate();
  const startM = start.getMonth() + 1;
  const endD = end.getDate();
  const endM = end.getMonth() + 1;
  const endY = end.getFullYear();

  if (start.getFullYear() !== end.getFullYear()) {
    return `${startD}/${startM}/${start.getFullYear()}–${endD}/${endM}/${endY}`;
  }
  if (startM === endM) {
    return `${startD}–${endD}/${endM}/${endY}`;
  }
  return `${startD}/${startM}–${endD}/${endM}/${endY}`;
}

/**
 * Formats week range like "12/10 – 18/10/2026"
 */
export function formatFullSlashWeekRange(mondayStr: string): string {
  const start = parseISODate(mondayStr);
  const end = parseISODate(addDays(mondayStr, 6));
  const startD = start.getDate();
  const startM = start.getMonth() + 1;
  const endD = end.getDate();
  const endM = end.getMonth() + 1;
  const endY = end.getFullYear();

  if (start.getFullYear() !== end.getFullYear()) {
    return `${startD}/${startM}/${start.getFullYear()} – ${endD}/${endM}/${endY}`;
  }
  return `${startD}/${startM} – ${endD}/${endM}/${endY}`;
}

export const VIETNAM_TIMEZONE = 'Asia/Ho_Chi_Minh';

export function getVietnamDateParts(date: Date = new Date()): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
} {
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
  const parts = formatter.formatToParts(date);
  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const val = parts.find((p) => p.type === type)?.value ?? '0';
    return Number(val);
  };
  const hour = read('hour') % 24;
  return {
    year: read('year'),
    month: read('month'),
    day: read('day'),
    hour,
    minute: read('minute'),
    second: read('second'),
  };
}

export function getVietnamDateISO(date: Date = new Date()): string {
  const { year, month, day } = getVietnamDateParts(date);
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function getVietnamCurrentMonday(date: Date = new Date()): string {
  const todayISO = getVietnamDateISO(date);
  return getMondayOfWeek(parseISODate(todayISO));
}

export function formatTimestampVN(date: Date = new Date()): string {
  const { year, month, day, hour, minute, second } = getVietnamDateParts(date);
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');
  const ss = String(second).padStart(2, '0');
  const dd = String(day).padStart(2, '0');
  const mo = String(month).padStart(2, '0');
  return `${hh}:${mm}:${ss} ${dd}/${mo}/${year}`;
}
