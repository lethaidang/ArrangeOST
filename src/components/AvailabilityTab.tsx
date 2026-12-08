import React, { useState } from 'react';
import { X } from 'lucide-react';
import type {
  AvailabilityEntry,
  AvailabilityMap,
  DayColumn,
  Employee,
} from '../types/schedule';
import { AVAILABILITY_PRESETS, STANDARD_HOUR_BOUNDARIES } from '../utils/shiftUtils';

interface AvailabilityTabProps {
  employees: Employee[];
  days: DayColumn[];
  availability: AvailabilityMap;
  onUpdateAvailability: (
    employeeId: string,
    dateStr: string,
    entry: AvailabilityEntry
  ) => void;
  onFillSampleAvailability: () => void;
  onSaveAndRunSchedule: () => void;
}

export const AvailabilityTab: React.FC<AvailabilityTabProps> = ({
  employees,
  days,
  availability,
  onUpdateAvailability,
  onFillSampleAvailability,
  onSaveAndRunSchedule,
}) => {
  const [editingCell, setEditingCell] = useState<{
    employee: Employee;
    day: DayColumn;
  } | null>(null);

  const [modalAvailable, setModalAvailable] = useState<boolean>(true);
  const [modalStart, setModalStart] = useState<string>('06:00');
  const [modalEnd, setModalEnd] = useState<string>('14:00');
  const [modalNote, setModalNote] = useState<string>('');

  const openEditor = (employee: Employee, day: DayColumn) => {
    const key = `${employee.id}_${day.dateStr}`;
    const existing = availability[key];
    setEditingCell({ employee, day });
    setModalNote(existing?.note ?? '');
    if (existing && existing.available) {
      setModalAvailable(true);
      const validStart = STANDARD_HOUR_BOUNDARIES.includes(existing.startTime)
        ? existing.startTime
        : '06:00';
      const validEnd = STANDARD_HOUR_BOUNDARIES.includes(existing.endTime)
        ? existing.endTime
        : '14:00';
      setModalStart(validStart);
      setModalEnd(validEnd > validStart ? validEnd : '14:00');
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

  const handleSaveCell = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCell) return;
    onUpdateAvailability(editingCell.employee.id, editingCell.day.dateStr, {
      available: modalAvailable,
      startTime: modalAvailable ? modalStart : '00:00',
      endTime: modalAvailable ? modalEnd : '00:00',
      note: modalNote.trim() || undefined,
    });
    setEditingCell(null);
  };

  return (
    <div className="space-y-4">
      {/* Top Action Card */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#B8D2D6] bg-white p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-bold text-[#0F2C30]">
            Bảng đăng ký khung giờ rảnh của nhân sự
          </h2>
          <p className="mt-1 text-sm leading-relaxed text-[#274D54]">
            Chọn nhanh theo 6 khung giờ làm chuẩn (06–10h, 10–14h, 18–22h, 06–14h, 10–18h, 14–22h). Thuật toán{' '}
            <strong className="font-bold text-[#0F2C30]">Xếp ca</strong> sẽ tự động đối chiếu giờ rảnh và kỹ năng của từng bạn.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onFillSampleAvailability}
            className="rounded-lg border border-[#A6C9CE] bg-white px-4 py-2 text-xs font-bold text-[#0F2C30] transition-colors hover:bg-[#F3FAFB] whitespace-nowrap"
          >
            Điền rảnh mẫu cho tất cả
          </button>
          <button
            type="button"
            onClick={onSaveAndRunSchedule}
            className="rounded-lg bg-[#0F4C54] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#093338] whitespace-nowrap"
          >
            Lưu &amp; Chạy Xếp ca ngay
          </button>
        </div>
      </div>

      {/* Matrix Table */}
      <div className="overflow-x-auto rounded-xl border border-[#B8D2D6] bg-white">
        <table className="w-full min-w-[1040px] border-collapse text-left">
          <thead>
            <tr className="border-b border-[#B8D2D6] bg-[#E8F4F7]">
              <th className="w-[196px] border-r border-[#C8DFE3] px-4 py-3 text-xs font-bold text-[#0F2C30]">
                Nhân sự
              </th>
              {days.map((day) => (
                <th
                  key={day.dateStr}
                  className="font-mono-tabular min-w-[125px] border-r border-[#C8DFE3] px-3 py-3 text-left text-xs font-bold text-[#0F2C30] last:border-r-0"
                >
                  {day.dayShort} {day.displayDate}
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#D6E7EA]">
            {employees.map((emp) => {
              const skillsSummary = emp.skills.filter((s) => s !== 'OFF').join('/');
              return (
                <tr key={emp.id} className="transition-colors hover:bg-[#F5FAFB]">
                  <td className="border-r border-[#C8DFE3] px-4 py-3 align-middle">
                    <div className="text-[13px] font-bold uppercase tracking-tight text-[#0F2C30]">
                      {emp.name}
                    </div>
                    <div className="mt-0.5 text-xs font-medium text-[#274D54]">
                      {emp.contractType} · {skillsSummary || 'Chưa gắn vị trí'}
                    </div>
                  </td>

                  {days.map((day) => {
                    const entry = availability[`${emp.id}_${day.dateStr}`];
                    const isAvail = Boolean(entry?.available);

                    return (
                      <td
                        key={day.dateStr}
                        className="border-r border-[#C8DFE3] px-2.5 py-2.5 align-middle last:border-r-0"
                      >
                        <button
                          type="button"
                          onClick={() => openEditor(emp, day)}
                          title={entry?.note || undefined}
                          className={`w-full rounded-lg px-2.5 py-2 text-center text-xs transition-colors ${
                            isAvail
                              ? 'border-2 border-[#2CB1BF] bg-[#D1F2F5] font-bold text-[#0A3F46] hover:bg-[#BFEAED]'
                              : 'border border-[#B5CBD0] bg-[#E1ECEE] font-semibold text-[#274D54] hover:bg-[#D4E2E5]'
                          }`}
                        >
                          <div className={isAvail ? 'font-mono-tabular whitespace-nowrap' : 'whitespace-nowrap'}>
                            {isAvail ? `${entry.startTime}–${entry.endTime}` : 'Bận / OFF'}
                          </div>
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

      {/* Availability Edit Modal */}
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
                  Đăng ký giờ rảnh
                </h3>
                <p className="mt-0.5 text-xs font-semibold text-[#274D54]">
                  {editingCell.employee.name} · {editingCell.day.dayFull} ({editingCell.day.displayDate})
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

            <form onSubmit={handleSaveCell} className="mt-4 space-y-4">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setModalAvailable(true)}
                  className={`rounded-lg border px-3 py-2 text-xs font-bold transition-colors ${
                    modalAvailable
                      ? 'border-2 border-[#0F4C54] bg-[#D1F2F5] text-[#0A3F46]'
                      : 'border-[#A6C9CE] bg-white text-[#274D54] hover:bg-[#F3FAFB]'
                  }`}
                >
                  Có thể đi làm (Rảnh)
                </button>
                <button
                  type="button"
                  onClick={() => setModalAvailable(false)}
                  className={`rounded-lg border px-3 py-2 text-xs font-bold transition-colors ${
                    !modalAvailable
                      ? 'border-[#33464B] bg-[#4A6268] text-white'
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
                        Rảnh từ
                      </label>
                      <select
                        value={modalStart}
                        onChange={(e) => {
                          const nextStart = e.target.value;
                          setModalStart(nextStart);
                          if (modalEnd <= nextStart) {
                            const nextIdx = STANDARD_HOUR_BOUNDARIES.indexOf(nextStart) + 1;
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
                        Đến
                      </label>
                      <select
                        value={modalEnd}
                        onChange={(e) => setModalEnd(e.target.value)}
                        className="font-mono-tabular mt-1.5 w-full rounded-lg border border-[#8FBAC0] bg-white px-3 py-2 text-sm font-semibold text-[#0F2C30] focus:border-[#0F4C54] focus:outline-none"
                      >
                        {STANDARD_HOUR_BOUNDARIES.filter((t) => t > modalStart).map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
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
                  placeholder="Ví dụ: Có thể nhận thêm ca tối, bận học buổi sáng..."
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
    </div>
  );
};
