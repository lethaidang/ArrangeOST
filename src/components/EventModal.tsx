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
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0A3F46]/45 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="w-full max-w-md rounded-xl border border-[#B8D2D6] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#D6E7EA] pb-4">
          <div>
            <h2 className="text-base font-bold text-[#0F4C54]">
              {editingEvent ? 'Chỉnh sửa sự kiện / ca phát sinh' : 'Thêm sự kiện / ca phát sinh (+ SK)'}
            </h2>
            <p className="mt-0.5 text-xs font-medium text-[#274D54]">
              {day.dayFull} ({day.displayDate}) · Áp dụng 6 khung giờ chuẩn
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#274D54] hover:bg-[#F3FAFB] hover:text-[#0F2C30]"
            aria-label="Đóng"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#0F2C30]">
              Tên sự kiện / ca phát sinh
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: DevDay Exchange, Open Mic..."
              required
              autoFocus
              className="mt-1.5 w-full rounded-lg border border-[#8FBAC0] px-3 py-2 text-sm font-medium text-[#0F2C30] placeholder:text-[#4C6E75] focus:border-[#0F4C54] focus:outline-none"
            />
          </div>

          <div>
            <span className="block text-xs font-bold text-[#0F2C30]">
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
                    className={`font-mono-tabular flex items-center justify-between rounded-lg border px-3 py-2 text-xs font-bold transition-colors ${
                      active
                        ? 'border-[#0F4C54] bg-[#0F4C54] text-white'
                        : 'border-[#A6C9CE] bg-[#F3FAFB] text-[#0F2C30] hover:bg-[#D1F2F5]'
                    }`}
                  >
                    <span>{preset.label}</span>
                    <span
                      className={`text-[11px] font-semibold ${
                        active ? 'text-[#BCE9ED]' : 'text-[#274D54]'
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
            <label className="block text-xs font-bold text-[#0F2C30]">
              Ghi chú (tùy chọn)
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ví dụ: Cần tăng cường 2 Service, setup sân khấu trước 30 phút..."
              className="mt-1.5 w-full resize-none rounded-lg border border-[#8FBAC0] px-3 py-2 text-sm font-medium text-[#0F2C30] placeholder:text-[#4C6E75] focus:border-[#0F4C54] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-between gap-3 border-t border-[#D6E7EA] pt-4">
            {editingEvent && onDelete ? (
              <button
                type="button"
                onClick={() => onDelete(editingEvent.id)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E2B4B0] px-3 py-2 text-xs font-bold text-[#8F2420] hover:bg-[#FDF2F2]"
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
                className="rounded-lg border border-[#A6C9CE] bg-white px-4 py-2 text-xs font-bold text-[#0F2C30] hover:bg-[#F3FAFB]"
              >
                Hủy
              </button>
              <button
                type="submit"
                className="rounded-lg bg-[#0F4C54] px-4 py-2 text-xs font-bold text-white hover:bg-[#093338]"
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
