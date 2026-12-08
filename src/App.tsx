import React, { useState, useEffect, useMemo } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Zap,
  ClipboardCopy,
  Search,
  Save,
  Check,
} from 'lucide-react';
import type {
  ActiveTab,
  AvailabilityEntry,
  AvailabilityMap,
  ContractType,
  DayColumn,
  DayEvent,
  Employee,
  ShiftEntry,
  ShiftRole,
} from './types/schedule';
import {
  INITIAL_AVAILABILITY,
  INITIAL_EMPLOYEES,
  INITIAL_EVENTS,
  INITIAL_SHIFTS,
  SAMPLE_WEEK_MONDAY,
} from './data/initialData';
import {
  addDays,
  formatCompactWeekRange,
  formatTimestampVN,
  getWeekDays,
} from './utils/dateUtils';
import {
  ROLE_CONFIGS,
  ROLE_ORDER,
  createId,
  formatHoursComma,
} from './utils/shiftUtils';
import { computeWeekStats, runAutoSchedule } from './utils/autoScheduler';
import { ScheduleGrid } from './components/ScheduleGrid';
import { AvailabilityTab } from './components/AvailabilityTab';
import { StaffTab } from './components/StaffTab';
import { ShiftModal } from './components/ShiftModal';
import { EventModal } from './components/EventModal';
import { StaffModal } from './components/StaffModal';
import { ConfirmModal } from './components/ConfirmModal';

const SAVED_SNAPSHOT_KEY = 'foh_ops_saved_snapshot_v4';

const LEGACY_STORAGE_KEYS = {
  employees: 'foh_ops_employees_v3',
  shifts: 'foh_ops_shifts_v3',
  availability: 'foh_ops_availability_v3',
  events: 'foh_ops_events_v3',
  lastScheduledAt: 'foh_ops_last_run_v3',
};

interface SavedSnapshot {
  employees: Employee[];
  shifts: ShiftEntry[];
  availability: AvailabilityMap;
  events: DayEvent[];
  lastScheduledAt: string;
  savedAt: string;
}

function loadLegacyOrDefault<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function normalizeEmployees(list: Employee[]): Employee[] {
  return list.map((emp) => ({
    ...emp,
    daysPerWeek: emp.daysPerWeek ?? (emp.contractType === 'FT' ? 6 : 5),
  }));
}

function loadSavedSnapshot(): SavedSnapshot {
  const defaultSnapshot: SavedSnapshot = {
    employees: normalizeEmployees(
      loadLegacyOrDefault(LEGACY_STORAGE_KEYS.employees, INITIAL_EMPLOYEES)
    ),
    shifts: loadLegacyOrDefault(LEGACY_STORAGE_KEYS.shifts, INITIAL_SHIFTS),
    availability: loadLegacyOrDefault(LEGACY_STORAGE_KEYS.availability, INITIAL_AVAILABILITY),
    events: loadLegacyOrDefault(LEGACY_STORAGE_KEYS.events, INITIAL_EVENTS),
    lastScheduledAt: loadLegacyOrDefault(LEGACY_STORAGE_KEYS.lastScheduledAt, '00:52:25 08/12/2026'),
    savedAt: '00:52:25 08/12/2026',
  };

  try {
    const raw = localStorage.getItem(SAVED_SNAPSHOT_KEY);
    if (!raw) {
      localStorage.setItem(SAVED_SNAPSHOT_KEY, JSON.stringify(defaultSnapshot));
      return defaultSnapshot;
    }
    const parsed = JSON.parse(raw) as Partial<SavedSnapshot>;
    return {
      employees: normalizeEmployees(parsed.employees ?? defaultSnapshot.employees),
      shifts: parsed.shifts ?? defaultSnapshot.shifts,
      availability: parsed.availability ?? defaultSnapshot.availability,
      events: parsed.events ?? defaultSnapshot.events,
      lastScheduledAt: parsed.lastScheduledAt ?? defaultSnapshot.lastScheduledAt,
      savedAt: parsed.savedAt ?? defaultSnapshot.savedAt,
    };
  } catch {
    return defaultSnapshot;
  }
}

