import React, { useMemo, useState } from 'react';
import { Check, Clock, Plus, X } from 'lucide-react';
import type { DayColumn, Employee, ShiftEntry, ShiftRole } from '../types/schedule';
import {
  ROLE_CONFIGS,
  STANDARD_SHIFT_SLOTS,
  createId,
  formatHoursComma,
  getShiftDurationHours,
  sortShiftsByTime,
  validateDayShifts,
} from '../utils/shiftUtils';

interface ShiftSlotDraft {
  id: string;
  startTime: string;
  endTime: string;
  role: ShiftRole;
  subLabel?: string;
  isOverBudget?: boolean;
}

interface PositionPillOption {
  id: string;
  label: string;
  role: ShiftRole;
  subLabel?: string;
}

const POSITION_PILL_OPTIONS: PositionPillOption[] = [
  { id: 'Service', label: 'Service', role: 'Service' },
  { id: 'Dọn bàn', label: 'Dọn bàn', role: 'Dọn bàn' },
  { id: 'Expeditor', label: 'Expeditor', role: 'Service', subLabel: 'Expeditor' },
  { id: 'Cashier dining', label: 'Cashier dining', role: 'Cashier', subLabel: 'Cashier dining' },
  { id: 'Cashier delivery', label: 'Cashier delivery', role: 'Cashier', subLabel: 'Cashier delivery' },
  { id: 'Host dining', label: 'Host dining', role: 'Host', subLabel: 'Host dining' },
  { id: 'Host delivery', label: 'Host delivery', role: 'Host', subLabel: 'Host delivery' },
  { id: 'BKT', label: 'BKT', role: 'Booking' },
  { id: 'BKT shipper', label: 'BKT đặt shipper', role: 'BKT shipper' },
  { id: 'Shift leader', label: 'Shift leader', role: 'Shift leader' },
  { id: 'Supervisor', label: 'Supervisor', role: 'Shift leader', subLabel: 'Supervisor' },
  { id: 'Chuyên môn', label: 'Chuyên môn', role: 'Training' },
];

// Derive allowed start times and allowed end times strictly from the 6 fixed STANDARD_SHIFT_SLOTS
const ALLOWED_START_TIMES = Array.from(
  new Set(STANDARD_SHIFT_SLOTS.map((s) => s.startTime))
);

function getAllowedEndTimes(startTime: string): string[] {
  return STANDARD_SHIFT_SLOTS.filter((s) => s.startTime === startTime).map((s) => s.endTime);
}

function formatTimeDisplay12h(time24: string): string {
  const [hStr, mStr] = time24.split(':');
  const h = Number(hStr);
  const suffix = h < 12 ? 'SA' : 'CH';
  const h12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
  return `${String(h12).padStart(2, '0')}:${mStr} ${suffix}`;
}

function normalizeToStandardSlot(
  start: string,
  end: string
): { startTime: string; endTime: string } {
  const exact = STANDARD_SHIFT_SLOTS.find(
    (s) => s.startTime === start && s.endTime === end
  );
  if (exact) return { startTime: exact.startTime, endTime: exact.endTime };
  return { startTime: '14:00', endTime: '22:00' };
}

function resolveOptionId(role: ShiftRole, subLabel?: string): string {
  if (subLabel) {
    const bySub = POSITION_PILL_OPTIONS.find(
      (opt) => opt.role === role && opt.subLabel === subLabel
    );
    if (bySub) return bySub.id;
  }
  const byRole = POSITION_PILL_OPTIONS.find((opt) => opt.role === role && !opt.subLabel);
  if (byRole) return byRole.id;
  const fallback = POSITION_PILL_OPTIONS.find((opt) => opt.role === role);
  return fallback?.id ?? 'Service';
}

interface ShiftModalProps {
  employee: Employee;
  day: DayColumn;
  weekDays: DayColumn[];
  existingShiftsInCell: ShiftEntry[];
  editingShift: ShiftEntry | null;
  onSaveDayShifts: (params: {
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
  }) => void;
  onDeleteDayShifts: (employeeId: string, dateStr: string) => void;
  onClose: () => void;
}

