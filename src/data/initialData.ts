import type { AvailabilityMap, DayEvent, Employee, ShiftEntry } from '../types/schedule';

export const SAMPLE_WEEK_MONDAY = '2026-10-12';

export const INITIAL_EMPLOYEES: Employee[] = [
  { id: 'emp_thu', name: 'ĐOÀN LÊ MINH THƯ', contractType: 'FT', skills: ['Host', 'Cashier'], targetHours: 44, daysPerWeek: 6, note: 'Nghỉ cố định Thứ 6' },
  { id: 'emp_ngan', name: 'ĐÀO THANH NGÂN', contractType: 'FT', skills: ['Server', 'Host', 'Cashier', 'Dọn bàn'], targetHours: 48, daysPerWeek: 6 },
  { id: 'emp_thanh', name: 'ĐOÀN CÔNG THÀNH', contractType: 'FT', skills: ['Booking', 'BKT shipper', 'Training'], targetHours: 44, daysPerWeek: 6, note: 'Phụ trách training FOH' },
  { id: 'emp_tan', name: 'LÊ TRỌNG TẤN', contractType: 'FT', skills: ['Shift leader', 'Booking'], targetHours: 48, daysPerWeek: 6 },
  { id: 'emp_nhi', name: 'VÕ YẾN NHI', contractType: 'FT', skills: ['Server', 'Host', 'Cashier'], targetHours: 44, daysPerWeek: 6 },
  { id: 'emp_manh', name: 'NGUYỄN MINH ANH', contractType: 'PT', skills: ['Server', 'Host', 'Dọn bàn'], targetHours: 24, daysPerWeek: 5, note: 'Ưu tiên ca tối 18–22h' },
  { id: 'emp_tran', name: 'MAI NGUYỄN KHÁNH TRÂN', contractType: 'FT', skills: ['Booking', 'BKT shipper', 'Training'], targetHours: 44, daysPerWeek: 5 },
  { id: 'emp_han', name: 'TRẦN GIA HÂN', contractType: 'PT', skills: ['Server', 'Host', 'Dọn bàn'], targetHours: 28, daysPerWeek: 5 },
  { id: 'emp_cong', name: 'TRẦN VĂN CÔNG', contractType: 'FT', skills: ['Shift leader', 'Host'], targetHours: 48, daysPerWeek: 6 },
  { id: 'emp_phuc', name: 'LÊ HOÀNG PHÚC', contractType: 'PT', skills: ['Server', 'Cashier', 'Dọn bàn'], targetHours: 24, daysPerWeek: 4 },
];

export const INITIAL_EVENTS: DayEvent[] = [
  { id: 'ev_1', date: '2026-10-12', title: 'DevDay Exchange', startTime: '14:00', endTime: '22:00' },
  { id: 'ev_2', date: '2026-10-13', title: 'Open Mic', startTime: '18:00', endTime: '22:00' },
  { id: 'ev_3', date: '2026-10-15', title: 'AI Tinkerers', startTime: '18:00', endTime: '22:00' },
  { id: 'ev_4', date: '2026-10-17', title: 'Buildstuff', startTime: '10:00', endTime: '18:00' },
];

