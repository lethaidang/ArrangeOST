import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  KeyRound,
  Loader2,
} from 'lucide-react';
import type { AvailabilityEntry, Employee, ShiftRole } from '../types/schedule';
import { addDays, formatFullSlashWeekRange, getWeekDays } from '../utils/dateUtils';
import {
  formatHoursComma,
  isValidStaffCode,
  normalizeStaffCode,
  timeToMinutes,
} from '../utils/shiftUtils';
import { DayRegistrationRow, getNormalizedSlots } from './DayRegistrationRow';

interface PublicScheduleFormProps {
  employees: Employee[];
  initialMonday: string;
  onSubmittedSuccess?: (employeeName: string) => void;
  onBackToApp?: () => void;
}

type RosterEmployeeOption = {
  id: string;
  name: string;
  contractType: 'FT' | 'PT';
  skills: ShiftRole[];
  targetHours: number;
  daysPerWeek?: number;
  staffCode?: string;
};

type VerificationStatus = 'idle' | 'checking' | 'valid' | 'invalid';

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'NV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  const secondLast = parts[parts.length - 2][0] ?? '';
  const last = parts[parts.length - 1][0] ?? '';
  return `${secondLast}${last}`.toUpperCase();
}

function createInitialEntries(
  mondayStr: string,
  defaultRole: ShiftRole = 'Service'
): Record<string, AvailabilityEntry> {
  const days = getWeekDays(mondayStr);
  const map: Record<string, AvailabilityEntry> = {};
  days.forEach((d, idx) => {
    if (idx === 4) {
      map[d.dateStr] = {
        available: false,
        startTime: '00:00',
        endTime: '00:00',
        note: 'Nghỉ tuần',
      };
    } else {
      map[d.dateStr] = {
        available: true,
        startTime: '06:00',
        endTime: '14:00',
        role: defaultRole,
        slots: [{ startTime: '06:00', endTime: '14:00', role: defaultRole }],
      };
    }
  });
  return map;
}