function writeSavedSnapshot(snapshot: SavedSnapshot): void {
  try {
    localStorage.setItem(SAVED_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

export const App: React.FC = () => {
  const initialSnapshot = useMemo(() => loadSavedSnapshot(), []);

  const [currentMonday, setCurrentMonday] = useState<string>(SAMPLE_WEEK_MONDAY);
  const [activeTab, setActiveTab] = useState<ActiveTab>('schedule');

  const [employees, setEmployees] = useState<Employee[]>(initialSnapshot.employees);
  const [shifts, setShifts] = useState<ShiftEntry[]>(initialSnapshot.shifts);
  const [availability, setAvailability] = useState<AvailabilityMap>(initialSnapshot.availability);
  const [events, setEvents] = useState<DayEvent[]>(initialSnapshot.events);
  const [lastScheduledAt, setLastScheduledAt] = useState<string>(initialSnapshot.lastScheduledAt);
  const [savedAt, setSavedAt] = useState<string>(initialSnapshot.savedAt);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState<boolean>(false);

  // Filters on Lịch xếp tab
  const [activeRoleFilter, setActiveRoleFilter] = useState<ShiftRole | null>(null);
  const [activeOverBudgetFilter, setActiveOverBudgetFilter] = useState<boolean>(false);
  const [hideEmptyEmployees, setHideEmptyEmployees] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Feedback banner/toast
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Modals
  const [shiftModalState, setShiftModalState] = useState<{
    employee: Employee;
    day: DayColumn;
    editingShift: ShiftEntry | null;
  } | null>(null);

  const [eventModalState, setEventModalState] = useState<{
    day: DayColumn;
    editingEvent: DayEvent | null;
  } | null>(null);

  const [staffModalState, setStaffModalState] = useState<{
    open: boolean;
    editingEmployee: Employee | null;
  }>({ open: false, editingEmployee: null });

  const [confirmState, setConfirmState] = useState<
    | { type: 'deleteEmployee'; employee: Employee }
    | { type: 'restoreSample' }
    | null
  >(null);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 3200);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  const weekDays = useMemo(() => getWeekDays(currentMonday), [currentMonday]);
  const weekRangeLabel = useMemo(
    () => formatCompactWeekRange(currentMonday),
    [currentMonday]
  );

  const weekStats = useMemo(
    () => computeWeekStats(weekDays, shifts, events),
    [weekDays, shifts, events]
  );

  // Auto-schedule handler ("Xếp ca")
  const handleRunAutoSchedule = () => {
    const nextShifts = runAutoSchedule({
      employees,
      weekDays,
      existingShifts: shifts,
      availability,
      events,
    });
    setShifts(nextShifts);
    const ts = formatTimestampVN(new Date());
    setLastScheduledAt(ts);
    setHasUnsavedChanges(true);
    setActiveTab('schedule');
    setToastMessage('Đã xếp ca xong. Bấm nút "Lưu" dưới chữ OFF để lưu cố định lịch này.');
  };

  // Explicit Save ("Lưu") - locks the saved snapshot until a new schedule is generated and Lưu is clicked again
  const handleSaveSchedule = () => {
    const nowTs = formatTimestampVN(new Date());
    writeSavedSnapshot({
      employees,
      shifts,
      availability,
      events,
      lastScheduledAt,
      savedAt: nowTs,
    });
    setSavedAt(nowTs);
    setHasUnsavedChanges(false);
    setToastMessage('Đã lưu toàn bộ lịch đi làm. Lịch giữ nguyên không đổi trừ khi có lịch mới và bấm Lưu.');
  };

  const handleRevertToSaved = () => {
    const snap = loadSavedSnapshot();
    setEmployees(snap.employees);
    setShifts(snap.shifts);
    setAvailability(snap.availability);
    setEvents(snap.events);
    setLastScheduledAt(snap.lastScheduledAt);
    setSavedAt(snap.savedAt);
    setHasUnsavedChanges(false);
    setToastMessage('Đã hoàn tác về bản lịch đã lưu gần nhất.');
  };

  // Copy schedule to FOH table (clipboard TSV/text + confirmation)
  const handleCopyToFoh = async () => {
    const header = ['Nhân sự', ...weekDays.map((d) => `${d.dayShort} ${d.displayDate}`)].join('\t');
    const weekDateSet = new Set(weekDays.map((d) => d.dateStr));
    const lines = employees.map((emp) => {
      const cells = weekDays.map((day) => {
        const dayShifts = shifts.filter(
          (s) => s.employeeId === emp.id && s.date === day.dateStr && weekDateSet.has(s.date)
        );
        if (dayShifts.length === 0) return '-';
        return dayShifts
          .map((s) => {
            const base =
              s.role === 'OFF' ? 'OFF' : `${s.startTime}-${s.endTime} ${s.subLabel || s.role}`;
            return s.note ? `${base} (${s.note})` : base;
          })
          .join(' / ');
      });
      return [emp.name, ...cells].join('\t');
    });

    const text = [header, ...lines].join('\n');
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setToastMessage('Đã sao chép bảng lịch tuần sang bộ nhớ tạm để dán vào bảng FOH.');
    } catch {
      setToastMessage('Đã chuẩn bị dữ liệu bảng FOH cho tuần ' + weekRangeLabel + '.');
    }
  };

  // Shift CRUD (supports OFF cả ngày, multi-slot khung giờ, and multi-day apply)
  const handleSaveDayShifts = (params: {
    employeeId: string;
    targetDates: string[];
    isOff: boolean;
    slots: Array<{
      role: ShiftRole;
      subLabel?: string;
      startTime: string;
      endTime: string;
      isOverBudget?: boolean;
    }>;
    note?: string;
  }) => {
    const targetDateSet = new Set(params.targetDates);

    setShifts((prev) => {
      const remaining = prev.filter(
        (s) => !(s.employeeId === params.employeeId && targetDateSet.has(s.date))
      );

      const added: ShiftEntry[] = [];
      for (const dateStr of params.targetDates) {
        if (params.isOff) {
          added.push({
            id: createId('sh'),
            employeeId: params.employeeId,
            date: dateStr,
            role: 'OFF',
            startTime: '00:00',
            endTime: '00:00',
            isManual: true,
            note: params.note,
          });
        } else {
          params.slots.forEach((slot, idx) => {
            added.push({
              id: createId('sh'),
              employeeId: params.employeeId,
              date: dateStr,
              role: slot.role,
              subLabel: slot.subLabel,
              startTime: slot.startTime,
              endTime: slot.endTime,
              isManual: true,
              isOverBudget: slot.isOverBudget,
              note: idx === 0 ? params.note : undefined,
            });
          });
        }
      }

      return [...remaining, ...added];
    });

    setHasUnsavedChanges(true);
    setShiftModalState(null);
  };

  const handleDeleteDayShifts = (employeeId: string, dateStr: string) => {
    setShifts((prev) =>
      prev.filter((s) => !(s.employeeId === employeeId && s.date === dateStr))
    );
    setHasUnsavedChanges(true);
    setShiftModalState(null);
  };

  // Event CRUD (+ SK)
  const handleSaveEvent = (data: {
    title: string;
    startTime: string;
    endTime: string;
    note?: string;
  }) => {
    if (!eventModalState) return;
    const { day, editingEvent } = eventModalState;
    if (editingEvent) {
      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === editingEvent.id
            ? {
                ...ev,
                title: data.title,
                startTime: data.startTime,
                endTime: data.endTime,
                note: data.note,
              }
            : ev
        )
      );
    } else {
      setEvents((prev) => [
        ...prev,
        {
          id: createId('ev'),
          date: day.dateStr,
          title: data.title,
          startTime: data.startTime,
          endTime: data.endTime,
          note: data.note,
        },
      ]);
    }
    setHasUnsavedChanges(true);
    setEventModalState(null);
  };

  const handleDeleteEvent = (eventId: string) => {
    setEvents((prev) => prev.filter((ev) => ev.id !== eventId));
    setHasUnsavedChanges(true);
    setEventModalState(null);
  };

  // Staff CRUD
  const handleSaveStaff = (data: {
    name: string;
    contractType: ContractType;
    targetHours: number;
    daysPerWeek: number;
    note?: string;
    skills: ShiftRole[];
  }) => {
    const editing = staffModalState.editingEmployee;
    if (editing) {
      setEmployees((prev) =>
        prev.map((emp) =>
          emp.id === editing.id
            ? {
                ...emp,
                name: data.name,
                contractType: data.contractType,
                targetHours: data.targetHours,
                daysPerWeek: data.daysPerWeek,
                note: data.note,
                skills: data.skills,
              }
            : emp
        )
      );
      setToastMessage(`Đã cập nhật hồ sơ nhân sự ${data.name}.`);
    } else {
      const newEmp: Employee = {
        id: createId('emp'),
        name: data.name,
        contractType: data.contractType,
        targetHours: data.targetHours,
        daysPerWeek: data.daysPerWeek,
        note: data.note,
        skills: data.skills,
      };
      setEmployees((prev) => [...prev, newEmp]);
      setToastMessage(`Đã thêm nhân sự ${data.name}.`);
    }
    setHasUnsavedChanges(true);
    setStaffModalState({ open: false, editingEmployee: null });
  };

  const handleConfirmDeleteEmployee = (employee: Employee) => {
    setEmployees((prev) => prev.filter((e) => e.id !== employee.id));
    setShifts((prev) => prev.filter((s) => s.employeeId !== employee.id));
    setHasUnsavedChanges(true);
    setConfirmState(null);
    setToastMessage(`Đã xóa nhân sự ${employee.name}.`);
  };

  // Availability handlers
  const handleUpdateAvailability = (
    employeeId: string,
    dateStr: string,
    entry: AvailabilityEntry
  ) => {
    setAvailability((prev) => ({
      ...prev,
      [`${employeeId}_${dateStr}`]: entry,
    }));
    setHasUnsavedChanges(true);
  };

  const handleFillSampleAvailability = () => {
    const presetCycle: Array<{ start: string; end: string }> = [
      { start: '06:00', end: '14:00' },
      { start: '10:00', end: '18:00' },
      { start: '14:00', end: '22:00' },
      { start: '06:00', end: '10:00' },
      { start: '10:00', end: '14:00' },
      { start: '18:00', end: '22:00' },
    ];
    setAvailability((prev) => {
      const next = { ...prev };
      employees.forEach((emp, empIdx) => {
        const offDayIdx = (empIdx + 4) % 7;
        weekDays.forEach((day, dayIdx) => {
          const key = `${emp.id}_${day.dateStr}`;
          if (dayIdx === offDayIdx) {
            next[key] = { available: false, startTime: '00:00', endTime: '00:00' };
          } else {
            const slot = presetCycle[(empIdx + dayIdx) % presetCycle.length];
            next[key] = { available: true, startTime: slot.start, endTime: slot.end };
          }
        });
      });
      return next;
    });
    setHasUnsavedChanges(true);
    setToastMessage('Đã điền khung giờ rảnh mẫu cho tất cả nhân sự trong tuần.');
  };

  // Restore sample data
  const handleConfirmRestoreSample = () => {
    const restoredTs = '00:52:25 08/12/2026';
    setCurrentMonday(SAMPLE_WEEK_MONDAY);
    setEmployees(INITIAL_EMPLOYEES);
    setShifts(INITIAL_SHIFTS);
    setAvailability(INITIAL_AVAILABILITY);
    setEvents(INITIAL_EVENTS);
    setLastScheduledAt(restoredTs);
    setSavedAt(restoredTs);
    setHasUnsavedChanges(false);
    writeSavedSnapshot({
      employees: INITIAL_EMPLOYEES,
      shifts: INITIAL_SHIFTS,
      availability: INITIAL_AVAILABILITY,
      events: INITIAL_EVENTS,
      lastScheduledAt: restoredTs,
      savedAt: restoredTs,
    });
    setConfirmState(null);
    setToastMessage('Đã khôi phục dữ liệu mẫu FOH Operations.');
  };

  const existingShiftsForModalCell = useMemo(() => {
    if (!shiftModalState) return [];
    return shifts.filter(
      (s) =>
        s.employeeId === shiftModalState.employee.id &&
        s.date === shiftModalState.day.dateStr
    );
  }, [shiftModalState, shifts]);

  return (
    <div className="min-h-screen bg-[#F0F8FB] text-[#0F2C30]">
      {/* Top Utility Strip */}
      <div className="no-print border-b border-[#B8D2D6] bg-[#E8F4F7]">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-2 text-xs sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 font-bold text-[#0F2C30]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#0F4C54]" />
              <span>FOH Operations · Xếp ca</span>
            </div>
            <span className="text-[#9AC0C6]">|</span>
            <button
              type="button"
              onClick={() => setConfirmState({ type: 'restoreSample' })}
              className="font-semibold text-[#274D54] underline decoration-[#135B64]/60 underline-offset-2 transition-colors hover:text-[#0F4C54]"
            >
              Khôi phục dữ liệu mẫu
            </button>
          </div>

          <div className="flex items-center gap-3 font-medium text-[#274D54]">
            {hasUnsavedChanges ? (
              <>
                <button
                  type="button"
                  onClick={handleRevertToSaved}
                  className="font-semibold text-[#274D54] underline decoration-[#135B64]/60 underline-offset-2 transition-colors hover:text-[#0F4C54]"
                >
                  Hoàn tác bản đã lưu
                </button>
                <div className="flex items-center gap-1.5 font-bold text-[#8F2D06]">
                  <span>Có lịch mới chưa lưu</span>
                  <span className="h-2.5 w-2.5 rounded-full bg-[#D9531E]" />
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 font-semibold text-[#0C4148]">
                <span>Đã lưu cố định ({savedAt})</span>
                <span className="h-2.5 w-2.5 rounded-full bg-[#19ABB5]" />
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Container */}
      <div className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
        {/* Header Bar */}
        <header className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              {/* < Tuần > Pill */}
              <div className="no-print inline-flex items-center rounded-full border border-[#A6C9CE] bg-white px-1 py-0.5 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setCurrentMonday((m) => addDays(m, -7))}
                  className="rounded-full p-1 text-[#274D54] transition-colors hover:bg-[#EAF8F8] hover:text-[#0F4C54]"
                  aria-label="Tuần trước"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentMonday(SAMPLE_WEEK_MONDAY)}
                  className="px-2.5 py-0.5 text-xs font-bold text-[#0F2C30] hover:text-[#0F4C54]"
                >
                  Tuần
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentMonday((m) => addDays(m, 7))}
                  className="rounded-full p-1 text-[#274D54] transition-colors hover:bg-[#EAF8F8] hover:text-[#0F4C54]"
                  aria-label="Tuần sau"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </div>

              <h1 className="font-mono-tabular text-2xl font-bold tracking-tight text-[#0F4C54] sm:text-[26px]">
                Xếp ca {weekRangeLabel}
              </h1>
            </div>

            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-[#274D54]">
              Nhân sự đăng ký giờ rảnh ở tab <strong className="font-bold text-[#0F2C30]">Đăng ký rảnh</strong>. Quản lý bấm <strong className="font-bold text-[#0F2C30]">Xếp ca</strong> để máy xếp theo 6 khung giờ chuẩn (06–10h, 10–14h, 18–22h, 06–14h, 10–18h, 14–22h), rồi chỉnh tay và sao chép sang bảng FOH.
            </p>
          </div>

          {/* Right Action Buttons */}
          <div className="no-print flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setToastMessage('Trạng thái đồng bộ dữ liệu cục bộ đang bật với team.')}
              className="inline-flex items-center gap-2 rounded-full border border-[#72B6BE] bg-[#E3F5F7] px-3.5 py-2 text-xs font-bold text-[#0C4148] transition-colors hover:bg-[#D2EFF2] whitespace-nowrap"
            >
              <span className="h-2.5 w-2.5 rounded-full bg-[#19ABB5]" />
              Đã đồng bộ với team
            </button>

            <button
              type="button"
              onClick={() => setStaffModalState({ open: true, editingEmployee: null })}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#A6C9CE] bg-white px-4 py-2 text-xs font-bold text-[#0F2C30] transition-colors hover:bg-[#F3FAFB] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 text-[#0F4C54]" />
              Thêm người
            </button>

            <button
              type="button"
              onClick={handleRunAutoSchedule}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0F4C54] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#093338] whitespace-nowrap"
            >
              <Zap className="h-3.5 w-3.5" />
              Xếp ca
            </button>

            <button
              type="button"
              onClick={handleCopyToFoh}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#A6C9CE] bg-white px-4 py-2 text-xs font-bold text-[#0F2C30] transition-colors hover:bg-[#F3FAFB] whitespace-nowrap"
            >
              <ClipboardCopy className="h-3.5 w-3.5 text-[#274D54]" />
              Sao chép sang bảng FOH
            </button>
          </div>
        </header>

        {/* Tabs Navigation */}
        <nav className="no-print mt-5 flex items-center justify-between border-b border-[#B8D2D6]">
          <div className="flex items-center gap-6">
            {(
              [
                { id: 'schedule', label: 'Lịch xếp' },
                { id: 'availability', label: 'Đăng ký rảnh' },
                { id: 'staff', label: 'Hồ sơ nhân sự' },
              ] as Array<{ id: ActiveTab; label: string }>
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`border-b-2 pb-2.5 text-sm transition-colors whitespace-nowrap ${
                    isActive
                      ? 'border-[#0F4C54] font-bold text-[#0F4C54]'
                      : 'border-transparent font-semibold text-[#274D54] hover:text-[#0F2C30]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {toastMessage && (
            <span className="pb-2 text-xs font-bold text-[#0F4C54]">{toastMessage}</span>
          )}
        </nav>

        {/* Tab Content */}
        <div className="mt-4">
          {activeTab === 'schedule' && (
            <div className="space-y-3.5">
              {/* Role Filter Bar + Dư định biên row + nút Lưu dưới chữ OFF thục lề sang phải */}
              <div className="no-print space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {ROLE_ORDER.map((roleKey) => {
                    const cfg = ROLE_CONFIGS[roleKey];
                    const isSelected = activeRoleFilter === roleKey;

                    if (roleKey === 'OFF') {
                      return (
                        <div key={roleKey} className="relative flex items-center">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveOverBudgetFilter(false);
                              setActiveRoleFilter((prev) => (prev === roleKey ? null : roleKey));
                            }}
                            className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs transition-all whitespace-nowrap ${
                              isSelected
                                ? 'border-2 border-[#0F4C54] bg-white font-bold text-[#0F4C54] shadow-xs'
                                : 'border border-[#C8DFE3] bg-white/80 font-semibold text-[#0F2C30] hover:border-[#8ABAC0] hover:bg-white'
                            }`}
                          >
                            <span
                              className="h-4 w-4 shrink-0 rounded-[4px] border border-[#0F2C30]/35 shadow-2xs"
                              style={{ backgroundColor: cfg.swatchColor }}
                            />
                            <span>{cfg.filterLabel}</span>
                          </button>

                          <button
                            type="button"
                            onClick={handleSaveSchedule}
                            title={
                              hasUnsavedChanges
                                ? 'Bấm Lưu để cố định toàn bộ lịch mới'
                                : `Đã lưu cố định lúc ${savedAt}`
                            }
                            className={`hidden md:inline-flex md:absolute md:top-full md:left-5 md:mt-2 z-10 items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                              hasUnsavedChanges
                                ? 'border-[#0F4C54] bg-[#0F4C54] text-white shadow-xs hover:bg-[#093338]'
                                : 'border-[#72B6BE] bg-[#E3F5F7] text-[#0C4148] hover:bg-[#D2EFF2]'
                            }`}
                          >
                            {hasUnsavedChanges ? (
                              <Save className="h-3.5 w-3.5" />
                            ) : (
                              <Check className="h-3.5 w-3.5" />
                            )}
                            <span>Lưu</span>
                          </button>
                        </div>
                      );
                    }

                    return (
                      <button
                        key={roleKey}
                        type="button"
                        onClick={() => {
                          setActiveOverBudgetFilter(false);
                          setActiveRoleFilter((prev) => (prev === roleKey ? null : roleKey));
                        }}
                        className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs transition-all whitespace-nowrap ${
                          isSelected
                            ? 'border-2 border-[#0F4C54] bg-white font-bold text-[#0F4C54] shadow-xs'
                            : 'border border-[#C8DFE3] bg-white/80 font-semibold text-[#0F2C30] hover:border-[#8ABAC0] hover:bg-white'
                        }`}
                      >
                        <span
                          className="h-4 w-4 shrink-0 rounded-[4px] border border-[#0F2C30]/35 shadow-2xs"
                          style={{ backgroundColor: cfg.swatchColor }}
                        />
                        <span>{cfg.filterLabel}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Second legend row: Dư định biên (máy xếp để đủ ngày công) + mobile Save fallback */}
                <div className="flex min-h-[30px] flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRoleFilter(null);
                      setActiveOverBudgetFilter((prev) => !prev);
                    }}
                    className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs transition-all whitespace-nowrap ${
                      activeOverBudgetFilter
                        ? 'border-2 border-[#D9531E] bg-white font-bold text-[#8F2D06] shadow-xs'
                        : 'border border-[#C8DFE3] bg-white/80 font-semibold text-[#0F2C30] hover:border-[#D9531E]/60 hover:bg-white'
                    }`}
                  >
                    <span className="h-4 w-5 shrink-0 rounded-[4px] border-2 border-dashed border-[#D9531E] bg-white" />
                    <span>Dư định biên (máy xếp để đủ ngày công)</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSaveSchedule}
                    className={`inline-flex md:hidden items-center gap-1.5 rounded-full border px-3.5 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                      hasUnsavedChanges
                        ? 'border-[#0F4C54] bg-[#0F4C54] text-white shadow-xs hover:bg-[#093338]'
                        : 'border-[#72B6BE] bg-[#E3F5F7] text-[#0C4148] hover:bg-[#D2EFF2]'
                    }`}
                  >
                    {hasUnsavedChanges ? (
                      <Save className="h-3.5 w-3.5" />
                    ) : (
                      <Check className="h-3.5 w-3.5" />
                    )}
                    <span>Lưu</span>
                  </button>
                </div>
              </div>

              {/* Stats Summary Strip */}
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-xl border border-[#B8D2D6] bg-white px-4 py-2.5 text-xs font-medium text-[#274D54]">
                <div>
                  Định biên tuần:{' '}
                  <strong className="font-mono-tabular font-bold text-[#0F2C30]">
                    {formatHoursComma(weekStats.budgetHours, 2)} h
                  </strong>{' '}
                  <span className="text-[#274D54]">({weekStats.eventDaysCount} ngày sự kiện)</span>
                </div>
                <div>
                  Đã phủ:{' '}
                  <strong className="font-mono-tabular font-bold text-[#0F2C30]">
                    {formatHoursComma(weekStats.scheduledHours, 2)} h ({weekStats.coveragePercent}%)
                  </strong>
                </div>
                <div>
                  Giờ xếp:{' '}
                  <strong className="font-mono-tabular font-bold text-[#0F2C30]">
                    {formatHoursComma(weekStats.scheduledHours, 2)} h
                  </strong>
                </div>
                <div>
                  Xếp lúc{' '}
                  <strong className="font-mono-tabular font-bold text-[#0F2C30]">
                    {lastScheduledAt}
                  </strong>
                </div>
                <div>
                  Chỉnh tay đã ghi:{' '}
                  <strong className="font-mono-tabular font-bold text-[#0F2C30]">
                    {weekStats.manualLockedCount}
                  </strong>{' '}
                  <span className="text-[#274D54]">(khóa khi máy xếp tự động)</span>
                </div>
              </div>

              {/* Filter & Search Row */}
              <div className="no-print flex flex-wrap items-center justify-between gap-3">
                <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0F2C30]">
                  <input
                    type="checkbox"
                    checked={hideEmptyEmployees}
                    onChange={(e) => setHideEmptyEmployees(e.target.checked)}
                    className="h-4 w-4 rounded border-[#7EAAB1] text-[#0F4C54] focus:ring-[#19ABB5]"
                  />
                  <span>Ẩn người không có ca trong tuần</span>
                </label>

                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#274D54]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm tên nhân viên..."
                    className="w-56 rounded-full border border-[#A6C9CE] bg-white py-1.5 pr-4 pl-8 text-xs font-medium text-[#0F2C30] placeholder:text-[#4C6E75] focus:border-[#0F4C54] focus:outline-none"
                  />
                </div>
              </div>

              {/* Schedule Grid */}
              <ScheduleGrid
                employees={employees}
                days={weekDays}
                shifts={shifts}
                events={events}
                activeRoleFilter={activeRoleFilter}
                activeOverBudgetFilter={activeOverBudgetFilter}
                hideEmptyEmployees={hideEmptyEmployees}
                searchQuery={searchQuery}
                onCellClick={(employee, day) =>
                  setShiftModalState({ employee, day, editingShift: null })
                }
                onShiftClick={(employee, day, shift) =>
                  setShiftModalState({ employee, day, editingShift: shift })
                }
                onAddEventClick={(day) =>
                  setEventModalState({ day, editingEvent: null })
                }
                onEditEventClick={(day, event) =>
                  setEventModalState({ day, editingEvent: event })
                }
              />
            </div>
          )}

          {activeTab === 'availability' && (
            <AvailabilityTab
              employees={employees}
              days={weekDays}
              availability={availability}
              onUpdateAvailability={handleUpdateAvailability}
              onFillSampleAvailability={handleFillSampleAvailability}
              onSaveAndRunSchedule={handleRunAutoSchedule}
            />
          )}

          {activeTab === 'staff' && (
            <StaffTab
              employees={employees}
              onAddStaff={() =>
                setStaffModalState({ open: true, editingEmployee: null })
              }
              onEditStaff={(emp) =>
                setStaffModalState({ open: true, editingEmployee: emp })
              }
              onDeleteStaff={(emp) =>
                setConfirmState({ type: 'deleteEmployee', employee: emp })
              }
            />
          )}
        </div>
      </div>

      {/* Modals */}
      {shiftModalState && (
        <ShiftModal
          employee={shiftModalState.employee}
          day={shiftModalState.day}
          weekDays={weekDays}
          existingShiftsInCell={existingShiftsForModalCell}
          editingShift={shiftModalState.editingShift}
          onSaveDayShifts={handleSaveDayShifts}
          onDeleteDayShifts={handleDeleteDayShifts}
          onClose={() => setShiftModalState(null)}
        />
      )}

      {eventModalState && (
        <EventModal
          day={eventModalState.day}
          editingEvent={eventModalState.editingEvent}
          onSave={handleSaveEvent}
          onDelete={handleDeleteEvent}
          onClose={() => setEventModalState(null)}
        />
      )}

      {staffModalState.open && (
        <StaffModal
          editingEmployee={staffModalState.editingEmployee}
          onSave={handleSaveStaff}
          onClose={() => setStaffModalState({ open: false, editingEmployee: null })}
        />
      )}

      {confirmState?.type === 'deleteEmployee' && (
        <ConfirmModal
          title="Xóa nhân sự khỏi danh sách?"
          description={`Toàn bộ ca làm việc của ${confirmState.employee.name} cũng sẽ bị xóa. Hành động này không thể hoàn tác.`}
          confirmLabel="Xóa nhân sự"
          confirmTone="danger"
          onConfirm={() => handleConfirmDeleteEmployee(confirmState.employee)}
          onCancel={() => setConfirmState(null)}
        />
      )}

      {confirmState?.type === 'restoreSample' && (
        <ConfirmModal
          title="Khôi phục dữ liệu mẫu?"
          description="Thao tác này sẽ đặt lại danh sách nhân sự, giờ rảnh, sự kiện và lịch mẫu tuần 12–18/10/2026 như ban đầu."
          confirmLabel="Khôi phục"
          confirmTone="primary"
          onConfirm={handleConfirmRestoreSample}
          onCancel={() => setConfirmState(null)}
        />
      )}
    </div>
  );
};

export default App;