export const ShiftModal: React.FC<ShiftModalProps> = ({
  employee,
  day,
  weekDays,
  existingShiftsInCell,
  editingShift,
  onSaveDayShifts,
  onDeleteDayShifts,
  onClose,
}) => {
  const sortedCellShifts = useMemo(
    () => sortShiftsByTime(existingShiftsInCell),
    [existingShiftsInCell]
  );

  const defaultRole: ShiftRole =
    employee.skills.find((s) => s !== 'OFF') ?? 'Service';

  const hasOnlyOff =
    sortedCellShifts.length > 0 && sortedCellShifts.every((s) => s.role === 'OFF');

  const [isOffDay, setIsOffDay] = useState<boolean>(
    editingShift ? editingShift.role === 'OFF' : hasOnlyOff
  );

  const initialSlots: ShiftSlotDraft[] = useMemo(() => {
    const workShifts = sortedCellShifts.filter((s) => s.role !== 'OFF');
    if (workShifts.length > 0) {
      return workShifts.map((s) => {
        const slot = normalizeToStandardSlot(s.startTime, s.endTime);
        return {
          id: s.id,
          startTime: slot.startTime,
          endTime: slot.endTime,
          role: s.role,
          subLabel: s.subLabel,
          isOverBudget: s.isOverBudget,
        };
      });
    }
    return [
      {
        id: createId('slot'),
        startTime: '14:00',
        endTime: '22:00',
        role: defaultRole,
        subLabel: defaultRole === 'Cashier' ? 'Cashier dining' : undefined,
        isOverBudget: false,
      },
    ];
  }, [sortedCellShifts, defaultRole]);

  const [slots, setSlots] = useState<ShiftSlotDraft[]>(initialSlots);

  const initialNote =
    editingShift?.note ?? sortedCellShifts.find((s) => Boolean(s.note))?.note ?? '';
  const [note, setNote] = useState<string>(initialNote);

  const [selectedDates, setSelectedDates] = useState<string[]>([day.dateStr]);

  const allWeekChecked =
    weekDays.length > 0 && weekDays.every((d) => selectedDates.includes(d.dateStr));

  const totalHours = useMemo(() => {
    if (isOffDay) return 0;
    return slots.reduce(
      (sum, slot) =>
        sum +
        getShiftDurationHours({
          role: slot.role,
          startTime: slot.startTime,
          endTime: slot.endTime,
        }),
      0
    );
  }, [isOffDay, slots]);

  const validationWarnings = useMemo(() => {
    if (isOffDay) return [];
    const candidateEntries: ShiftEntry[] = slots.map((s) => ({
      id: s.id,
      employeeId: employee.id,
      date: day.dateStr,
      role: s.role,
      subLabel: s.subLabel,
      startTime: s.startTime,
      endTime: s.endTime,
      isManual: true,
      isOverBudget: s.isOverBudget,
    }));
    return validateDayShifts(candidateEntries).warnings;
  }, [isOffDay, slots, employee.id, day.dateStr]);

  const handleSlotStartChange = (slotId: string, nextStart: string) => {
    const allowedEnds = getAllowedEndTimes(nextStart);
    setSlots((prev) =>
      prev.map((slot) => {
        if (slot.id !== slotId) return slot;
        const nextEnd = allowedEnds.includes(slot.endTime)
          ? slot.endTime
          : allowedEnds[allowedEnds.length - 1] ?? '22:00';
        return { ...slot, startTime: nextStart, endTime: nextEnd };
      })
    );
  };

  const handleSlotEndChange = (slotId: string, nextEnd: string) => {
    setSlots((prev) =>
      prev.map((slot) => (slot.id === slotId ? { ...slot, endTime: nextEnd } : slot))
    );
  };

  const handleSelectPositionPill = (slotId: string, opt: PositionPillOption) => {
    setSlots((prev) =>
      prev.map((slot) =>
        slot.id === slotId
          ? { ...slot, role: opt.role, subLabel: opt.subLabel }
          : slot
      )
    );
  };

  const handleAddSlot = () => {
    const usedPair = new Set(slots.map((s) => `${s.startTime}-${s.endTime}`));
    const nextPreset =
      STANDARD_SHIFT_SLOTS.find((p) => !usedPair.has(`${p.startTime}-${p.endTime}`)) ??
      STANDARD_SHIFT_SLOTS[0];
    setSlots((prev) => [
      ...prev,
      {
        id: createId('slot'),
        startTime: nextPreset.startTime,
        endTime: nextPreset.endTime,
        role: defaultRole,
        subLabel: defaultRole === 'Cashier' ? 'Cashier dining' : undefined,
        isOverBudget: false,
      },
    ]);
  };

  const handleRemoveSlot = (slotId: string) => {
    setSlots((prev) => (prev.length > 1 ? prev.filter((s) => s.id !== slotId) : prev));
  };

  const toggleDate = (dateStr: string) => {
    setSelectedDates((prev) => {
      if (prev.includes(dateStr)) {
        if (prev.length === 1) return prev;
        return prev.filter((d) => d !== dateStr);
      }
      return [...prev, dateStr];
    });
  };

  const toggleAllWeek = () => {
    if (allWeekChecked) {
      setSelectedDates([day.dateStr]);
    } else {
      setSelectedDates(weekDays.map((d) => d.dateStr));
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const targetDates = selectedDates.length > 0 ? selectedDates : [day.dateStr];
    onSaveDayShifts({
      employeeId: employee.id,
      targetDates,
      isOff: isOffDay,
      slots: isOffDay
        ? []
        : slots.map((s) => ({
            role: s.role,
            subLabel: s.subLabel,
            startTime: s.startTime,
            endTime: s.endTime,
            isOverBudget: s.isOverBudget,
          })),
      note: note.trim() || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A3F46]/45 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="max-h-[92vh] w-full max-w-[560px] overflow-y-auto rounded-2xl border border-[#B8D2D6] bg-white p-6 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="font-mono-tabular text-lg font-bold text-[#0F4C54]">
              {day.dayShort} {day.displayDate}
            </h2>
            <p className="mt-0.5 text-sm font-bold uppercase tracking-wide text-[#1E434A]">
              {employee.name}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-[#274D54] transition-colors hover:bg-[#F3FAFB] hover:text-[#0F2C30]"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* OFF cả ngày checkbox */}
          <label className="inline-flex cursor-pointer items-center gap-2.5 select-none">
            <input
              type="checkbox"
              checked={isOffDay}
              onChange={(e) => setIsOffDay(e.target.checked)}
              className="h-4 w-4 rounded border-[#7EAAB1] text-[#0F4C54] focus:ring-[#2B7A84]"
            />
            <span className="text-sm font-bold text-[#0F2C30]">OFF cả ngày</span>
          </label>

          {/* Shift slots */}
          {!isOffDay && (
            <div className="space-y-3">
              {slots.map((slot, idx) => {
                const allowedEndTimes = getAllowedEndTimes(slot.startTime);
                const selectedOptId = resolveOptionId(slot.role, slot.subLabel);

                return (
                  <div
                    key={slot.id}
                    className="relative rounded-xl border border-[#B8D2D6] bg-[#EFF7F9] p-4"
                  >
                    {slots.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveSlot(slot.id)}
                        title="Xóa khung giờ này"
                        className="absolute top-3 right-3 rounded-md p-1 text-[#274D54] transition-colors hover:bg-[#D6E7EA] hover:text-[#0F2C30]"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}

                    {/* GIỜ VÀO / GIỜ RA (strictly limited to 6 standard fixed shift slots) */}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wide text-[#0F2C30]">
                          GIỜ VÀO{slots.length > 1 ? ` · CA ${idx + 1}` : ''}
                        </label>
                        <div className="relative mt-1.5">
                          <select
                            value={slot.startTime}
                            onChange={(e) => handleSlotStartChange(slot.id, e.target.value)}
                            className="font-mono-tabular w-full appearance-none rounded-lg border border-[#8FBAC0] bg-white py-2.5 pr-9 pl-3 text-sm font-semibold text-[#0F2C30] focus:border-[#0F4C54] focus:outline-none"
                          >
                            {ALLOWED_START_TIMES.map((t) => (
                              <option key={t} value={t}>
                                {formatTimeDisplay12h(t)} ({t})
                              </option>
                            ))}
                          </select>
                          <Clock className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#274D54]" />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold uppercase tracking-wide text-[#0F2C30]">
                          GIỜ RA
                        </label>
                        <div className="relative mt-1.5">
                          <select
                            value={slot.endTime}
                            onChange={(e) => handleSlotEndChange(slot.id, e.target.value)}
                            className="font-mono-tabular w-full appearance-none rounded-lg border border-[#8FBAC0] bg-white py-2.5 pr-9 pl-3 text-sm font-semibold text-[#0F2C30] focus:border-[#0F4C54] focus:outline-none"
                          >
                            {allowedEndTimes.map((t) => (
                              <option key={t} value={t}>
                                {formatTimeDisplay12h(t)} ({t})
                              </option>
                            ))}
                          </select>
                          <Clock className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-[#274D54]" />
                        </div>
                      </div>
                    </div>

                    {/* VỊ TRÍ Pills */}
                    <div className="mt-3.5">
                      <span className="block text-xs font-bold uppercase tracking-wide text-[#0F2C30]">
                        VỊ TRÍ
                      </span>
                      <div className="mt-2 flex flex-wrap gap-2">
                        {POSITION_PILL_OPTIONS.map((opt) => {
                          const cfg = ROLE_CONFIGS[opt.role];
                          const isSelected = selectedOptId === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => handleSelectPositionPill(slot.id, opt)}
                              className={`rounded-full border px-3 py-1 text-xs font-bold transition-all ${cfg.bgClass} ${cfg.textClass} ${
                                isSelected
                                  ? 'border-[#0F4C54] ring-2 ring-[#0F4C54] ring-offset-1 shadow-xs'
                                  : `${cfg.borderClass} hover:brightness-95`
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* + Thêm khung giờ & Tổng giờ */}
              <div className="flex items-center justify-between gap-3 px-1">
                <button
                  type="button"
                  onClick={handleAddSlot}
                  className="inline-flex items-center gap-1.5 text-sm font-bold text-[#0F4C54] transition-colors hover:text-[#093338]"
                >
                  <Plus className="h-4 w-4" />
                  <span>Thêm khung giờ</span>
                </button>
                <span className="font-mono-tabular text-sm font-medium text-[#274D54]">
                  Tổng: <strong className="font-bold text-[#0F2C30]">{formatHoursComma(totalHours, 2)} h</strong>
                </span>
              </div>
            </div>
          )}

          {validationWarnings.length > 0 && (
            <div className="rounded-lg border border-[#E2B4B0] bg-[#FDF2F2] px-3 py-2 text-xs font-bold text-[#8F2420]">
              {validationWarnings.join(' · ')}
            </div>
          )}

          {/* Ghi chú / Lý do thay đổi */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wide text-[#0F2C30]">
              LÝ DO THAY ĐỔI / GHI CHÚ
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Thư quen cashier tối; không xếp Minh Anh sau 20:00; ngày chay cần 2 BKT từ 10:00..."
              className="mt-1.5 w-full resize-y rounded-xl border border-[#8FBAC0] bg-white px-3.5 py-2.5 text-sm font-medium text-[#0F2C30] placeholder:text-[#4C6E75] focus:border-[#0F4C54] focus:outline-none"
            />
          </div>

          {/* ÁP DỤNG CHO CÁC NGÀY */}
          <div>
            <span className="block text-xs font-bold uppercase tracking-wide text-[#0F2C30]">
              ÁP DỤNG CHO CÁC NGÀY
            </span>
            <div className="mt-2 flex flex-wrap gap-2">
              {weekDays.map((wd) => {
                const checked = selectedDates.includes(wd.dateStr);
                return (
                  <button
                    key={wd.dateStr}
                    type="button"
                    onClick={() => toggleDate(wd.dateStr)}
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs transition-colors ${
                      checked
                        ? 'border-2 border-[#0F4C54] bg-[#D0EFF3] font-bold text-[#0D434A]'
                        : 'border border-[#A6C9CE] bg-white font-semibold text-[#0F2C30] hover:bg-[#F3FAFB]'
                    }`}
                  >
                    <span
                      className={`flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border ${
                        checked
                          ? 'border-[#0F4C54] bg-[#0F4C54] text-white'
                          : 'border-[#7EAAB1] bg-white'
                      }`}
                    >
                      {checked && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                    </span>
                    <span className="font-mono-tabular">
                      {wd.dayShort} {wd.displayDate}
                    </span>
                  </button>
                );
              })}

              <button
                type="button"
                onClick={toggleAllWeek}
                className={`inline-flex items-center gap-1.5 rounded-full border-dashed px-3 py-1 text-xs transition-colors ${
                  allWeekChecked
                    ? 'border-2 border-[#0F4C54] bg-[#D0EFF3] font-bold text-[#0D434A]'
                    : 'border border-[#7EAAB1] bg-white font-semibold text-[#0F2C30] hover:bg-[#F3FAFB]'
                }`}
              >
                <span
                  className={`flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border ${
                    allWeekChecked
                      ? 'border-[#0F4C54] bg-[#0F4C54] text-white'
                      : 'border-[#7EAAB1] bg-white'
                  }`}
                >
                  {allWeekChecked && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                </span>
                <span>CẢ TUẦN</span>
              </button>
            </div>
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => onDeleteDayShifts(employee.id, day.dateStr)}
              className="px-1 py-2 text-sm font-bold text-[#274D54] transition-colors hover:text-[#8F2420]"
            >
              Xoá ngày này
            </button>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl border border-[#A6C9CE] bg-white px-5 py-2 text-sm font-bold text-[#0F2C30] transition-colors hover:bg-[#F3FAFB]"
              >
                Huỷ
              </button>
              <button
                type="submit"
                className="rounded-xl bg-[#0F4C54] px-5 py-2 text-sm font-bold text-white transition-colors hover:bg-[#093338]"
              >
                Lưu
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
