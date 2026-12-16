import React, { useState } from 'react';
import { Plus, X } from 'lucide-react';
import type {
  AvailabilityEntry,
  AvailabilitySlot,
  DayColumn,
  ShiftRole,
} from '../types/schedule';
import { getVietnamDateISO } from '../utils/dateUtils';
import { ROLE_CONFIGS, WORK_ROLES } from '../utils/shiftUtils';

export const FORM_TIME_PRESETS: Array<{
  value: string;
  label: string;
  startTime: string;
  endTime: string;
}> = [
  { value: '06:00-14:00', label: '06:00 - 14:00', startTime: '06:00', endTime: '14:00' },
  { value: '10:00-18:00', label: '10:00 - 18:00', startTime: '10:00', endTime: '18:00' },
  { value: '14:00-22:00', label: '14:00 - 22:00', startTime: '14:00', endTime: '22:00' },
  { value: '06:00-10:00', label: '06:00 - 10:00', startTime: '06:00', endTime: '10:00' },
  { value: '10:00-14:00', label: '10:00 - 14:00', startTime: '10:00', endTime: '14:00' },
  { value: '18:00-22:00', label: '18:00 - 22:00', startTime: '18:00', endTime: '22:00' },
  { value: '09:30-19:00', label: '09:30 - 19:00', startTime: '09:30', endTime: '19:00' },
  { value: '13:00-22:30', label: '13:00 - 22:30', startTime: '13:00', endTime: '22:30' },
  { value: '14:00-22:30', label: '14:00 - 22:30', startTime: '14:00', endTime: '22:30' },
  { value: '06:00-15:00', label: '06:00 - 15:00', startTime: '06:00', endTime: '15:00' },
];

export function getNormalizedSlots(entry: AvailabilityEntry): AvailabilitySlot[] {
  if (!entry.available) return [];
  if (Array.isArray(entry.slots) && entry.slots.length > 0) {
    return entry.slots;
  }
  return [
    {
      startTime: entry.startTime || '06:00',
      endTime: entry.endTime || '14:00',
      role: entry.role ?? 'Service',
    },
  ];
}

function findMatchingPreset(startTime: string, endTime: string): string | null {
  const key = `${startTime}-${endTime}`;
  const found = FORM_TIME_PRESETS.find((p) => p.value === key);
  return found ? found.value : null;
}

interface DayRegistrationRowProps {
  day: DayColumn;
  entry: AvailabilityEntry | undefined;
  defaultRole?: ShiftRole;
  todayDateStr?: string;
  onChange: (nextEntry: AvailabilityEntry) => void;
}

