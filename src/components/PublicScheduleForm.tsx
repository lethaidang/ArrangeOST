import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Loader2,
} from 'lucide-react';
import type { AvailabilityEntry, Employee, ShiftRole } from '../types/schedule';
import { addDays, formatFullSlashWeekRange, getWeekDays } from '../utils/dateUtils';
import {
  formatHoursComma,
  normalizeVietnameseKey,
  timeToMinutes,
} from '../utils/shiftUtils';
import { DayRegistrationRow, getNormalizedSlots } from './DayRegistrationRow';

interface PublicScheduleFormProps {
  employees: Employee[];
  initialMonday: string;
  onSubmittedSuccess?: (employeeName: string) => void;
  onBackToApp?: () => void;
}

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
  defaultRole: ShiftRole = 'Server'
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
  const defaultRoleForEmp = (emp: Employee | null): ShiftRole => {
    const first = emp?.skills.find((s) => s !== 'OFF');
    return first ?? 'Server';
  };

  const [selectedMonday, setSelectedMonday] = useState<string>(initialMonday);
  const [fullName, setFullName] = useState<string>('');
  const [entriesByDate, setEntriesByDate] = useState<Record<string, AvailabilityEntry>>(() =>
    createInitialEntries(initialMonday, 'Server')
  );
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedBanner, setSubmittedBanner] = useState<string | null>(null);

  const days = useMemo(() => getWeekDays(selectedMonday), [selectedMonday]);
  const weekLabel = useMemo(() => formatFullSlashWeekRange(selectedMonday), [selectedMonday]);

  const activeEmployee = useMemo(() => {
    const trimmed = fullName.trim();
    if (!trimmed) return null;
    const norm = normalizeVietnameseKey(trimmed);
    const matched = employees.find((e) => normalizeVietnameseKey(e.name) === norm);
    if (matched) return matched;
    return {
      id: '',
      name: trimmed.toUpperCase(),
      contractType: 'PT' as const,
      skills: [],
      targetHours: 24,
    };
  }, [fullName, employees]);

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeEmployee || !activeEmployee.name.trim()) {
      setSubmitError('Vui lòng nhập họ tên của bạn.');
      return;
    }

    setIsSubmitting(true);
    setSubmitError(null);
    setSubmittedBanner(null);

    try {
      const res = await fetch('/api/form-submissions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId: activeEmployee.id || undefined,
          employeeName: activeEmployee.name,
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
    <div className="min-h-screen bg-[#EEF6F8] px-4 py-6 text-[#0F2C30] sm:py-10">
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
              className="inline-flex items-center gap-1.5 rounded-full border border-[#0D9488] bg-white px-3.5 py-1.5 text-xs font-bold text-[#0F766E] transition-colors hover:bg-[#E3F5F7]"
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

          {/* Single Name Input */}
          <div className="mt-4 rounded-xl border border-[#DCEBEF] bg-[#F7FBFC] p-3.5">
            <label
              htmlFor="public-form-fullname"
              className="block text-[11px] font-bold uppercase tracking-wide text-[#3C6269]"
            >
              Họ và tên nhân sự
            </label>
            <input
              id="public-form-fullname"
              type="text"
              value={fullName}
              onChange={(e) => {
                setFullName(e.target.value);
                setSubmitError(null);
                setSubmittedBanner(null);
              }}
              placeholder="Nhập họ và tên của bạn..."
              className="mt-1.5 w-full rounded-lg border border-[#A6C9CE] bg-white px-3.5 py-2.5 text-sm font-semibold text-[#0F2C30] placeholder:font-normal placeholder:text-[#4C6E75] focus:border-[#0D9488] focus:outline-none"
            />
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

          {/* 7-Day Multi-Shift Rows (Matching Reference Screenshot) */}
          <div className="mt-5 space-y-2.5">
            {days.map((day) => (
              <DayRegistrationRow
                key={day.dateStr}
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
              <strong className="font-extrabold text-[#0D9488]">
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
            <div className="mt-4 rounded-xl border border-[#E0A899] bg-[#FBECE8] px-4 py-2.5 text-xs font-semibold text-[#9B1C1C]">
              {submitError}
            </div>
          )}

          {submittedBanner && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-[#72B6BE] bg-[#E3F5F7] px-4 py-3 text-xs font-bold text-[#0F4C54]">
              <Check className="h-4 w-4 shrink-0" />
              <span>{submittedBanner}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={isSubmitting}
            className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-[#0D9488] px-5 py-3.5 text-sm font-extrabold uppercase tracking-wide text-white shadow-xs transition-colors hover:bg-[#0F766E] disabled:opacity-70"
          >
            {isSubmitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Check className="h-4 w-4 stroke-[2.75]" />
            )}
            <span>{isSubmitting ? 'ĐANG GỬI FORM...' : 'GỬI LỊCH ĐĂNG KÝ'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
