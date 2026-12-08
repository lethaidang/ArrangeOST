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
      {/* Top Action Card matching Screenshot 2 */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E7E5DE] bg-white p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-bold text-zinc-900">
            Bảng đăng ký khung giờ rảnh của nhân sự
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-zinc-500">
            Chọn nhanh theo 6 khung giờ làm chuẩn (06–10h, 10–14h, 18–22h, 06–14h, 10–18h, 14–22h). Thuật toán{' '}
            <strong className="font-semibold text-zinc-700">Xếp ca</strong> sẽ tự động đối chiếu giờ rảnh và kỹ năng của từng bạn.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={onFillSampleAvailability}
            className="rounded-lg border border-[#DEDCD4] bg-white px-4 py-2 text-xs font-semibold text-zinc-800 transition-colors hover:bg-zinc-50 whitespace-nowrap"
          >
            Điền rảnh mẫu cho tất cả
          </button>
          <button
            type="button"
            onClick={onSaveAndRunSchedule}
            className="rounded-lg bg-[#1F4B38] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#173A2B] whitespace-nowrap"
          >
            Lưu &amp; Chạy Xếp ca ngay
          </button>
        </div>
      </div>

      {/* Matrix Table matching Screenshot 2 */}
      <div className="overflow-x-auto rounded-xl border border-[#E7E5DE] bg-white">
        <table className="w-full min-w-[1040px] border-collapse text-left">
          <thead>
            <tr className="border-b border-[#E7E5DE] bg-[#FBFBF9]">
              <th className="w-[190px] border-r border-[#EEEDE8] px-4 py-3 text-xs font-semibold text-zinc-700">
                Nhân sự
              </th>
              {days.map((day) => (
                <th
                  key={day.dateStr}
                  className="font-mono-tabular min-w-[125px] border-r border-[#EEEDE8] px-3 py-3 text-left text-xs font-bold text-zinc-800 last:border-r-0"
                >
                  {day.dayShort} {day.displayDate}
                </th>
              ))}
            </tr>
          </thead>

          <tbody className="divide-y divide-[#EEEDE8]">
            {employees.map((emp) => {
              const skillsSummary = emp.skills.filter((s) => s !== 'OFF').join('/');
              return (
                <tr key={emp.id} className="transition-colors hover:bg-[#FAF9F6]">
                  <td className="border-r border-[#EEEDE8] px-4 py-3 align-middle">
                    <div className="text-xs font-bold uppercase tracking-tight text-zinc-900">
                      {emp.name}
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-500">
                      {emp.contractType} · {skillsSummary || 'Chưa gắn vị trí'}
                    </div>
                  </td>

                  {days.map((day) => {
                    const entry = availability[`${emp.id}_${day.dateStr}`];
                    const isAvail = Boolean(entry?.available);

                    return (
                      <td
                        key={day.dateStr}
                        className="border-r border-[#EEEDE8] px-2.5 py-2.5 align-middle last:border-r-0"
                      >
                        <button
                          type="button"
                          onClick={() => openEditor(emp, day)}
                          title={entry?.note || undefined}
                          className={`w-full rounded-lg border px-2.5 py-2 text-center text-xs font-semibold transition-colors ${
                            isAvail
                              ? 'border-[#B9E8D3] bg-[#F2FBF7] text-[#145339] hover:bg-[#E4F7EE]'
                              : 'border-transparent bg-[#ECECEB] text-zinc-500 hover:bg-[#E2E2E0]'
                          }`}
                        >
                          <div className={isAvail ? 'font-mono-tabular whitespace-nowrap' : 'whitespace-nowrap'}>
                            {isAvail ? `${entry.startTime}–${entry.endTime}` : 'Bận / OFF'}
                          </div>
                          {entry?.note && (
                            <div className="mt-0.5 truncate text-[10px] font-normal italic opacity-80">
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
          className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/45 p-4"
          onClick={() => setEditingCell(null)}
          role="dialog"
          aria-modal="true"
        >
          <div
            className="w-full max-w-md rounded-xl border border-[#E7E5DE] bg-white p-6 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-zinc-100 pb-4">
              <div>
                <h3 className="text-base font-bold text-zinc-900">
                  Đăng ký giờ rảnh
                </h3>
                <p className="mt-0.5 text-xs text-zinc-500">
                  {editingCell.employee.name} · {editingCell.day.dayFull} ({editingCell.day.displayDate})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingCell(null)}
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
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
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    modalAvailable
                      ? 'border-[#1F4B38] bg-[#F2FBF7] text-[#145339]'
                      : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
                  }`}
                >
                  Có thể đi làm (Rảnh)
                </button>
                <button
                  type="button"
                  onClick={() => setModalAvailable(false)}
                  className={`rounded-lg border px-3 py-2 text-xs font-semibold transition-colors ${
                    !modalAvailable
                      ? 'border-zinc-700 bg-zinc-800 text-white'
                      : 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
                  }`}
                >
                  Bận / OFF
                </button>
              </div>

              {modalAvailable && (
                <>
                  <div>
                    <span className="block text-xs font-semibold text-zinc-700">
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
                            className={`font-mono-tabular rounded-md border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                              active
                                ? 'border-zinc-900 bg-zinc-900 text-white'
                                : 'border-zinc-200 bg-zinc-50 text-zinc-700 hover:bg-zinc-100'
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
                      <label className="block text-xs font-semibold text-zinc-700">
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
                        className="font-mono-tabular mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#1F4B38] focus:outline-none"
                      >
                        {STANDARD_HOUR_BOUNDARIES.slice(0, -1).map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-zinc-700">
                        Đến
                      </label>
                      <select
                        value={modalEnd}
                        onChange={(e) => setModalEnd(e.target.value)}
                        className="font-mono-tabular mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm text-zinc-900 focus:border-[#1F4B38] focus:outline-none"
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
                <label className="block text-xs font-semibold text-zinc-700">
                  Ghi chú thời gian làm (tùy chọn)
                </label>
                <textarea
                  rows={2}
                  value={modalNote}
                  onChange={(e) => setModalNote(e.target.value)}
                  placeholder="Ví dụ: Có thể nhận thêm ca tối, bận học buổi sáng..."
                  className="mt-1.5 w-full resize-none rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#1F4B38] focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 border-t border-zinc-100 pt-4">
                <button
                  type="button"
                  onClick={() => setEditingCell(null)}
                  className="rounded-lg border border-zinc-200 bg-white px-4 py-2 text-xs font-semibold text-zinc-700 hover:bg-zinc-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#1F4B38] px-4 py-2 text-xs font-semibold text-white hover:bg-[#173A2B]"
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
