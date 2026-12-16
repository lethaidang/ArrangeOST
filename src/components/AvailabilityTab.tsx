import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ExternalLink,
  KeyRound,
  Plus,
  Search,
  Users,
  X,
} from 'lucide-react';
import type {
  AvailabilityEntry,
  AvailabilityMap,
  ContractType,
  DayColumn,
  Employee,
  FormSubmissionMeta,
  ShiftRole,
} from '../types/schedule';
import { formatFullSlashWeekRange, getVietnamDateISO } from '../utils/dateUtils';
import {
  AVAILABILITY_PRESETS,
  formatHoursComma,
  STANDARD_HOUR_BOUNDARIES,
  timeToMinutes,
} from '../utils/shiftUtils';
import { DayRegistrationRow, getNormalizedSlots } from './DayRegistrationRow';

interface AvailabilityTabProps {
  employees: Employee[];
  days: DayColumn[];
  currentMonday: string;
  todayDateStr?: string;
  availability: AvailabilityMap;
  submittedWeekKeys: Record<string, boolean>;
  formMetaByEmpWeek: Record<string, FormSubmissionMeta>;
  isSyncingForms?: boolean;
  canManage?: boolean;
  aiError?: string | null;
  onDismissError?: () => void;
  onPrevWeek: () => void;
  onNextWeek: () => void;
  onUpdateAvailability: (
    employeeId: string,
    dateStr: string,
    entry: AvailabilityEntry
  ) => void;
  onSyncForms?: () => void;
  onOpenWebForm?: () => void;
  onAddStaff?: () => void;
  onQuickAddStaffWithId?: (
    name: string
  ) => { ok: boolean; error?: string; employee?: Employee };
}

type ViewMode = 'form' | 'matrix';
type ContractFilter = 'ALL' | ContractType;

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'NV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  const secondLast = parts[parts.length - 2][0] ?? '';
  const last = parts[parts.length - 1][0] ?? '';
  return `${secondLast}${last}`.toUpperCase();
}

function getEntryDurationHours(entry: AvailabilityEntry | undefined): number {
  if (!entry || !entry.available) return 0;
  const slots = getNormalizedSlots(entry);
  return slots.reduce((sum, slot) => {
    const start = timeToMinutes(slot.startTime);
    const end = timeToMinutes(slot.endTime);
    return end > start ? sum + (end - start) / 60 : sum;
  }, 0);
}

