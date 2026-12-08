import React, { useState, useMemo } from 'react';
import { X, Trash2, AlertTriangle, Plus } from 'lucide-react';
import type { DayColumn, Employee, ShiftEntry, ShiftRole } from '../types/schedule';
import {
  ROLE_CONFIGS,
  ROLE_ORDER,
  SHIFT_PRESETS,
  formatHoursComma,
  getShiftDurationHours,
  sortShiftsByTime,
  validateDayShifts,
} from '../utils/shiftUtils';

interface ShiftModalProps {
  employee: Employee;
  day: DayColumn;
  existingShiftsInCell: ShiftEntry[];
  editingShift: ShiftEntry | null;
  onSave: (
    data: {
      role: ShiftRole;
      subLabel?: string;
      startTime: string;
      endTime: string;
      isManual: boolean;
      isOverBudget?: boolean;
      note?: string;
    },
    targetShiftId: string | null
  ) => void;
  onDelete: (shiftId: string) => void;
  onClose: () => void;
}

function normalizeToStandardSlot(start: string, end: string): { startTime: string; endTime: string } {
  const exact = SHIFT_PRESETS.find((p) => p.startTime === start && p.endTime === end);
  if (exact) return { startTime: exact.startTime, endTime: exact.endTime };
  return { startTime: '06:00', endTime: '14:00' };
}

