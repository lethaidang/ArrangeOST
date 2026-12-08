import React, { useMemo } from 'react';
import { AlertCircle, Plus, Users } from 'lucide-react';
import type { DayColumn, DayEvent, Employee, ShiftEntry, ShiftRole } from '../types/schedule';
import {
  ROLE_CONFIGS,
  formatHoursComma,
  getShiftDurationHours,
  sortShiftsByTime,
  validateDayShifts,
} from '../utils/shiftUtils';

interface ScheduleGridProps {
  employees: Employee[];
  days: DayColumn[];
  shifts: ShiftEntry[];
  events: DayEvent[];
  activeRoleFilter: ShiftRole | null;
  activeOverBudgetFilter?: boolean;
  hideEmptyEmployees: boolean;
  searchQuery: string;
  onCellClick: (employee: Employee, day: DayColumn) => void;
  onShiftClick: (employee: Employee, day: DayColumn, shift: ShiftEntry) => void;
  onAddEventClick: (day: DayColumn) => void;
  onEditEventClick: (day: DayColumn, event: DayEvent) => void;
}

export const ScheduleGrid: React.FC<ScheduleGridProps> = ({
  employees,
  days,
  shifts,
  events,
  activeRoleFilter,
  activeOverBudgetFilter = false,
  hideEmptyEmployees,
  searchQuery,
  onCellClick,
  onShiftClick,
  onAddEventClick,
  onEditEventClick,
}) => {
  const weekDateSet = useMemo(() => new Set(days.map((d) => d.dateStr)), [days]);

  const shiftMap = useMemo(() => {
    const map = new Map<string, ShiftEntry[]>();
    for (const shift of shifts) {
      if (!weekDateSet.has(shift.date)) continue;
      const key = `${shift.employeeId}_${shift.date}`;
      const list = map.get(key);
      if (list) list.push(shift);
      else map.set(key, [shift]);
    }
    for (const [k, list] of map.entries()) {
      map.set(k, sortShiftsByTime(list));
    }
    return map;
  }, [shifts, weekDateSet]);

  const eventsByDate = useMemo(() => {
    const map = new Map<string, DayEvent[]>();
    for (const ev of events) {
      if (!weekDateSet.has(ev.date)) continue;
      const list = map.get(ev.date);
      if (list) list.push(ev);
      else map.set(ev.date, [ev]);
    }
    return map;
  }, [events, weekDateSet]);

  const weeklyHoursByEmployee = useMemo(() => {
    const totals = new Map<string, number>();
    const hasAnyEntry = new Map<string, boolean>();
    for (const emp of employees) {
      totals.set(emp.id, 0);
      hasAnyEntry.set(emp.id, false);
    }
    for (const shift of shifts) {
      if (!weekDateSet.has(shift.date)) continue;
      hasAnyEntry.set(shift.employeeId, true);
      if (shift.role !== 'OFF') {
        totals.set(
          shift.employeeId,
          (totals.get(shift.employeeId) ?? 0) + getShiftDurationHours(shift)
        );
      }
    }
    return { totals, hasAnyEntry };
  }, [employees, shifts, weekDateSet]);

  const filteredEmployees = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return employees.filter((emp) => {
      if (q && !emp.name.toLowerCase().includes(q)) return false;
      if (hideEmptyEmployees) {
        const hrs = weeklyHoursByEmployee.totals.get(emp.id) ?? 0;
        const anyShift = weeklyHoursByEmployee.hasAnyEntry.get(emp.id) ?? false;
        if (hrs === 0 && !anyShift) return false;
      }
      return true;
    });
  }, [employees, searchQuery, hideEmptyEmployees, weeklyHoursByEmployee]);

  if (employees.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#DDDAD2] bg-white px-6 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-zinc-100 text-zinc-500">
          <Users className="h-6 w-6" />
        </div>
        <h3 className="mt-4 text-base font-semibold text-zinc-900">
          Chưa có nhân sự nào trong danh sách
        </h3>
        <p className="mt-1 max-w-md text-sm text-zinc-500">
          Bấm nút &ldquo;+ Thêm người&rdquo; ở góc trên hoặc vào tab Hồ sơ nhân sự để thêm nhân viên mới.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-[#E7E5DE] bg-white">
      <table className="w-full min-w-[1080px] border-collapse text-left">
        <thead>
          <tr className="border-b border-[#E7E5DE] bg-[#FBFBF9]">
            <th className="w-[188px] border-r border-[#EEEDE8] px-4 py-3 text-xs font-semibold text-zinc-700 align-top">
              Nhân sự
            </th>
            {days.map((day) => {
              const dayEvents = eventsByDate.get(day.dateStr) ?? [];
              const hasEvents = dayEvents.length > 0;

              return (
                <th
                  key={day.dateStr}
                  className="min-w-[140px] border-r border-[#EEEDE8] px-3 py-2.5 text-left align-top last:border-r-0"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono-tabular text-xs font-bold text-zinc-900 whitespace-nowrap">
                        {day.dayShort} {day.displayDate}
                      </span>
                      {hasEvents && (
                        <span className="rounded-full bg-[#FEF3C7] px-2 py-0.5 text-[10px] font-semibold text-[#92400E] whitespace-nowrap">
                          sự kiện
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onAddEventClick(day)}
                      className="no-print shrink-0 rounded-full border border-[#E2E0D8] bg-white px-2 py-0.5 text-[11px] font-medium text-zinc-700 transition-colors hover:bg-zinc-100 whitespace-nowrap"
                    >
                      + SK
                    </button>
                  </div>

                  {hasEvents && (
                    <div className="mt-2 space-y-1">
                      {dayEvents.map((ev) => (
                        <button
                          key={ev.id}
                          type="button"
                          onClick={() => onEditEventClick(day, ev)}
                          className="flex w-full flex-col border-l-2 border-zinc-800 pl-2 text-left text-[11px] leading-snug transition-colors hover:bg-zinc-100/80 rounded-r py-0.5"
                          title={ev.note ? `${ev.title} (${ev.note})` : 'Bấm để sửa hoặc xóa sự kiện'}
                        >
                          <div className="flex w-full items-center gap-1.5">
                            <span className="truncate font-semibold text-zinc-900">
                              {ev.title}
                            </span>
                            <span className="font-mono-tabular shrink-0 text-zinc-500">
                              {ev.startTime}–{ev.endTime}
                            </span>
                          </div>
                          {ev.note && (
                            <span className="truncate text-[10px] italic text-zinc-500">
                              {ev.note}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  )}
                </th>
              );
            })}
          </tr>
        </thead>

        <tbody className="divide-y divide-[#EEEDE8]">
          {filteredEmployees.length === 0 ? (
            <tr>
              <td colSpan={8} className="px-4 py-12 text-center text-sm text-zinc-500">
                Không tìm thấy nhân sự phù hợp với bộ lọc hiện tại.
              </td>
            </tr>
          ) : (
            filteredEmployees.map((employee) => {
              const weeklyHours = weeklyHoursByEmployee.totals.get(employee.id) ?? 0;
              const skillsSummary = employee.skills.filter((s) => s !== 'OFF').join('/');

              return (
                <tr key={employee.id} className="transition-colors hover:bg-[#FAF9F6]">
                  <td className="border-r border-[#EEEDE8] px-4 py-3 align-top">
                    <div className="text-xs font-bold uppercase tracking-tight text-zinc-900">
                      {employee.name}
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-500">
                      {employee.contractType} · {employee.daysPerWeek ?? (employee.contractType === 'FT' ? 6 : 5)} ngày/tuần · {skillsSummary || 'Chưa gắn vị trí'}
                    </div>
                    {employee.note && (
                      <div className="mt-1 text-[11px] italic text-zinc-500">
                        {employee.note}
                      </div>
                    )}
                    <div className="mt-2">
                      <span className="font-mono-tabular inline-block rounded-md bg-[#EAE8E1] px-2 py-0.5 text-[11px] font-semibold text-zinc-800">
                        {formatHoursComma(weeklyHours, 1)}h / {employee.targetHours}h
                      </span>
                    </div>
                  </td>

                  {days.map((day) => {
                    const cellShifts = shiftMap.get(`${employee.id}_${day.dateStr}`) ?? [];
                    const validation = validateDayShifts(cellShifts);
                    const hasAlert =
                      validation.hasOverlap ||
                      validation.exceedsDailyLimit ||
                      validation.hasOffConflict;

                    return (
                      <td
                        key={day.dateStr}
                        onClick={() => onCellClick(employee, day)}
                        className={`group/cell relative cursor-pointer border-r border-[#EEEDE8] p-2.5 align-top transition-colors last:border-r-0 ${
                          hasAlert
                            ? 'bg-red-50/45 ring-2 ring-inset ring-red-500'
                            : 'hover:bg-[#F6F5F0]'
                        }`}
                      >
                        <div className="flex min-h-[58px] flex-col gap-1.5">
                          {cellShifts.map((shift) => {
                            const cfg = ROLE_CONFIGS[shift.role];
                            const isDimmed =
                              (activeRoleFilter !== null && shift.role !== activeRoleFilter) ||
                              (activeOverBudgetFilter && !shift.isOverBudget);
                            const displayRole = shift.subLabel || cfg.label;
                            const borderStyleClass = shift.isOverBudget
                              ? 'border-2 border-dashed border-[#B45309]'
                              : `border ${cfg.borderClass}`;

                            if (shift.role === 'OFF') {
                              return (
                                <div
                                  key={shift.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onShiftClick(employee, day, shift);
                                  }}
                                  className={`transition-opacity ${
                                    isDimmed ? 'opacity-25' : 'opacity-100'
                                  }`}
                                >
                                  <div className="rounded-md bg-[#A1A1AA] px-2.5 py-1.5 text-center text-[11px] font-bold tracking-wide text-white">
                                    OFF
                                  </div>
                                  {shift.note && (
                                    <div className="mt-1 break-words text-[11px] italic text-zinc-600">
                                      {shift.note}
                                    </div>
                                  )}
                                  {shift.isManual && (
                                    <div className="mt-1 text-[11px] text-zinc-600">
                                      giữ (đã chỉnh tay)
                                    </div>
                                  )}
                                </div>
                              );
                            }

                            return (
                              <div
                                key={shift.id}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onShiftClick(employee, day, shift);
                                }}
                                className={`transition-opacity ${
                                  isDimmed ? 'opacity-25' : 'opacity-100'
                                }`}
                              >
                                <div
                                  className={`rounded-md px-2.5 py-1 text-[11px] font-medium leading-snug ${borderStyleClass} ${cfg.bgClass} ${cfg.textClass}`}
                                >
                                  <span className="font-mono-tabular">{shift.startTime}–{shift.endTime}</span>{' '}
                                  <span className="font-semibold">{displayRole}</span>
                                </div>
                                {shift.note && (
                                  <div className="mt-1 break-words text-[11px] italic text-zinc-600">
                                    {shift.note}
                                  </div>
                                )}
                                {shift.isManual && (
                                  <div className="mt-1 text-[11px] text-zinc-600">
                                    giữ (đã chỉnh tay)
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          {hasAlert && (
                            <div className="mt-auto flex items-center gap-1 pt-0.5 text-[11px] font-semibold text-red-700">
                              <AlertCircle className="h-3 w-3 shrink-0" />
                              <span className="truncate">{validation.warnings[0]}</span>
                            </div>
                          )}

                          {cellShifts.length === 0 && (
                            <div className="no-print flex flex-1 items-center justify-center opacity-0 transition-opacity group-hover/cell:opacity-100">
                              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-zinc-400">
                                <Plus className="h-3 w-3" />
                                Thêm ca
                              </span>
                            </div>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
};