export const AvailabilityTab: React.FC<AvailabilityTabProps> = ({
  employees,
  days,
  currentMonday,
  todayDateStr,
  availability,
  submittedWeekKeys,
  formMetaByEmpWeek,
  isSyncingForms = false,
  canManage = false,
  aiError = null,
  onDismissError,
  onPrevWeek,
  onNextWeek,
  onUpdateAvailability,
  onSyncForms,
  onOpenWebForm,
  onAddStaff,
  onQuickAddStaffWithId,
}) => {
  const activeTodayStr = todayDateStr ?? getVietnamDateISO();
  const [viewMode, setViewMode] = useState<ViewMode>('form');
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>(
    employees[0]?.id ?? ''
  );
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [contractFilter, setContractFilter] = useState<ContractFilter>('ALL');
  const [isIdTableModalOpen, setIsIdTableModalOpen] = useState<boolean>(false);
  const [quickStaffName, setQuickStaffName] = useState<string>('');
  const [quickStaffError, setQuickStaffError] = useState<string | null>(null);
  const [copiedStaffId, setCopiedStaffId] = useState<string | null>(null);
  const [copiedAllIds, setCopiedAllIds] = useState<boolean>(false);

  useEffect(() => {
    if (!canManage) {
      setIsIdTableModalOpen(false);
    }
  }, [canManage]);

  // Matrix cell modal state (used in "Bảng tổng hợp đội" mode)
  const [editingCell, setEditingCell] = useState<{
    employee: Employee;
    day: DayColumn;
  } | null>(null);
  const [modalAvailable, setModalAvailable] = useState<boolean>(true);
  const [modalStart, setModalStart] = useState<string>('06:00');
  const [modalEnd, setModalEnd] = useState<string>('14:00');
  const [modalNote, setModalNote] = useState<string>('');
  const [modalRole, setModalRole] = useState<ShiftRole | undefined>(undefined);

  const selectedEmployee = useMemo(() => {
    return (
      employees.find((emp) => emp.id === selectedEmployeeId) ?? employees[0] ?? null
    );
  }, [employees, selectedEmployeeId]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      if (contractFilter !== 'ALL' && emp.contractType !== contractFilter) {
        return false;
      }
      if (q && !emp.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [employees, searchQuery, contractFilter]);

  const getRawEntry = (
    employeeId: string,
    dateStr: string
  ): AvailabilityEntry | undefined => {
    return availability[`${employeeId}_${dateStr}`];
  };

  const getDefaultRoleForEmployee = (emp: Employee | null): ShiftRole => {
    const first = emp?.skills.find((s) => s !== 'OFF');
    return first ?? 'Service';
  };

  const getEmployeeWeekStats = (employeeId: string) => {
    let workingDays = 0;
    let offDays = 0;
    let unregisteredDays = 0;
    let totalShifts = 0;
    let totalHours = 0;

    for (const day of days) {
      const raw = getRawEntry(employeeId, day.dateStr);
      if (!raw) {
        unregisteredDays++;
        continue;
      }
      if (raw.available) {
        workingDays++;
        totalShifts += getNormalizedSlots(raw).length;
        totalHours += getEntryDurationHours(raw);
      } else {
        offDays++;
      }
    }

    return {
      workingDays,
      offDays,
      unregisteredDays,
      totalShifts,
      totalHours,
    };
  };

  const activeStats = selectedEmployee
    ? getEmployeeWeekStats(selectedEmployee.id)
    : null;

  const weekLabel = useMemo(
    () => formatFullSlashWeekRange(currentMonday),
    [currentMonday]
  );

  const handleSelectEmployee = (empId: string) => {
    setSelectedEmployeeId(empId);
  };

  const activeFormMeta = selectedEmployee
    ? formMetaByEmpWeek[`${selectedEmployee.id}_${currentMonday}`]
    : undefined;

  const handleCopyStaffCode = async (emp: Employee) => {
    if (!emp.staffCode) return;
    try {
      await navigator.clipboard.writeText(emp.staffCode);
      setCopiedStaffId(emp.id);
      window.setTimeout(() => {
        setCopiedStaffId((prev) => (prev === emp.id ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleCopyAllStaffCodes = async () => {
    if (employees.length === 0) return;
    const text = employees
      .map((emp, idx) => `${idx + 1}. ${emp.name} — ID: ${emp.staffCode}`)
      .join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAllIds(true);
      window.setTimeout(() => setCopiedAllIds(false), 2200);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleQuickAddStaffSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!onQuickAddStaffWithId) return;
    const res = onQuickAddStaffWithId(quickStaffName);
    if (!res.ok) {
      setQuickStaffError(res.error ?? 'Không thể thêm nhân sự.');
      return;
    }
    setQuickStaffName('');
    setQuickStaffError(null);
  };

  // Matrix editor handlers
  const openMatrixEditor = (employee: Employee, day: DayColumn) => {
    const key = `${employee.id}_${day.dateStr}`;
    const existing = availability[key];
    setEditingCell({ employee, day });
    setModalNote(existing?.note ?? '');
    setModalRole(existing?.slots?.[0]?.role ?? existing?.role);
    if (existing && existing.available) {
      setModalAvailable(true);
      const validStart = STANDARD_HOUR_BOUNDARIES.slice(0, -1).includes(existing.startTime)
        ? existing.startTime
        : '06:00';
      const fallbackEnd =
        STANDARD_HOUR_BOUNDARIES.find((t) => t > validStart) ?? '22:00';
      const validEnd =
        STANDARD_HOUR_BOUNDARIES.includes(existing.endTime) &&
        existing.endTime > validStart
          ? existing.endTime
          : fallbackEnd;
      setModalStart(validStart);
      setModalEnd(validEnd);
    } else if (existing && !existing.available) {
      setModalAvailable(false);
      setModalStart('06:00');
      setModalEnd('14:00');
    } else {
      setModalAvailable(true);
      setModalStart('06:00');
      setModalEnd('14:00');
    }
  };

  const handleSaveMatrixCell = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCell) return;
    const role = modalRole ?? getDefaultRoleForEmployee(editingCell.employee);
    onUpdateAvailability(
      editingCell.employee.id,
      editingCell.day.dateStr,
      modalAvailable
        ? {
            available: true,
            startTime: modalStart,
            endTime: modalEnd,
            role,
            slots: [{ startTime: modalStart, endTime: modalEnd, role }],
            note: modalNote.trim() || undefined,
          }
        : {
            available: false,
            startTime: '00:00',
            endTime: '00:00',
            note: modalNote.trim() || undefined,
          }
    );
    setEditingCell(null);
  };

  return (
    <div className="space-y-4">
      {aiError && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-[#E2B4B0] bg-[#FDF2F2] px-4 py-3 text-xs font-semibold text-[#8F2420]">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{aiError}</span>
          </div>
          {onDismissError && (
            <button
              type="button"
              onClick={onDismissError}
              className="rounded p-0.5 text-[#8F2420] hover:bg-[#F7DCDA]"
              aria-label="Đóng thông báo lỗi"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Top View Mode Switcher & Simple "Mở form" / "Link website form" Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-xl border border-[#B8D2D6] bg-[#E8F4F7] p-1">
          <button
            type="button"
            onClick={() => setViewMode('form')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
              viewMode === 'form'
                ? 'bg-white text-[#0F4C54] shadow-2xs'
                : 'text-[#274D54] hover:text-[#0F2C30]'
            }`}
          >
            Biểu mẫu từng người
          </button>
          <button
            type="button"
            onClick={() => setViewMode('matrix')}
            className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
              viewMode === 'matrix'
                ? 'bg-white text-[#0F4C54] shadow-2xs'
                : 'text-[#274D54] hover:text-[#0F2C30]'
            }`}
          >
            Bảng tổng hợp đội ({employees.length})
          </button>
        </div>

        {canManage && (
          <div className="flex flex-wrap items-center gap-2">
            {onSyncForms && (
              <button
                type="button"
                onClick={onSyncForms}
                disabled={isSyncingForms}
                title="Đồng bộ lịch mới nhất từ Form"
                className="inline-flex items-center rounded-xl border border-[#A6C9CE] bg-white px-3.5 py-1.5 text-xs font-bold text-[#0F4C54] transition-colors hover:bg-[#E3F5F7] disabled:opacity-70 whitespace-nowrap"
              >
                <span>{isSyncingForms ? 'Đang đồng bộ...' : 'Đồng bộ'}</span>
              </button>
            )}

            {onOpenWebForm && (
              <button
                type="button"
                onClick={onOpenWebForm}
                className="inline-flex items-center rounded-xl bg-[#0F4C54] px-4 py-1.5 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-[#093338] whitespace-nowrap"
              >
                <span>Mở form</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setQuickStaffError(null);
                setIsIdTableModalOpen(true);
              }}
              className="inline-flex items-center rounded-xl border border-[#0F4C54] bg-white px-3.5 py-1.5 text-xs font-bold text-[#0F4C54] shadow-2xs transition-colors hover:bg-[#E3F5F7] whitespace-nowrap"
            >
              <span>Bảng ID ({employees.length})</span>
            </button>
          </div>
        )}
      </div>

      {viewMode === 'form' ? (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[330px_minmax(0,1fr)] lg:items-start">
          {/* Left Multi-Person Directory Container */}
          <aside className="rounded-2xl border border-[#B8D2D6] bg-white p-4 shadow-xs">
            <div className="flex items-center justify-between gap-2 pb-3">
              <div className="flex items-center gap-2">
                <Users className="h-4 w-4 text-[#0F4C54]" />
                <h2 className="text-sm font-bold text-[#0F2C30]">
                  Danh sách nhân sự
                </h2>
                <span className="font-mono-tabular text-xs font-semibold text-[#3C6269]">
                  · {employees.length} người
                </span>
              </div>
              {canManage && onAddStaff && (
                <button
                  type="button"
                  onClick={onAddStaff}
                  className="inline-flex items-center gap-1 rounded-lg border border-[#A6C9CE] bg-[#F5FAFB] px-2.5 py-1 text-xs font-bold text-[#0F4C54] transition-colors hover:bg-[#E3F5F7] whitespace-nowrap"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Thêm
                </button>
              )}
            </div>

            {/* Search & Contract Filter */}
            <div className="space-y-2.5 border-b border-[#DCEBEF] pb-3">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#3C6269]" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm tên nhân sự..."
                  className="w-full rounded-xl border border-[#C8DFE3] bg-[#F8FCFD] py-2 pr-3 pl-8 text-xs font-medium text-[#0F2C30] placeholder:text-[#4C6E75] focus:border-[#0F4C54] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-3 gap-1 rounded-xl bg-[#EDF6F8] p-1">
                {(
                  [
                    { id: 'ALL', label: `Tất cả (${employees.length})` },
                    {
                      id: 'FT',
                      label: `FT (${employees.filter((e) => e.contractType === 'FT').length})`,
                    },
                    {
                      id: 'PT',
                      label: `PT (${employees.filter((e) => e.contractType === 'PT').length})`,
                    },
                  ] as Array<{ id: ContractFilter; label: string }>
                ).map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setContractFilter(item.id)}
                    className={`rounded-lg py-1 text-[11px] font-bold transition-colors whitespace-nowrap ${
                      contractFilter === item.id
                        ? 'bg-white text-[#0F4C54] shadow-2xs'
                        : 'text-[#274D54] hover:text-[#0F2C30]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Scrollable Multi-Person List */}
            <div className="mt-2 max-h-[620px] divide-y divide-[#E4EFF2] overflow-y-auto pr-1">
              {filteredEmployees.length === 0 ? (
                <div className="py-8 text-center text-xs font-medium text-[#3C6269]">
                  Không tìm thấy nhân sự phù hợp.
                </div>
              ) : (
                filteredEmployees.map((emp) => {
                  const isSelected = selectedEmployee?.id === emp.id;
                  const stats = getEmployeeWeekStats(emp.id);
                  const hasAnyData = stats.workingDays + stats.offDays > 0;
                  const isSubmitted =
                    Boolean(submittedWeekKeys[`${emp.id}_${currentMonday}`]) ||
                    hasAnyData;

                  return (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => handleSelectEmployee(emp.id)}
                      className={`flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition-colors ${
                        isSelected ? 'bg-[#E3F5F7]' : 'hover:bg-[#F5FAFB]'
                      }`}
                    >
                      <div
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          isSelected
                            ? 'bg-[#0F4C54] text-white'
                            : 'bg-[#DCEFF3] text-[#0F4C54]'
                        }`}
                      >
                        {getInitials(emp.name)}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs font-bold uppercase tracking-tight text-[#0F2C30]">
                            {emp.name}
                          </span>
                          {isSubmitted ? (
                            <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-bold text-[#0F4C54]">
                              <Check className="h-3 w-3" />
                              Đã gửi
                            </span>
                          ) : (
                            <span className="shrink-0 text-[11px] font-semibold text-[#4C6E75]">
                              Chưa gửi form
                            </span>
                          )}
                        </div>

                        <div className="mt-0.5 flex items-center gap-1.5 text-[11px] font-medium text-[#274D54]">
                          <span>{emp.contractType}</span>
                          <span aria-hidden="true">·</span>
                          {hasAnyData ? (
                            <>
                              <span className="font-mono-tabular">
                                {stats.totalShifts} ca / {stats.offDays} OFF
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono-tabular font-semibold text-[#0F4C54]">
                                {formatHoursComma(
                                  stats.totalHours,
                                  stats.totalHours % 1 === 0 ? 0 : 1
                                )}
                                h
                              </span>
                            </>
                          ) : (
                            <span className="text-[#4C6E75]">Chưa có lịch tuần này</span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </aside>

          {/* Right Individual Time Registration Card */}
          {selectedEmployee && activeStats ? (
            <div className="rounded-2xl border border-[#B8D2D6] bg-white p-5 shadow-xs sm:p-7">
              {/* Card Title + Week Switcher */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4EFF2] pb-4">
                <h2 className="text-lg font-extrabold uppercase tracking-tight text-[#0F2C30] sm:text-xl">
                  ĐĂNG KÝ LỊCH LÀM VIỆC
                </h2>

                <div className="inline-flex items-center gap-1 rounded-full border border-[#B8D2D6] bg-[#F8FCFD] px-1.5 py-1">
                  <button
                    type="button"
                    onClick={onPrevWeek}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-[#274D54] transition-colors hover:bg-[#E3F5F7] hover:text-[#0F4C54]"
                    aria-label="Tuần trước"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <span className="font-mono-tabular px-2 text-xs font-bold text-[#0F2C30] whitespace-nowrap sm:text-[13px]">
                    Tuần: {weekLabel}
                  </span>
                  <button
                    type="button"
                    onClick={onNextWeek}
                    className="flex h-7 w-7 items-center justify-center rounded-full text-[#274D54] transition-colors hover:bg-[#E3F5F7] hover:text-[#0F4C54]"
                    aria-label="Tuần sau"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {/* Employee Profile Header Row */}
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3.5">
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-[#A6D6DC] bg-[#E3F5F7] text-sm font-extrabold text-[#0F4C54]">
                    {getInitials(selectedEmployee.name)}
                  </div>
                  <div>
                    <div className="text-base font-extrabold uppercase tracking-tight text-[#0F2C30]">
                      {selectedEmployee.name}
                    </div>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-[#3C6269]">
                      <span>{selectedEmployee.contractType}</span>
                      <span aria-hidden="true">•</span>
                      <span>
                        {selectedEmployee.skills
                          .filter((s) => s !== 'OFF')
                          .join('/') || 'Nhân sự FOH'}
                      </span>
                      <span aria-hidden="true">•</span>
                      <span className="font-mono-tabular">
                        {activeStats.workingDays} ngày làm
                      </span>
                      <span aria-hidden="true">•</span>
                      <span className="font-mono-tabular">
                        {activeStats.offDays} ngày OFF
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {activeFormMeta && (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#8ABAC0] bg-[#E3F5F7] px-2.5 py-1 text-[11px] font-bold text-[#0F4C54]">
                      <Check className="h-3 w-3" />
                      Đã nhận từ form ({activeFormMeta.submittedAt})
                    </span>
                  )}
                  {selectedEmployee.note && (
                    <div className="text-xs font-medium italic text-[#3C6269]">
                      Ghi chú hồ sơ: {selectedEmployee.note}
                    </div>
                  )}
                </div>
              </div>

              {/* 7-Day Multi-Shift Schedule Rows */}
              <div className="mt-5 space-y-2.5">
                {days.map((day) => (
                  <DayRegistrationRow
                    key={`${selectedEmployee.id}_${day.dateStr}`}
                    day={day}
                    entry={getRawEntry(selectedEmployee.id, day.dateStr)}
                    defaultRole={getDefaultRoleForEmployee(selectedEmployee)}
                    todayDateStr={activeTodayStr}
                    onChange={(nextEntry) =>
                      onUpdateAvailability(selectedEmployee.id, day.dateStr, nextEntry)
                    }
                  />
                ))}
              </div>

              {/* Weekly Summary: Hours, Work Shifts, and OFF */}
              <div className="mt-5 rounded-xl border border-[#DCEBEF] bg-[#F5FAFB] px-4 py-3 text-sm font-medium text-[#274D54]">
                <p className="font-mono-tabular">
                  Số giờ làm:{' '}
                  <strong className="font-extrabold text-[#0F4C54]">
                    {formatHoursComma(
                      activeStats.totalHours,
                      activeStats.totalHours % 1 === 0 ? 0 : 1
                    )}{' '}
                    giờ
                  </strong>{' '}
                  <span aria-hidden="true">•</span>{' '}
                  <strong className="font-bold text-[#0F2C30]">
                    {activeStats.totalShifts} ca đi làm
                  </strong>{' '}
                  <span aria-hidden="true">•</span>{' '}
                  <strong className="font-bold text-[#0F2C30]">
                    {activeStats.offDays} OFF
                  </strong>
                </p>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-[#B8D2D6] bg-white p-8 text-center text-sm font-medium text-[#274D54]">
              Chưa có nhân sự nào trong danh sách. Hãy bấm Thêm người để bắt đầu.
            </div>
          )}
        </div>
      ) : (
        /* Matrix Overview Table ("Bảng tổng hợp đội") */
        <div className="overflow-x-auto rounded-2xl border border-[#B8D2D6] bg-white shadow-xs">
          <table className="w-full min-w-[1040px] border-collapse text-left">
            <thead>
              <tr className="border-b border-[#B8D2D6] bg-[#E8F4F7]">
                <th className="w-[210px] border-r border-[#C8DFE3] px-4 py-3 text-xs font-bold text-[#0F2C30]">
                  Nhân sự ({employees.length})
                </th>
                {days.map((day) => {
                  const isToday = day.dateStr === activeTodayStr;
                  return (
                    <th
                      key={day.dateStr}
                      className={`font-mono-tabular min-w-[125px] border-r border-[#C8DFE3] px-3 py-3 text-left text-xs font-bold last:border-r-0 ${
                        isToday ? 'bg-[#D7EFF3] text-[#0F4C54]' : 'text-[#0F2C30]'
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        <span>
                          {day.dayShort} {day.displayDate}
                        </span>
                        {isToday && (
                          <span className="rounded bg-[#0F4C54] px-1.5 py-0.5 text-[10px] font-bold text-white whitespace-nowrap">
                            Hôm nay
                          </span>
                        )}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>

            <tbody className="divide-y divide-[#D6E7EA]">
              {employees.map((emp) => {
                const skillsSummary = emp.skills.filter((s) => s !== 'OFF').join('/');
                return (
                  <tr key={emp.id} className="transition-colors hover:bg-[#F5FAFB]">
                    <td className="border-r border-[#C8DFE3] px-4 py-3 align-middle">
                      <button
                        type="button"
                        onClick={() => {
                          handleSelectEmployee(emp.id);
                          setViewMode('form');
                        }}
                        className="text-left group"
                      >
                        <div className="text-[13px] font-bold uppercase tracking-tight text-[#0F2C30] group-hover:text-[#0F4C54] group-hover:underline">
                          {emp.name}
                        </div>
                        <div className="mt-0.5 text-xs font-medium text-[#274D54]">
                          {emp.contractType} · {skillsSummary || 'Chưa gắn vị trí'}
                        </div>
                      </button>
                    </td>

                    {days.map((day) => {
                      const entry = availability[`${emp.id}_${day.dateStr}`];
                      const isUnsubmitted = !entry;
                      const isAvail = Boolean(entry?.available);
                      const slots = entry ? getNormalizedSlots(entry) : [];

                      return (
                        <td
                          key={day.dateStr}
                          className="border-r border-[#C8DFE3] px-2.5 py-2.5 align-middle last:border-r-0"
                        >
                          <button
                            type="button"
                            onClick={() => openMatrixEditor(emp, day)}
                            title={entry?.note || undefined}
                            className={`w-full rounded-lg px-2.5 py-2 text-center text-xs transition-colors ${
                              isUnsubmitted
                                ? 'border border-dashed border-[#B8D2D6] bg-white font-semibold text-[#4C6E75] hover:border-[#0F4C54] hover:bg-[#F5FAFB]'
                                : isAvail
                                  ? 'border-2 border-[#45A7B3] bg-[#D0EFF3] font-bold text-[#0D434A] hover:bg-[#BFE7EC]'
                                  : 'border border-[#B8CCD0] bg-[#E9F1F3] font-semibold text-[#35494E] hover:bg-[#DCE7EA]'
                            }`}
                          >
                            {isUnsubmitted ? (
                              <div className="whitespace-nowrap">Chưa gửi form</div>
                            ) : isAvail ? (
                              <div className="space-y-0.5">
                                {slots.map((sl, idx) => (
                                  <div key={idx} className="font-mono-tabular whitespace-nowrap">
                                    {sl.startTime}–{sl.endTime}
                                    {sl.role ? ` · ${sl.role}` : ''}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="whitespace-nowrap">Bận / OFF</div>
                            )}
                            {entry?.note && (
                              <div className="mt-0.5 truncate text-[11px] font-medium italic">
                                {entry.note}
                              </div>
                            )}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Matrix Cell Edit Modal */}
      {editingCell && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A3F46]/45 p-4"
          onClick={() => setEditingCell(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#B8D2D6] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#D6E7EA] pb-4">
              <div>
                <h3 className="text-base font-bold text-[#0F4C54]">
                  Đăng ký thời gian làm việc
                </h3>
                <p className="mt-0.5 text-xs font-semibold text-[#274D54]">
                  {editingCell.employee.name} · {editingCell.day.dayFull} (
                  {editingCell.day.displayDate})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                className="rounded-lg p-1 text-[#274D54] hover:bg-[#F3FAFB] hover:text-[#0F2C30]"
                aria-label="Đóng"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveMatrixCell} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setModalAvailable(true)}
                  className={`rounded-lg border px-3 py-2 text-xs font-bold transition-colors ${
                    modalAvailable
                      ? 'border-2 border-[#0F4C54] bg-[#D0EFF3] text-[#0D434A]'
                      : 'border-[#A6C9CE] bg-white text-[#274D54] hover:bg-[#F3FAFB]'
                  }`}
                >
                  Có thể đi làm
                </button>
                <button
                  type="button"
                  onClick={() => setModalAvailable(false)}
                  className={`rounded-lg border px-3 py-2 text-xs font-bold transition-colors ${
                    !modalAvailable
                      ? 'border-[#35494E] bg-[#4A6268] text-white'
                      : 'border-[#A6C9CE] bg-white text-[#274D54] hover:bg-[#F3FAFB]'
                  }`}
                >
                  Bận / OFF
                </button>
              </div>

              {modalAvailable && (
                <>
                  <div>
                    <span className="block text-xs font-bold text-[#0F2C30]">
                      Chọn nhanh khung giờ làm
                    </span>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {AVAILABILITY_PRESETS.map((preset) => {
                        const active =
                          modalStart === preset.startTime && modalEnd === preset.endTime;
                        return (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => {
                              setModalStart(preset.startTime);
                              setModalEnd(preset.endTime);
                            }}
                            className={`font-mono-tabular rounded-md border px-2.5 py-1.5 text-xs font-bold transition-colors ${
                              active
                                ? 'border-[#0F4C54] bg-[#0F4C54] text-white'
                                : 'border-[#A6C9CE] bg-[#F3FAFB] text-[#0F2C30] hover:bg-[#D1F2F5]'
                            }`}
                          >
                            {preset.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#0F2C30]">
                        Từ giờ
                      </label>
                      <select
                        value={modalStart}
                        onChange={(e) => {
                          const nextStart = e.target.value;
                          setModalStart(nextStart);
                          if (modalEnd <= nextStart) {
                            const nextIdx =
                              STANDARD_HOUR_BOUNDARIES.indexOf(nextStart) + 1;
                            if (nextIdx < STANDARD_HOUR_BOUNDARIES.length) {
                              setModalEnd(STANDARD_HOUR_BOUNDARIES[nextIdx]);
                            }
                          }
                        }}
                        className="font-mono-tabular mt-1.5 w-full rounded-lg border border-[#8FBAC0] bg-white px-3 py-2 text-sm font-semibold text-[#0F2C30] focus:border-[#0F4C54] focus:outline-none"
                      >
                        {STANDARD_HOUR_BOUNDARIES.slice(0, -1).map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#0F2C30]">
                        Đến giờ
                      </label>
                      <select
                        value={modalEnd}
                        onChange={(e) => setModalEnd(e.target.value)}
                        className="font-mono-tabular mt-1.5 w-full rounded-lg border border-[#8FBAC0] bg-white px-3 py-2 text-sm font-semibold text-[#0F2C30] focus:border-[#0F4C54] focus:outline-none"
                      >
                        {STANDARD_HOUR_BOUNDARIES.filter((t) => t > modalStart).map(
                          (t) => (
                            <option key={t} value={t}>
                              {t}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-bold text-[#0F2C30]">
                  Ghi chú thời gian làm (tùy chọn)
                </label>
                <textarea
                  rows={2}
                  value={modalNote}
                  onChange={(e) => setModalNote(e.target.value)}
                  placeholder="Ví dụ: Có thể nhận thêm ca tối, nghỉ tuần..."
                  className="mt-1.5 w-full resize-none rounded-lg border border-[#8FBAC0] px-3 py-2 text-sm font-medium text-[#0F2C30] placeholder:text-[#4C6E75] focus:border-[#0F4C54] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-[#D6E7EA] pt-4">
                <button
                  type="button"
                  onClick={() => setEditingCell(null)}
                  className="rounded-lg border border-[#A6C9CE] bg-white px-4 py-2 text-xs font-bold text-[#0F2C30] hover:bg-[#F3FAFB]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#0F4C54] px-4 py-2 text-xs font-bold text-white hover:bg-[#093338]"
                >
                  Lưu khung giờ
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Staff Name & ID Table Modal */}
      {isIdTableModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A3F46]/45 p-4"
          onClick={() => setIsIdTableModalOpen(false)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#B8D2D6] bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="flex items-start justify-between gap-3 border-b border-[#D6E7EA] bg-[#F5FAFB] px-6 py-4">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#9ECAD0] bg-[#E3F5F7] text-[#0F4C54]">
                  <KeyRound className="h-4 w-4" />
                </span>
                <div>
                  <h3 className="text-base font-extrabold text-[#0F4C54]">
                    Bảng Tên nhân sự &amp; ID điền Form
                  </h3>
                  <p className="mt-0.5 text-xs font-medium text-[#274D54]">
                    Mỗi ID gồm 8 chữ &amp; số có dấu <code className="font-bold text-[#0F4C54]">-</code> cố định theo từng nhân sự, không thể đổi hay xóa.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsIdTableModalOpen(false)}
                className="rounded-lg p-1 text-[#274D54] hover:bg-[#E3F5F7] hover:text-[#0F2C30]"
                aria-label="Đóng"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Quick Add Name & Generate ID Bar */}
            {onQuickAddStaffWithId && (
              <form
                onSubmit={handleQuickAddStaffSubmit}
                className="border-b border-[#E4EFF2] bg-white px-6 py-3.5"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <input
                    type="text"
                    value={quickStaffName}
                    onChange={(e) => {
                      setQuickStaffName(e.target.value);
                      if (quickStaffError) setQuickStaffError(null);
                    }}
                    placeholder="Nhập họ và tên nhân sự mới để tạo ID..."
                    className="flex-1 rounded-lg border border-[#A6C9CE] bg-[#F8FCFD] px-3.5 py-2 text-xs font-semibold text-[#0F2C30] placeholder:font-normal placeholder:text-[#5B7C82] focus:border-[#0F4C54] focus:bg-white focus:outline-none"
                  />
                  <button
                    type="submit"
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-[#0F4C54] px-3.5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#093338] whitespace-nowrap"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Thêm tên &amp; tạo ID</span>
                  </button>
                </div>
                {quickStaffError && (
                  <p className="mt-1.5 text-[11px] font-semibold text-[#B4322C]">
                    {quickStaffError}
                  </p>
                )}
              </form>
            )}

            {/* Table Body */}
            <div className="flex-1 overflow-y-auto px-6 py-4">
              <div className="overflow-x-auto rounded-xl border border-[#B8D2D6]">
                <table className="w-full min-w-[500px] border-collapse text-left">
                  <thead>
                    <tr className="border-b border-[#B8D2D6] bg-[#E8F4F7]">
                      <th className="w-14 px-4 py-3 text-xs font-bold text-[#0F2C30]">STT</th>
                      <th className="px-4 py-3 text-xs font-bold text-[#0F2C30]">
                        Tên nhân sự
                      </th>
                      <th className="px-4 py-3 text-xs font-bold text-[#0F2C30]">
                        ID nhân sự (8 chữ &amp; số, có -)
                      </th>
                      <th className="px-4 py-3 text-right text-xs font-bold text-[#0F2C30]">
                        Thao tác
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#D6E7EA]">
                    {employees.length === 0 ? (
                      <tr>
                        <td
                          colSpan={4}
                          className="px-4 py-8 text-center text-xs font-medium text-[#274D54]"
                        >
                          Chưa có nhân sự nào. Nhập họ tên ở ô phía trên rồi bấm{' '}
                          <strong className="font-bold text-[#0F4C54]">
                            Thêm tên &amp; tạo ID
                          </strong>{' '}
                          để tạo nhanh danh sách.
                        </td>
                      </tr>
                    ) : (
                      employees.map((emp, idx) => (
                        <tr
                          key={`${emp.id}_modal_id`}
                          className="transition-colors hover:bg-[#F5FAFB]"
                        >
                          <td className="font-mono-tabular px-4 py-2.5 text-xs font-bold text-[#274D54]">
                            {idx + 1}
                          </td>
                          <td className="px-4 py-2.5 text-xs font-bold uppercase tracking-tight text-[#0F2C30]">
                            {emp.name}
                          </td>
                          <td className="px-4 py-2.5">
                            <span className="font-mono-tabular inline-flex items-center rounded-md border border-[#9ECAD0] bg-[#EAF6F8] px-2.5 py-1 text-xs font-extrabold tracking-wider text-[#0F4C54]">
                              {emp.staffCode}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right">
                            <button
                              type="button"
                              onClick={() => void handleCopyStaffCode(emp)}
                              className="inline-flex items-center gap-1 rounded-lg border border-[#A6C9CE] bg-white px-2.5 py-1 text-[11px] font-bold text-[#0F2C30] transition-colors hover:bg-[#E3F5F7]"
                            >
                              {copiedStaffId === emp.id ? (
                                <>
                                  <Check className="h-3 w-3 text-[#0E6A52]" />
                                  <span className="text-[#0E6A52]">Đã chép</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3 text-[#0F4C54]" />
                                  <span>Chép ID</span>
                                </>
                              )}
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Footer */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#D6E7EA] bg-[#F8FCFD] px-6 py-3.5">
              <div>
                {employees.length > 0 && (
                  <button
                    type="button"
                    onClick={() => void handleCopyAllStaffCodes()}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#A6C9CE] bg-white px-3 py-1.5 text-xs font-bold text-[#0F4C54] transition-colors hover:bg-[#E3F5F7]"
                  >
                    {copiedAllIds ? (
                      <Check className="h-3.5 w-3.5 text-[#0E6A52]" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                    <span>
                      {copiedAllIds ? 'Đã chép toàn bộ Tên + ID' : 'Sao chép tất cả (Tên + ID)'}
                    </span>
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                {onOpenWebForm && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsIdTableModalOpen(false);
                      onOpenWebForm();
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#7BBCC2] bg-[#E3F5F7] px-3.5 py-1.5 text-xs font-bold text-[#0F4C54] hover:bg-[#D0EFF3]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    <span>Mở form ngay</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setIsIdTableModalOpen(false)}
                  className="rounded-lg bg-[#0F4C54] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#093338]"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
