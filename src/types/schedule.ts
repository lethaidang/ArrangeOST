export type ShiftRole =
  | 'Host'
  | 'Cashier'
  | 'Booking'
  | 'Shift leader'
  | 'Training'
  | 'Server'
  | 'OFF';

export type ContractType = 'FT' | 'PT';

export type ActiveTab = 'schedule' | 'availability' | 'staff';

export interface RoleConfig {
  id: ShiftRole;
  label: string;
  filterLabel: string;
  bgClass: string;
  textClass: string;
  borderClass: string;
  swatchColor: string;
  isWorkShift: boolean;
}

export interface Employee {
  id: string;
  name: string;
  contractType: ContractType;
  skills: ShiftRole[];
  targetHours: number;
}

export interface AvailabilityEntry {
  available: boolean;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
}

export type AvailabilityMap = Record<string, AvailabilityEntry>; // key: `${employeeId}_${dateStr}`

export interface DayEvent {
  id: string;
  date: string; // YYYY-MM-DD
  title: string;
  startTime: string; // HH:mm
  endTime: string; // HH:mm
}

export interface ShiftEntry {
  id: string;
  employeeId: string;
  date: string; // YYYY-MM-DD
  role: ShiftRole;
  subLabel?: string; // e.g., "Cashier dining"
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  isManual: boolean; // "giữ (đã chỉnh tay)"
}

export interface DayColumn {
  dateStr: string; // YYYY-MM-DD
  dayShort: string; // T2, T3, ..., CN
  dayFull: string; // Thứ Hai, ..., Chủ Nhật
  displayDate: string; // 12/10
}

export interface CellValidation {
  hasOverlap: boolean;
  exceedsDailyLimit: boolean;
  hasOffConflict: boolean;
  totalHours: number;
  warnings: string[];
}