export const DayRegistrationRow: React.FC<DayRegistrationRowProps> = ({
  day,
  entry,
  defaultRole = 'Service',
  todayDateStr,
  onChange,
}) => {
  const [customSlotIndices, setCustomSlotIndices] = useState<Record<number, boolean>>({});
  const activeTodayStr = todayDateStr ?? getVietnamDateISO();
  const isToday = day.dateStr === activeTodayStr;

  const commitSlots = (nextSlots: AvailabilitySlot[], note?: string) => {
    const first = nextSlots[0];
    onChange({
      available: true,
      startTime: first?.startTime ?? '06:00',
      endTime: first?.endTime ?? '14:00',
      role: first?.role ?? defaultRole,
      slots: nextSlots,
      note,
    });
  };

  // Unsubmitted state ("Chưa gửi form")
  if (!entry) {
    return (
      <div
        className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-dashed px-4 py-3 transition-colors ${
          isToday ? 'border-[#148A95] bg-[#F2FAFC]' : 'border-[#B8D2D6] bg-white'
        }`}
      >
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <span
              className={`w-7 text-sm font-extrabold ${
                isToday ? 'text-[#0F4C54]' : 'text-[#0F2C30]'
              }`}
            >
              {day.dayShort}
            </span>
            <span
              className={`font-mono-tabular w-12 text-xs font-semibold ${
                isToday ? 'text-[#0F4C54]' : 'text-[#4C6E75]'
              }`}
            >
              {day.displayDate}
            </span>
            {isToday && (
              <span className="rounded bg-[#0F4C54] px-1.5 py-0.5 text-[10px] font-bold text-white whitespace-nowrap">
                Hôm nay
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() =>
              commitSlots([
                { startTime: '06:00', endTime: '14:00', role: defaultRole },
              ])
            }
            className="rounded-lg border border-dashed border-[#A6C9CE] bg-[#F5FAFB] px-3 py-1.5 text-xs font-bold text-[#274D54] transition-colors hover:border-[#0F4C54] hover:bg-[#E3F5F7] hover:text-[#0F4C54]"
          >
            Chưa gửi form
          </button>
        </div>

        <span className="text-xs font-semibold text-[#4C6E75]">Chưa gửi form</span>
      </div>
    );
  }

  // OFF / Busy state
  if (!entry.available) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#C3D5D9] bg-[#EEF4F6] px-4 py-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <span className="w-7 text-sm font-extrabold text-[#0F2C30]">
              {day.dayShort}
            </span>
            <span className="font-mono-tabular w-12 text-xs font-semibold text-[#3C6269]">
              {day.displayDate}
            </span>
            {isToday && (
              <span className="rounded bg-[#0F4C54] px-1.5 py-0.5 text-[10px] font-bold text-white whitespace-nowrap">
                Hôm nay
              </span>
            )}
          </div>

          <span className="inline-flex items-center gap-1.5 rounded-lg border border-[#35494E] bg-[#4A6268] px-3 py-1 text-xs font-extrabold text-white">
            <span>BẬN / OFF</span>
          </span>

          <input
            type="text"
            value={entry.note ?? ''}
            onChange={(e) =>
              onChange({
                available: false,
                startTime: '00:00',
                endTime: '00:00',
                note: e.target.value || undefined,
              })
            }
            placeholder="Nghỉ tuần"
            className="w-40 bg-transparent text-xs font-semibold text-[#274D54] placeholder:text-[#5B7C82] focus:border-b focus:border-[#4A6268] focus:outline-none sm:w-52"
          />
        </div>

        <button
          type="button"
          onClick={() =>
            commitSlots([{ startTime: '06:00', endTime: '14:00', role: defaultRole }])
          }
          className="inline-flex items-center gap-1 rounded-lg border border-[#A6C9CE] bg-white px-3 py-1.5 text-xs font-bold text-[#0F4C54] transition-colors hover:bg-[#E3F5F7] whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Đi làm</span>
        </button>
      </div>
    );
  }

  // Working day with Ca 1 (+ optional Ca 2...)
  const slots = getNormalizedSlots(entry);

  return (
    <div
      className={`rounded-xl border px-3.5 py-3 transition-colors sm:px-4 ${
        isToday
          ? 'border-[#0F4C54] bg-white shadow-2xs'
          : 'border-[#C8DFE3] bg-[#F7FBFC]'
      }`}
    >
      {slots.map((slot, slotIdx) => {
        const matchedPreset = findMatchingPreset(slot.startTime, slot.endTime);
        const isCustomMode =
          Boolean(customSlotIndices[slotIdx]) || matchedPreset === null;
        const roleKey: ShiftRole =
          slot.role && ROLE_CONFIGS[slot.role] ? slot.role : defaultRole;
        const roleCfg = ROLE_CONFIGS[roleKey] ?? ROLE_CONFIGS.Service;

        const handleUpdateSlot = (patch: Partial<AvailabilitySlot>) => {
          const next = slots.map((s, i) => (i === slotIdx ? { ...s, ...patch } : s));
          commitSlots(next, entry.note);
        };

        const handleAddCa2 = () => {
          const nextSlot: AvailabilitySlot =
            slot.endTime <= '14:00'
              ? { startTime: '18:00', endTime: '22:00', role: defaultRole }
              : { startTime: '06:00', endTime: '10:00', role: defaultRole };
          commitSlots([...slots, nextSlot], entry.note);
        };

        const handleRemoveSlot = () => {
          const next = slots.filter((_, i) => i !== slotIdx);
          if (next.length === 0) {
            onChange({
              available: false,
              startTime: '00:00',
              endTime: '00:00',
              note: 'Nghỉ tuần',
            });
          } else {
            commitSlots(next, entry.note);
          }
        };

        return (
          <div
            key={`${day.dateStr}_slot_${slotIdx}`}
            className={
              slotIdx > 0
                ? 'mt-2.5 border-t border-dashed border-[#D3E3E6] pt-2.5'
                : ''
            }
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {slotIdx === 0 ? (
                  <div className="flex items-center gap-2 pr-1">
                    <span
                      className={`w-7 text-sm font-extrabold ${
                        isToday ? 'text-[#0F4C54]' : 'text-[#0F2C30]'
                      }`}
                    >
                      {day.dayShort}
                    </span>
                    <span
                      className={`font-mono-tabular w-12 text-xs font-semibold ${
                        isToday ? 'text-[#0F4C54]' : 'text-[#3C6269]'
                      }`}
                    >
                      {day.displayDate}
                    </span>
                    {isToday && (
                      <span className="rounded bg-[#0F4C54] px-1.5 py-0.5 text-[10px] font-bold text-white whitespace-nowrap">
                        Hôm nay
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="hidden w-[88px] sm:block" />
                )}

                {/* Ca 1 / Ca 2 Pill */}
                <span
                  className={`rounded-md px-2.5 py-1 text-xs font-bold whitespace-nowrap ${
                    slotIdx === 0
                      ? 'bg-[#E3F0F3] text-[#1A3D44]'
                      : 'bg-[#FEF0B8] text-[#5C3A06]'
                  }`}
                >
                  Ca {slotIdx + 1}
                </span>

                {/* Time Preset Select */}
                <select
                  value={isCustomMode ? 'custom' : matchedPreset ?? '06:00-14:00'}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === 'custom') {
                      setCustomSlotIndices((prev) => ({ ...prev, [slotIdx]: true }));
                      return;
                    }
                    setCustomSlotIndices((prev) => ({ ...prev, [slotIdx]: false }));
                    const preset = FORM_TIME_PRESETS.find((p) => p.value === val);
                    if (preset) {
                      handleUpdateSlot({
                        startTime: preset.startTime,
                        endTime: preset.endTime,
                      });
                    }
                  }}
                  className="font-mono-tabular rounded-lg border border-[#B8D2D6] bg-white px-2.5 py-1.5 text-xs font-bold text-[#0F2C30] focus:border-[#0F4C54] focus:outline-none"
                >
                  {FORM_TIME_PRESETS.map((p) => (
                    <option key={p.value} value={p.value}>
                      {p.label}
                    </option>
                  ))}
                  <option value="custom">Tùy chỉnh giờ...</option>
                </select>

                {/* Inline Custom Start-End Time Pickers */}
                {isCustomMode && (
                  <div
                    className={`inline-flex items-center gap-1 rounded-lg border bg-white px-2 py-1 ${
                      slot.startTime >= slot.endTime
                        ? 'border-[#B4322C] ring-1 ring-[#B4322C]/30'
                        : 'border-[#B8D2D6]'
                    }`}
                  >
                    <input
                      type="time"
                      value={slot.startTime}
                      onChange={(e) =>
                        handleUpdateSlot({ startTime: e.target.value || '06:00' })
                      }
                      className="font-mono-tabular text-xs font-bold text-[#0F2C30] focus:outline-none"
                    />
                    <span className="text-xs font-bold text-[#4C6E75]">-</span>
                    <input
                      type="time"
                      value={slot.endTime}
                      onChange={(e) =>
                        handleUpdateSlot({ endTime: e.target.value || '14:00' })
                      }
                      className="font-mono-tabular text-xs font-bold text-[#0F2C30] focus:outline-none"
                    />
                  </div>
                )}

                {isCustomMode && slot.startTime >= slot.endTime && (
                  <span className="text-[11px] font-bold text-[#B4322C]">
                    Giờ ra phải sau giờ vào
                  </span>
                )}

                {/* Role Selector with Color Swatch */}
                <div className="relative inline-flex items-center rounded-lg border border-[#B8D2D6] bg-white pl-2.5 pr-1.5 py-1">
                  <span
                    className="h-3 w-3 shrink-0 rounded-[3px] border border-[#0F2C30]/25"
                    style={{ backgroundColor: roleCfg.swatchColor }}
                  />
                  <select
                    value={roleKey}
                    onChange={(e) =>
                      handleUpdateSlot({ role: e.target.value as ShiftRole })
                    }
                    className="bg-transparent pl-2 pr-1 py-0.5 text-xs font-bold text-[#0F2C30] focus:outline-none"
                  >
                    {WORK_ROLES.map((r) => (
                      <option key={r} value={r}>
                        {ROLE_CONFIGS[r].filterLabel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Right Side Row Actions */}
              <div className="flex items-center gap-1.5">
                {slotIdx === 0 ? (
                  <>
                    {slots.length === 1 && (
                      <button
                        type="button"
                        onClick={handleAddCa2}
                        className="rounded-lg bg-[#D5EFF2] px-2.5 py-1.5 text-xs font-bold text-[#0F4C54] transition-colors hover:bg-[#BFE5EA] whitespace-nowrap"
                      >
                        + Ca 2
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onChange({
                          available: false,
                          startTime: '00:00',
                          endTime: '00:00',
                          note: 'Nghỉ tuần',
                        })
                      }
                      className="rounded-lg bg-[#E5EEF0] px-2.5 py-1.5 text-xs font-bold text-[#35494E] transition-colors hover:bg-[#D5E3E7] whitespace-nowrap"
                    >
                      OFF
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleRemoveSlot}
                    title="Xóa ca này"
                    aria-label={`Xóa Ca ${slotIdx + 1}`}
                    className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FDF0EF] text-[#9B2C28] transition-colors hover:bg-[#F9DEDC]"
                  >
                    <X className="h-3.5 w-3.5 stroke-[2.5]" />
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