export const ShiftModal: React.FC<ShiftModalProps> = ({
  employee,
  day,
  existingShiftsInCell,
  editingShift,
  onSave,
  onDelete,
  onClose,
}) => {
  const sortedCellShifts = useMemo(
    () => sortShiftsByTime(existingShiftsInCell),
    [existingShiftsInCell]
  );

  const initialSlot =
    editingShift && editingShift.role !== 'OFF'
      ? normalizeToStandardSlot(editingShift.startTime, editingShift.endTime)
      : { startTime: '06:00', endTime: '14:00' };

  const [selectedShiftId, setSelectedShiftId] = useState<string | null>(
    editingShift?.id ?? null
  );
  const [role, setRole] = useState<ShiftRole>(
    editingShift?.role ?? employee.skills[0] ?? 'Host'
  );
  const [subLabel, setSubLabel] = useState<string>(editingShift?.subLabel ?? '');
  const [startTime, setStartTime] = useState<string>(initialSlot.startTime);
  const [endTime, setEndTime] = useState<string>(initialSlot.endTime);
  const [isManual, setIsManual] = useState<boolean>(
    editingShift ? editingShift.isManual : true
  );
  const [isOverBudget, setIsOverBudget] = useState<boolean>(
    Boolean(editingShift?.isOverBudget)
  );
  const [note, setNote] = useState<string>(editingShift?.note ?? '');

  const selectExistingShift = (shift: ShiftEntry) => {
    setSelectedShiftId(shift.id);
    setRole(shift.role);
    setSubLabel(shift.subLabel ?? '');
    if (shift.role === 'OFF') {
      setStartTime('06:00');
      setEndTime('14:00');
    } else {
      const normalized = normalizeToStandardSlot(shift.startTime, shift.endTime);
      setStartTime(normalized.startTime);
      setEndTime(normalized.endTime);
    }
    setIsManual(shift.isManual);
    setIsOverBudget(Boolean(shift.isOverBudget));
    setNote(shift.note ?? '');
  };

  const switchToNewShift = () => {
    setSelectedShiftId(null);
    setRole(employee.skills[0] ?? 'Host');
    setSubLabel('');
    setStartTime('14:00');
    setEndTime('22:00');
    setIsManual(true);
    setIsOverBudget(false);
    setNote('');
  };

  const previewDuration = useMemo(
    () => getShiftDurationHours({ role, startTime, endTime }),
    [role, startTime, endTime]
  );

  const previewValidation = useMemo(() => {
    const candidate: ShiftEntry = {
      id: selectedShiftId ?? 'preview',
      employeeId: employee.id,
      date: day.dateStr,
      role,
      startTime: role === 'OFF' ? '00:00' : startTime,
      endTime: role === 'OFF' ? '00:00' : endTime,
      isManual,
    };
    const otherShifts = existingShiftsInCell.filter((s) => s.id !== selectedShiftId);
    return validateDayShifts([...otherShifts, candidate]);
  }, [
    selectedShiftId,
    employee.id,
    day.dateStr,
    role,
    startTime,
    endTime,
    isManual,
    existingShiftsInCell,
  ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(
      {
        role,
        subLabel: role === 'OFF' ? undefined : subLabel.trim() || undefined,
        startTime: role === 'OFF' ? '00:00' : startTime,
        endTime: role === 'OFF' ? '00:00' : endTime,
        isManual,
        isOverBudget: role === 'OFF' ? false : isOverBudget,
        note: note.trim() || undefined,
      },
      selectedShiftId
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/45 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-[#E7E5DE] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 border-b border-zinc-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-zinc-900">
              {selectedShiftId ? 'Chỉnh tay ca làm' : 'Thêm ca làm mới'}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              {employee.name} · {day.dayFull} ({day.displayDate})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {sortedCellShifts.length > 0 && (
          <div className="mt-4 rounded-lg border border-[#E7E5DE] bg-[#FAF9F6] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-700">
                Ca hiện có trong ngày ({sortedCellShifts.length})
              </span>
              <button
                type="button"
                onClick={switchToNewShift}
                className="inline-flex items-center gap-1 rounded-md border border-[#DEDCD4] bg-white px-2.5 py-1 text-xs font-semibold text-[#1F4B38] hover:bg-zinc-50"
              >
                <Plus className="h-3.5 w-3.5" />
                Thêm ca khác
              </button>
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {sortedCellShifts.map((s) => {
                const cfg = ROLE_CONFIGS[s.role];
                const active = selectedShiftId === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => selectExistingShift(s)}
                    className={`rounded-md border px-2.5 py-1 text-xs font-medium ${cfg.bgClass} ${cfg.textClass} ${cfg.borderClass} ${
                      active ? 'ring-2 ring-[#1F4B38]' : ''
                    }`}
                  >
                    {s.role === 'OFF' ? 'OFF' : `${s.startTime}–${s.endTime} ${s.subLabel || s.role}`}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-800">Vị trí đảm nhận</label>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
              {ROLE_ORDER.map((roleKey) => {
                const cfg = ROLE_CONFIGS[roleKey];
                const isSelected = role === roleKey;
                return (
                  <button
                    key={roleKey}
                    type="button"
                    onClick={() => {
                      setRole(roleKey);
                      if (roleKey === 'Cashier' && !subLabel) setSubLabel('Cashier dining');
                      else if (roleKey !== 'Cashier' && subLabel === 'Cashier dining') setSubLabel('');
                    }}
                    className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 text-left text-xs font-semibold transition-all ${
                      isSelected
                        ? 'border-[#1F4B38] bg-[#F2FBF7] text-[#145339] ring-2 ring-[#1F4B38]/15'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                    }`}
                  >
                    <span
                      className="h-3 w-3 shrink-0 rounded-sm border border-zinc-300"
                      style={{ backgroundColor: cfg.swatchColor }}
                    />
                    <span className="truncate">{cfg.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {role !== 'OFF' && (
            <>
              <div>
                <span className="block text-xs font-semibold text-zinc-800">
                  Khung giờ làm việc cố định
                </span>
                <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {SHIFT_PRESETS.map((preset) => {
                    const active =
                      startTime === preset.startTime && endTime === preset.endTime;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setStartTime(preset.startTime);
                          setEndTime(preset.endTime);
                        }}
                        className={`font-mono-tabular flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                          active
                            ? 'border-[#1F4B38] bg-[#1F4B38] text-white'
                            : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100'
                        }`}
                      >
                        <span>{preset.label}</span>
                        <span
                          className={`text-[10px] ${
                            active ? 'text-emerald-100' : 'text-zinc-400'
                          }`}
                        >
                          {preset.hours}h
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700">
                  Nhãn hiển thị phụ (tùy chọn, vd: Cashier dining)
                </label>
                <input
                  type="text"
                  value={subLabel}
                  onChange={(e) => setSubLabel(e.target.value)}
                  placeholder={role}
                  className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#1F4B38] focus:outline-none"
                />
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-semibold text-zinc-700">
              Ghi chú (tùy chọn)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ví dụ: Hỗ trợ bàn VIP, xin về sớm 15 phút, nghỉ có phép..."
              className="mt-1.5 w-full resize-none rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#1F4B38] focus:outline-none"
            />
          </div>

          <div className="space-y-2 rounded-lg bg-[#FAF9F6] px-3.5 py-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <label className="flex cursor-pointer items-center gap-2 font-medium text-zinc-800">
                <input
                  type="checkbox"
                  checked={isManual}
                  onChange={(e) => setIsManual(e.target.checked)}
                  className="h-4 w-4 rounded border-zinc-300 text-[#1F4B38] focus:ring-[#1F4B38]"
                />
                <span>Giữ (khóa khi bấm Xếp ca tự động)</span>
              </label>
              {role !== 'OFF' && (
                <span className="font-mono-tabular font-semibold text-zinc-900">
                  {formatHoursComma(previewDuration, 1)} h
                </span>
              )}
            </div>

            {role !== 'OFF' && (
              <label className="flex cursor-pointer items-center gap-2 font-medium text-amber-800">
                <input
                  type="checkbox"
                  checked={isOverBudget}
                  onChange={(e) => setIsOverBudget(e.target.checked)}
                  className="h-4 w-4 rounded border-amber-400 text-amber-700 focus:ring-amber-700"
                />
                <span>Dư định biên (máy xếp để đủ ngày công)</span>
              </label>
            )}
          </div>

          {previewValidation.warnings.length > 0 && (
            <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <span>{previewValidation.warnings.join(' · ')}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-t border-zinc-100 pt-4">
            {selectedShiftId ? (
              <button
                type="button"
                onClick={() => onDelete(selectedShiftId)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa ca
              </button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#1F4B38] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173A2B]"
              >
                {selectedShiftId ? 'Cập nhật ca' : 'Lưu ca'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