export const PublicScheduleForm: React.FC<PublicScheduleFormProps> = ({
  employees,
  initialMonday,
  onSubmittedSuccess,
  onBackToApp,
}) => {
  const defaultRoleForEmp = (emp: RosterEmployeeOption | null): ShiftRole => {
    const first = emp?.skills.find((s) => s !== 'OFF');
    return first ?? 'Service';
  };

  const [serverRoster, setServerRoster] = useState<RosterEmployeeOption[]>([]);
  const [isLoadingRoster, setIsLoadingRoster] = useState<boolean>(true);
  const [selectedMonday, setSelectedMonday] = useState<string>(initialMonday);
  const [selectedEmployeeId, setSelectedEmployeeId] = useState<string>('');
  const [staffCodeInput, setStaffCodeInput] = useState<string>('');
  const [verificationStatus, setVerificationStatus] = useState<VerificationStatus>('idle');
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [entriesByDate, setEntriesByDate] = useState<Record<string, AvailabilityEntry>>(() =>
    createInitialEntries(initialMonday, 'Service')
  );
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedBanner, setSubmittedBanner] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const loadRoster = async () => {
      try {
        const res = await fetch('/api/staff-roster');
        if (!res.ok) return;
        const data = (await res.json().catch(() => ({}))) as {
          employees?: RosterEmployeeOption[];
        };
        if (!cancelled && Array.isArray(data.employees)) {
          setServerRoster(data.employees);
        }
      } catch {
        // Fallback to employees prop
      } finally {
        if (!cancelled) setIsLoadingRoster(false);
      }
    };
    void loadRoster();
    return () => {
      cancelled = true;
    };
  }, []);

  const rosterEmployees = useMemo<RosterEmployeeOption[]>(() => {
    const byId = new Map<string, RosterEmployeeOption>();
    for (const emp of serverRoster) {
      byId.set(emp.id, emp);
    }
    for (const emp of employees) {
      byId.set(emp.id, {
        id: emp.id,
        name: emp.name,
        contractType: emp.contractType,
        skills: emp.skills,
        targetHours: emp.targetHours,
        daysPerWeek: emp.daysPerWeek,
        staffCode: emp.staffCode,
      });
    }
    return Array.from(byId.values());
  }, [employees, serverRoster]);

  const activeEmployee = useMemo(
    () => rosterEmployees.find((e) => e.id === selectedEmployeeId) ?? null,
    [rosterEmployees, selectedEmployeeId]
  );

  const normalizedCodeInput = normalizeStaffCode(staffCodeInput);
  const isCodeFormatValid = isValidStaffCode(normalizedCodeInput);

  // Verify selected employee + entered ID live
  useEffect(() => {
    if (!activeEmployee) {
      setVerificationStatus('idle');
      setVerificationError(null);
      return;
    }

    if (!normalizedCodeInput) {
      setVerificationStatus('idle');
      setVerificationError(null);
      return;
    }

    if (!isCodeFormatValid) {
      setVerificationStatus('invalid');
      setVerificationError("ID chưa đủ 8 chữ & số hoặc thiếu dấu '-' (ví dụ: A7K2-9M4P).");
      return;
    }

    // If local staffCode is available (preview mode inside manager app), check immediately
    if (activeEmployee.staffCode) {
      if (normalizeStaffCode(activeEmployee.staffCode) === normalizedCodeInput) {
        setVerificationStatus('valid');
        setVerificationError(null);
      } else {
        setVerificationStatus('invalid');
        setVerificationError('ID nhân sự không khớp với tên nhân sự đã chọn.');
      }
      return;
    }

    // Otherwise verify against backend /api/staff-roster/verify (standalone /form)
    let cancelled = false;
    setVerificationStatus('checking');
    setVerificationError(null);

    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch('/api/staff-roster/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            employeeId: activeEmployee.id,
            employeeName: activeEmployee.name,
            staffCode: normalizedCodeInput,
          }),
        });
        const payload = (await res.json().catch(() => ({}))) as {
          valid?: boolean;
          error?: string;
        };
        if (cancelled) return;
        if (res.ok && payload.valid) {
          setVerificationStatus('valid');
          setVerificationError(null);
        } else {
          setVerificationStatus('invalid');
          setVerificationError(payload.error || 'ID nhân sự không khớp với tên nhân sự đã chọn.');
        }
      } catch {
        if (!cancelled) {
          setVerificationStatus('invalid');
          setVerificationError('Không thể kiểm tra ID lúc này. Vui lòng thử lại.');
        }
      }
    }, 180);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeEmployee, normalizedCodeInput, isCodeFormatValid]);

  const days = useMemo(() => getWeekDays(selectedMonday), [selectedMonday]);
  const weekLabel = useMemo(() => formatFullSlashWeekRange(selectedMonday), [selectedMonday]);

  const stats = useMemo(() => {
    let workingDays = 0;
    let offDays = 0;
    let totalShifts = 0;
    let totalHours = 0;

    for (const day of days) {
      const entry = entriesByDate[day.dateStr];
      if (!entry || !entry.available) {
        offDays++;
      } else {
        workingDays++;
        const slots = getNormalizedSlots(entry);
        totalShifts += slots.length;
        for (const sl of slots) {
          const diff = (timeToMinutes(sl.endTime) - timeToMinutes(sl.startTime)) / 60;
          if (diff > 0) totalHours += diff;
        }
      }
    }

    return { workingDays, offDays, totalShifts, totalHours };
  }, [days, entriesByDate]);

  const handleChangeWeek = (deltaDays: number) => {
    const nextMonday = addDays(selectedMonday, deltaDays);
    setSelectedMonday(nextMonday);
    setEntriesByDate(createInitialEntries(nextMonday, defaultRoleForEmp(activeEmployee)));
    setSubmittedBanner(null);
  };

  const handleSelectEmployee = (nextId: string) => {
    setSelectedEmployeeId(nextId);
    setSubmitError(null);
    setSubmittedBanner(null);
    const matched = rosterEmployees.find((e) => e.id === nextId) ?? null;
    if (matched) {
      const nextRole = defaultRoleForEmp(matched);
      setEntriesByDate((prev) => {
        const updated: Record<string, AvailabilityEntry> = {};
        for (const [dKey, entry] of Object.entries(prev)) {
          if (!entry.available) {
            updated[dKey] = entry;
          } else {
            updated[dKey] = {
              ...entry,
              role: nextRole,
              slots: entry.slots?.map((sl) => ({ ...sl, role: nextRole })),
            };
          }
        }
        return updated;
      });
    }
  };

  const canSubmit = Boolean(activeEmployee) && verificationStatus === 'valid' && !isSubmitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEmployee) {
      setSubmitError('Vui lòng chọn họ và tên nhân sự từ danh sách.');
      return;
    }
    if (!isCodeFormatValid) {
      setSubmitError("Vui lòng nhập ID hợp lệ (8 chữ & số và có dấu '-', ví dụ: A7K2-9M4P).");
      return;
    }
    if (verificationStatus !== 'valid') {
      setSubmitError('Chỉ khi chọn đúng tên và nhập đúng ID của nhân sự mới được gửi form.');
      return;
    }

    for (const day of days) {
      const entry = entriesByDate[day.dateStr];
      if (!entry || !entry.available) continue;
      const slots = getNormalizedSlots(entry);
      const invalidSlot = slots.find(
        (sl) => timeToMinutes(sl.endTime) <= timeToMinutes(sl.startTime)
      );
      if (invalidSlot) {
        setSubmitError(
          `Khung giờ ngày ${day.dayShort} (${day.displayDate}) chưa hợp lệ: giờ ra phải sau giờ vào.`
        );
        return;
      }
    }

    setIsSubmitting(true);
    setSubmitError(null);
    setSubmittedBanner(null);

    try {
      const res = await fetch('/api/form-submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: activeEmployee.id,
          employeeName: activeEmployee.name,
          staffCode: normalizedCodeInput,
          weekMonday: selectedMonday,
          source: 'website-form',
          entriesByDate,
        }),
      });
      const payload = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(payload.error || 'Không thể gửi form đăng ký.');
      }

      setSubmittedBanner(
        `Đã gửi lịch tuần ${weekLabel} của ${activeEmployee.name} sang hệ thống Đăng ký thời gian.`
      );
      if (onSubmittedSuccess) {
        onSubmittedSuccess(activeEmployee.name);
      }
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'Lỗi kết nối khi gửi form.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F0F8FB] px-4 py-6 text-[#0F2C30] sm:py-10">
      <div className="mx-auto max-w-3xl space-y-4">
        {onBackToApp && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={onBackToApp}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#A6C9CE] bg-white px-3.5 py-1.5 text-xs font-bold text-[#0F4C54] shadow-2xs transition-colors hover:bg-[#E3F5F7]"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Quay lại bảng điều phối</span>
            </button>

            <a
              href="/form"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#0F4C54] bg-white px-3.5 py-1.5 text-xs font-bold text-[#0F4C54] transition-colors hover:bg-[#E3F5F7]"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Mở thành website riêng (/form)</span>
            </a>
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-[#B8D2D6] bg-white p-5 shadow-sm sm:p-7"
        >
          {/* Card Title + Week Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E4EFF2] pb-4">
            <h1 className="text-lg font-extrabold uppercase tracking-tight text-[#0F2C30] sm:text-xl">
              ĐĂNG KÝ LỊCH LÀM VIỆC
            </h1>

            <div className="inline-flex items-center gap-1 rounded-full border border-[#B8D2D6] bg-[#F8FCFD] px-1.5 py-1">
              <button
                type="button"
                onClick={() => handleChangeWeek(-7)}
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
                onClick={() => handleChangeWeek(7)}
                className="flex h-7 w-7 items-center justify-center rounded-full text-[#274D54] transition-colors hover:bg-[#E3F5F7] hover:text-[#0F4C54]"
                aria-label="Tuần sau"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Employee Dropdown + ID Verification */}
          <div className="mt-4 space-y-3 rounded-xl border border-[#DCEBEF] bg-[#F7FBFC] p-4">
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="public-form-employee"
                  className="block text-[11px] font-bold uppercase tracking-wide text-[#3C6269]"
                >
                  Họ và tên nhân sự (chọn từ danh sách)
                </label>
                <select
                  id="public-form-employee"
                  value={selectedEmployeeId}
                  onChange={(e) => handleSelectEmployee(e.target.value)}
                  disabled={rosterEmployees.length === 0}
                  className="mt-1.5 w-full rounded-lg border border-[#A6C9CE] bg-white px-3.5 py-2.5 text-sm font-bold text-[#0F2C30] focus:border-[#0F4C54] focus:outline-none disabled:bg-[#EFF5F7] disabled:text-[#5B7C82]"
                >
                  <option value="">
                    {isLoadingRoster && rosterEmployees.length === 0
                      ? 'Đang tải danh sách nhân sự...'
                      : rosterEmployees.length === 0
                        ? 'Chưa có nhân sự trong hệ thống'
                        : '-- Chọn họ và tên nhân sự --'}
                  </option>
                  {rosterEmployees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="public-form-staff-code"
                  className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#3C6269]"
                >
                  <KeyRound className="h-3.5 w-3.5 text-[#0F4C54]" />
                  <span>ID nhân sự (8 chữ &amp; số, có dấu -)</span>
                </label>
                <input
                  id="public-form-staff-code"
                  type="text"
                  value={staffCodeInput}
                  onChange={(e) => {
                    setStaffCodeInput(
                      e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 12)
                    );
                    setSubmitError(null);
                    setSubmittedBanner(null);
                  }}
                  disabled={!activeEmployee}
                  placeholder={
                    activeEmployee ? 'Nhập ID (ví dụ: A7K2-9M4P)' : 'Chọn tên nhân sự trước...'
                  }
                  className={`font-mono-tabular mt-1.5 w-full rounded-lg border px-3.5 py-2.5 text-sm font-bold tracking-wider text-[#0F2C30] placeholder:font-sans placeholder:text-xs placeholder:font-normal placeholder:tracking-normal placeholder:text-[#5B7C82] focus:outline-none disabled:cursor-not-allowed disabled:bg-[#EFF5F7] ${
                    verificationStatus === 'valid'
                      ? 'border-[#1E8E6E] bg-[#F2FBF8] focus:border-[#0E6A52]'
                      : verificationStatus === 'invalid'
                        ? 'border-[#C95B2B] bg-[#FDF4EF] focus:border-[#B4322C]'
                        : 'border-[#A6C9CE] bg-white focus:border-[#0F4C54]'
                  }`}
                />
              </div>
            </div>

            {rosterEmployees.length === 0 && !isLoadingRoster && (
              <div className="flex items-start gap-2 rounded-lg border border-[#E5B88B] bg-[#FEF6EE] px-3 py-2 text-xs font-semibold text-[#8B3512]">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>
                  Chưa có nhân sự nào trong danh sách. Quản lý cần thêm nhân sự (bằng nút <strong>+ Thêm người</strong> hoặc <strong>Bảng ID</strong>) trước khi gửi form.
                </span>
              </div>
            )}

            {activeEmployee && !normalizedCodeInput && (
              <p className="text-xs font-medium text-[#274D54]">
                Vui lòng nhập đúng mã ID gồm 8 chữ &amp; số có dấu <strong className="font-bold text-[#0F4C54]">-</strong> được cấp cho <strong className="font-bold text-[#0F2C30]">{activeEmployee.name}</strong> để mở khóa gửi form.
              </p>
            )}

            {verificationStatus === 'checking' && (
              <div className="flex items-center gap-1.5 text-xs font-semibold text-[#0F4C54]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Đang xác thực tên và ID nhân sự...</span>
              </div>
            )}

            {verificationStatus === 'valid' && (
              <div className="flex items-center gap-1.5 rounded-lg border border-[#7AC8B0] bg-[#E8F8F2] px-3 py-2 text-xs font-bold text-[#0E6A52]">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>Xác thực hợp lệ: Đúng tên và đúng ID của {activeEmployee?.name}. Bạn có thể gửi form.</span>
              </div>
            )}

            {verificationStatus === 'invalid' && verificationError && (
              <div className="flex items-center gap-1.5 rounded-lg border border-[#E2B4B0] bg-[#FDF2F2] px-3 py-2 text-xs font-semibold text-[#8F2420]">
                <AlertCircle className="h-4 w-4 shrink-0" />
                <span>{verificationError}</span>
              </div>
            )}
          </div>

          {/* Profile Header */}
          {activeEmployee && (
            <div className="mt-5 flex items-center gap-3.5">
              <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full border-2 border-[#A6D6DC] bg-[#E3F5F7] text-sm font-extrabold text-[#0F4C54]">
                {getInitials(activeEmployee.name)}
              </div>
              <div>
                <div className="text-base font-extrabold uppercase tracking-tight text-[#0F2C30]">
                  {activeEmployee.name}
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs font-semibold text-[#3C6269]">
                  <span>{activeEmployee.contractType}</span>
                  <span aria-hidden="true">•</span>
                  <span>
                    {activeEmployee.skills.filter((s) => s !== 'OFF').join('/') || 'Nhân sự FOH'}
                  </span>
                  <span aria-hidden="true">•</span>
                  <span className="font-mono-tabular">{stats.workingDays} ngày làm</span>
                  <span aria-hidden="true">•</span>
                  <span className="font-mono-tabular">{stats.offDays} ngày OFF</span>
                </div>
              </div>
            </div>
          )}

          {/* 7-Day Multi-Shift Rows */}
          <div className="mt-5 space-y-2.5">
            {days.map((day) => (
              <DayRegistrationRow
                key={`${selectedMonday}_${day.dateStr}`}
                day={day}
                entry={entriesByDate[day.dateStr]}
                defaultRole={defaultRoleForEmp(activeEmployee)}
                onChange={(nextEntry) => {
                  setEntriesByDate((prev) => ({ ...prev, [day.dateStr]: nextEntry }));
                  setSubmittedBanner(null);
                }}
              />
            ))}
          </div>

          {/* Weekly Working Hours Summary */}
          <div className="mt-5 rounded-xl border border-[#DCEBEF] bg-[#F5FAFB] px-4 py-2.5 text-sm font-medium text-[#274D54]">
            <p className="font-mono-tabular">
              Số giờ làm:{' '}
              <strong className="font-extrabold text-[#0F4C54]">
                {formatHoursComma(
                  stats.totalHours,
                  stats.totalHours % 1 === 0 ? 0 : 1
                )}{' '}
                giờ
              </strong>{' '}
              <span aria-hidden="true">•</span>{' '}
              <strong className="font-bold text-[#0F2C30]">
                {stats.totalShifts} ca đi làm
              </strong>{' '}
              <span aria-hidden="true">•</span>{' '}
              <strong className="font-bold text-[#0F2C30]">
                {stats.offDays} OFF
              </strong>
            </p>
          </div>

          {submitError && (
            <div className="mt-4 rounded-xl border border-[#E2B4B0] bg-[#FDF2F2] px-4 py-2.5 text-xs font-semibold text-[#8F2420]">
              {submitError}
            </div>
          )}

          {submittedBanner && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#7BBCC2] bg-[#E3F5F7] px-4 py-3 text-xs font-bold text-[#0F4C54]">
              <Check className="h-4 w-4 shrink-0" />
              <span>{submittedBanner}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={!canSubmit}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0F4C54] px-5 py-3.5 text-sm font-extrabold uppercase tracking-wide text-white shadow-xs transition-colors hover:bg-[#093338] disabled:cursor-not-allowed disabled:opacity-55"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4 stroke-[2.75]" />
            )}
            <span>
              {isSubmitting
                ? 'ĐANG GỬI FORM...'
                : !activeEmployee
                  ? 'CHỌN TÊN & NHẬP ĐÚNG ID ĐỂ GỬI FORM'
                  : verificationStatus !== 'valid'
                    ? 'NHẬP ĐÚNG ID NHÂN SỰ ĐỂ GỬI FORM'
                    : 'GỬI LỊCH ĐĂNG KÝ'}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
};