export const INITIAL_AVAILABILITY: AvailabilityMap = {
  // ĐOÀN LÊ MINH THƯ
  'emp_thu_2026-10-12': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_thu_2026-10-13': { available: true, startTime: '06:00', endTime: '14:00' },
  'emp_thu_2026-10-14': { available: true, startTime: '06:00', endTime: '14:00' },
  'emp_thu_2026-10-15': { available: true, startTime: '06:00', endTime: '14:00' },
  'emp_thu_2026-10-16': { available: false, startTime: '00:00', endTime: '00:00' },
  'emp_thu_2026-10-17': { available: true, startTime: '06:00', endTime: '14:00' },
  'emp_thu_2026-10-18': { available: true, startTime: '14:00', endTime: '22:00' },

  // ĐÀO THANH NGÂN
  'emp_ngan_2026-10-12': { available: true, startTime: '06:00', endTime: '14:00' },
  'emp_ngan_2026-10-13': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_ngan_2026-10-14': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_ngan_2026-10-15': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_ngan_2026-10-16': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_ngan_2026-10-17': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_ngan_2026-10-18': { available: false, startTime: '00:00', endTime: '00:00' },

  // ĐOÀN CÔNG THÀNH
  'emp_thanh_2026-10-12': { available: true, startTime: '18:00', endTime: '22:00' },
  'emp_thanh_2026-10-13': { available: true, startTime: '10:00', endTime: '14:00' },
  'emp_thanh_2026-10-14': { available: false, startTime: '00:00', endTime: '00:00' },
  'emp_thanh_2026-10-15': { available: true, startTime: '06:00', endTime: '14:00' },
  'emp_thanh_2026-10-16': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_thanh_2026-10-17': { available: true, startTime: '10:00', endTime: '18:00' },
  'emp_thanh_2026-10-18': { available: true, startTime: '10:00', endTime: '18:00' },

  // LÊ TRỌNG TẤN
  'emp_tan_2026-10-12': { available: true, startTime: '06:00', endTime: '14:00' },
  'emp_tan_2026-10-13': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_tan_2026-10-14': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_tan_2026-10-15': { available: false, startTime: '00:00', endTime: '00:00' },
  'emp_tan_2026-10-16': { available: true, startTime: '06:00', endTime: '14:00' },
  'emp_tan_2026-10-17': { available: true, startTime: '06:00', endTime: '14:00' },
  'emp_tan_2026-10-18': { available: true, startTime: '18:00', endTime: '22:00' },

  // VÕ YẾN NHI
  'emp_nhi_2026-10-12': { available: true, startTime: '10:00', endTime: '18:00' },
  'emp_nhi_2026-10-13': { available: true, startTime: '10:00', endTime: '18:00' },
  'emp_nhi_2026-10-14': { available: true, startTime: '10:00', endTime: '18:00' },
  'emp_nhi_2026-10-15': { available: true, startTime: '10:00', endTime: '18:00' },
  'emp_nhi_2026-10-16': { available: false, startTime: '00:00', endTime: '00:00' },
  'emp_nhi_2026-10-17': { available: true, startTime: '10:00', endTime: '14:00' },
  'emp_nhi_2026-10-18': { available: true, startTime: '10:00', endTime: '14:00' },

  // NGUYỄN MINH ANH
  'emp_manh_2026-10-12': { available: false, startTime: '00:00', endTime: '00:00' },
  'emp_manh_2026-10-13': { available: true, startTime: '18:00', endTime: '22:00' },
  'emp_manh_2026-10-14': { available: true, startTime: '18:00', endTime: '22:00' },
  'emp_manh_2026-10-15': { available: true, startTime: '18:00', endTime: '22:00' },
  'emp_manh_2026-10-16': { available: false, startTime: '00:00', endTime: '00:00' },
  'emp_manh_2026-10-17': { available: true, startTime: '18:00', endTime: '22:00' },
  'emp_manh_2026-10-18': { available: true, startTime: '18:00', endTime: '22:00' },

  // MAI NGUYỄN KHÁNH TRÂN
  'emp_tran_2026-10-12': { available: true, startTime: '10:00', endTime: '18:00' },
  'emp_tran_2026-10-13': { available: true, startTime: '10:00', endTime: '18:00' },
  'emp_tran_2026-10-14': { available: true, startTime: '10:00', endTime: '18:00' },
  'emp_tran_2026-10-15': { available: false, startTime: '00:00', endTime: '00:00' },
  'emp_tran_2026-10-16': { available: true, startTime: '06:00', endTime: '14:00' },
  'emp_tran_2026-10-17': { available: true, startTime: '06:00', endTime: '14:00' },
  'emp_tran_2026-10-18': { available: false, startTime: '00:00', endTime: '00:00' },

  // TRẦN GIA HÂN
  'emp_han_2026-10-12': { available: true, startTime: '06:00', endTime: '14:00' },
  'emp_han_2026-10-13': { available: true, startTime: '06:00', endTime: '14:00' },
  'emp_han_2026-10-14': { available: false, startTime: '00:00', endTime: '00:00' },
  'emp_han_2026-10-15': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_han_2026-10-16': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_han_2026-10-17': { available: true, startTime: '10:00', endTime: '18:00' },
  'emp_han_2026-10-18': { available: true, startTime: '10:00', endTime: '18:00' },

  // TRẦN VĂN CÔNG
  'emp_cong_2026-10-12': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_cong_2026-10-13': { available: true, startTime: '06:00', endTime: '14:00' },
  'emp_cong_2026-10-14': { available: true, startTime: '06:00', endTime: '14:00' },
  'emp_cong_2026-10-15': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_cong_2026-10-16': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_cong_2026-10-17': { available: false, startTime: '00:00', endTime: '00:00' },
  'emp_cong_2026-10-18': { available: true, startTime: '14:00', endTime: '22:00' },

  // LÊ HOÀNG PHÚC
  'emp_phuc_2026-10-12': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_phuc_2026-10-13': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_phuc_2026-10-14': { available: false, startTime: '00:00', endTime: '00:00' },
  'emp_phuc_2026-10-15': { available: true, startTime: '06:00', endTime: '14:00' },
  'emp_phuc_2026-10-16': { available: false, startTime: '00:00', endTime: '00:00' },
  'emp_phuc_2026-10-17': { available: true, startTime: '14:00', endTime: '22:00' },
  'emp_phuc_2026-10-18': { available: true, startTime: '06:00', endTime: '14:00' },
};

