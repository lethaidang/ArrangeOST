import React, { useState } from 'react';
import { X, Trash2 } from 'lucide-react';
import type { DayColumn, DayEvent } from '../types/schedule';
import { SHIFT_PRESETS } from '../utils/shiftUtils';

interface EventModalProps {
  day: DayColumn;
  editingEvent: DayEvent | null;
  onSave: (data: { title: string; startTime: string; endTime: string; note?: string }) => void;
  onDelete?: (eventId: string) => void;
  onClose: () => void;
}

function normalizeEventSlot(start?: string, end?: string): { startTime: string; endTime: string } {
  const exact = SHIFT_PRESETS.find((p) => p.startTime === start && p.endTime === end);
  if (exact) return { startTime: exact.startTime, endTime: exact.endTime };
  return { startTime: '14:00', endTime: '22:00' };
}

export const EventModal: React.FC<EventModalProps> = ({
  day,
  editingEvent,
  onSave,
  onDelete,
  onClose,
}) => {
  const initialSlot = normalizeEventSlot(editingEvent?.startTime, editingEvent?.endTime);
  const [title, setTitle] = useState(editingEvent?.title ?? '');
  const [startTime, setStartTime] = useState(initialSlot.startTime);
  const [endTime, setEndTime] = useState(initialSlot.endTime);
  const [note, setNote] = useState(editingEvent?.note ?? '');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    onSave({
      title: title.trim(),
      startTime,
      endTime,
      note: note.trim() || undefined,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-zinc-900/45 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md rounded-xl border border-[#E7E5DE] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-zinc-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-zinc-900">
              {editingEvent ? 'Chỉnh sửa sự kiện / ca phát sinh' : 'Thêm sự kiện / ca phát sinh (+ SK)'}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              {day.dayFull} ({day.displayDate}) · Áp dụng 6 khung giờ chuẩn
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-700">
              Tên sự kiện / ca phát sinh
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: DevDay Exchange, Open Mic..."
              required
              autoFocus
              className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-[#1F4B38] focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-xs font-semibold text-zinc-700">
              Khung giờ áp dụng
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
              Ghi chú (tùy chọn)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ví dụ: Cần tăng cường 2 Server, setup sân khấu trước 30 phút..."
              className="mt-1.5 w-full resize-none rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 placeholder:text-zinc-400 focus:border-[#1F4B38] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-zinc-100 pt-4">
            {editingEvent && onDelete ? (
              <button
                type="button"
                onClick={() => onDelete(editingEvent.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Xóa sự kiện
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
                {editingEvent ? 'Cập nhật' : 'Lưu sự kiện'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