export const INITIAL_SHIFTS: ShiftEntry[] = [
  // ĐOÀN LÊ MINH THƯ (44,0h / 44h)
  { id: 'sh_thu_1', employeeId: 'emp_thu', date: '2026-10-12', role: 'Cashier', subLabel: 'Cashier dining', startTime: '18:00', endTime: '22:00', isManual: true },
  { id: 'sh_thu_2', employeeId: 'emp_thu', date: '2026-10-13', role: 'Cashier', subLabel: 'Cashier dining', startTime: '06:00', endTime: '14:00', isManual: true },
  { id: 'sh_thu_3', employeeId: 'emp_thu', date: '2026-10-14', role: 'Cashier', subLabel: 'Cashier dining', startTime: '06:00', endTime: '14:00', isManual: true },
  { id: 'sh_thu_4', employeeId: 'emp_thu', date: '2026-10-15', role: 'Cashier', subLabel: 'Cashier dining', startTime: '06:00', endTime: '14:00', isManual: true },
  { id: 'sh_thu_5', employeeId: 'emp_thu', date: '2026-10-16', role: 'OFF', startTime: '00:00', endTime: '00:00', isManual: true },
  { id: 'sh_thu_6', employeeId: 'emp_thu', date: '2026-10-17', role: 'Cashier', subLabel: 'Cashier dining', startTime: '06:00', endTime: '14:00', isManual: true },
  { id: 'sh_thu_7', employeeId: 'emp_thu', date: '2026-10-18', role: 'Host', startTime: '14:00', endTime: '22:00', isManual: true },

  // ĐÀO THANH NGÂN (16,0h / 48h)
  { id: 'sh_ngan_4', employeeId: 'emp_ngan', date: '2026-10-15', role: 'Cashier', subLabel: 'Cashier dining', startTime: '14:00', endTime: '22:00', isManual: true },
  { id: 'sh_ngan_5', employeeId: 'emp_ngan', date: '2026-10-16', role: 'Cashier', subLabel: 'Cashier dining', startTime: '14:00', endTime: '22:00', isManual: true },

  // ĐOÀN CÔNG THÀNH (32,0h / 44h)
  { id: 'sh_thanh_1', employeeId: 'emp_thanh', date: '2026-10-12', role: 'Booking', startTime: '18:00', endTime: '22:00', isManual: true },
  { id: 'sh_thanh_2', employeeId: 'emp_thanh', date: '2026-10-13', role: 'Training', startTime: '10:00', endTime: '14:00', isManual: true },
  { id: 'sh_thanh_3', employeeId: 'emp_thanh', date: '2026-10-14', role: 'OFF', startTime: '00:00', endTime: '00:00', isManual: true },
  { id: 'sh_thanh_4', employeeId: 'emp_thanh', date: '2026-10-15', role: 'Booking', startTime: '06:00', endTime: '14:00', isManual: true },
  { id: 'sh_thanh_5', employeeId: 'emp_thanh', date: '2026-10-16', role: 'Booking', startTime: '14:00', endTime: '22:00', isManual: true },
  { id: 'sh_thanh_6', employeeId: 'emp_thanh', date: '2026-10-17', role: 'Booking', startTime: '10:00', endTime: '18:00', isManual: true },

  // LÊ TRỌNG TẤN (36,0h / 48h)
  { id: 'sh_tan_1', employeeId: 'emp_tan', date: '2026-10-12', role: 'Shift leader', startTime: '06:00', endTime: '14:00', isManual: true },
  { id: 'sh_tan_2', employeeId: 'emp_tan', date: '2026-10-13', role: 'Shift leader', startTime: '14:00', endTime: '22:00', isManual: true },
  { id: 'sh_tan_3', employeeId: 'emp_tan', date: '2026-10-14', role: 'Shift leader', startTime: '14:00', endTime: '22:00', isManual: true },
  { id: 'sh_tan_4', employeeId: 'emp_tan', date: '2026-10-15', role: 'OFF', startTime: '00:00', endTime: '00:00', isManual: true },
  { id: 'sh_tan_5', employeeId: 'emp_tan', date: '2026-10-16', role: 'Shift leader', startTime: '06:00', endTime: '14:00', isManual: true },
  { id: 'sh_tan_6', employeeId: 'emp_tan', date: '2026-10-18', role: 'Booking', startTime: '18:00', endTime: '22:00', isManual: true },

  // VÕ YẾN NHI (40,0h / 44h)
  { id: 'sh_nhi_1', employeeId: 'emp_nhi', date: '2026-10-12', role: 'Server', startTime: '10:00', endTime: '18:00', isManual: true },
  { id: 'sh_nhi_2', employeeId: 'emp_nhi', date: '2026-10-13', role: 'Host', startTime: '10:00', endTime: '18:00', isManual: true },
  { id: 'sh_nhi_3', employeeId: 'emp_nhi', date: '2026-10-14', role: 'Server', startTime: '10:00', endTime: '18:00', isManual: true },
  { id: 'sh_nhi_4', employeeId: 'emp_nhi', date: '2026-10-15', role: 'Host', startTime: '10:00', endTime: '18:00', isManual: true },
  { id: 'sh_nhi_5', employeeId: 'emp_nhi', date: '2026-10-16', role: 'OFF', startTime: '00:00', endTime: '00:00', isManual: true },
  { id: 'sh_nhi_6', employeeId: 'emp_nhi', date: '2026-10-17', role: 'Server', startTime: '10:00', endTime: '14:00', isManual: true },
  { id: 'sh_nhi_7', employeeId: 'emp_nhi', date: '2026-10-18', role: 'Cashier', startTime: '10:00', endTime: '14:00', isManual: true },

  // NGUYỄN MINH ANH (20,0h / 24h)
  { id: 'sh_manh_1', employeeId: 'emp_manh', date: '2026-10-12', role: 'OFF', startTime: '00:00', endTime: '00:00', isManual: true },
  { id: 'sh_manh_2', employeeId: 'emp_manh', date: '2026-10-13', role: 'Server', startTime: '18:00', endTime: '22:00', isManual: true },
  { id: 'sh_manh_3', employeeId: 'emp_manh', date: '2026-10-14', role: 'Server', startTime: '18:00', endTime: '22:00', isManual: true },
  { id: 'sh_manh_4', employeeId: 'emp_manh', date: '2026-10-15', role: 'Host', startTime: '18:00', endTime: '22:00', isManual: true },
  { id: 'sh_manh_5', employeeId: 'emp_manh', date: '2026-10-16', role: 'OFF', startTime: '00:00', endTime: '00:00', isManual: true },
  { id: 'sh_manh_6', employeeId: 'emp_manh', date: '2026-10-17', role: 'Server', startTime: '18:00', endTime: '22:00', isManual: true },
  { id: 'sh_manh_7', employeeId: 'emp_manh', date: '2026-10-18', role: 'Server', startTime: '18:00', endTime: '22:00', isManual: true },

  // MAI NGUYỄN KHÁNH TRÂN (28,0h / 44h)
  { id: 'sh_tran_1', employeeId: 'emp_tran', date: '2026-10-12', role: 'Booking', startTime: '10:00', endTime: '18:00', isManual: true },
  { id: 'sh_tran_2', employeeId: 'emp_tran', date: '2026-10-13', role: 'BKT shipper', startTime: '10:00', endTime: '18:00', isManual: true },
  { id: 'sh_tran_3', employeeId: 'emp_tran', date: '2026-10-14', role: 'Training', startTime: '10:00', endTime: '18:00', isManual: true },
  { id: 'sh_tran_4', employeeId: 'emp_tran', date: '2026-10-15', role: 'OFF', startTime: '00:00', endTime: '00:00', isManual: true },
  { id: 'sh_tran_5', employeeId: 'emp_tran', date: '2026-10-16', role: 'Dọn bàn', startTime: '06:00', endTime: '10:00', isManual: false, isOverBudget: true },

  // TRẦN GIA HÂN (40,0h / 28h)
  { id: 'sh_han_1', employeeId: 'emp_han', date: '2026-10-12', role: 'Server', startTime: '06:00', endTime: '14:00', isManual: true },
  { id: 'sh_han_2', employeeId: 'emp_han', date: '2026-10-13', role: 'Host', startTime: '06:00', endTime: '14:00', isManual: true },
  { id: 'sh_han_3', employeeId: 'emp_han', date: '2026-10-14', role: 'OFF', startTime: '00:00', endTime: '00:00', isManual: true },
  { id: 'sh_han_4', employeeId: 'emp_han', date: '2026-10-15', role: 'Server', startTime: '14:00', endTime: '22:00', isManual: true },
  { id: 'sh_han_5', employeeId: 'emp_han', date: '2026-10-16', role: 'Server', startTime: '14:00', endTime: '22:00', isManual: true },
  { id: 'sh_han_6', employeeId: 'emp_han', date: '2026-10-17', role: 'Host', startTime: '10:00', endTime: '18:00', isManual: true },

  // TRẦN VĂN CÔNG (48,0h / 48h)
  { id: 'sh_cong_1', employeeId: 'emp_cong', date: '2026-10-12', role: 'Shift leader', startTime: '14:00', endTime: '22:00', isManual: true },
  { id: 'sh_cong_2', employeeId: 'emp_cong', date: '2026-10-13', role: 'Shift leader', startTime: '06:00', endTime: '14:00', isManual: true },
  { id: 'sh_cong_3', employeeId: 'emp_cong', date: '2026-10-14', role: 'Shift leader', startTime: '06:00', endTime: '14:00', isManual: true },
  { id: 'sh_cong_4', employeeId: 'emp_cong', date: '2026-10-15', role: 'Shift leader', startTime: '14:00', endTime: '22:00', isManual: true },
  { id: 'sh_cong_5', employeeId: 'emp_cong', date: '2026-10-16', role: 'Shift leader', startTime: '14:00', endTime: '22:00', isManual: true },
  { id: 'sh_cong_6', employeeId: 'emp_cong', date: '2026-10-17', role: 'OFF', startTime: '00:00', endTime: '00:00', isManual: true },
  { id: 'sh_cong_7', employeeId: 'emp_cong', date: '2026-10-18', role: 'Shift leader', startTime: '14:00', endTime: '22:00', isManual: true },
];
