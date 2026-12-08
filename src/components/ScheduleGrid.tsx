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
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-[#9EC6CD] bg-white px-6 py-16 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#E3F5F7] text-[#0F4C54]">
          <Users className="h-6 w-6" />
        </div>
        <h3 className="mt-4 text-base font-bold text-[#0F2C30]">
          Chưa có nhân sự nào trong danh sách
        </h3>
        <p className="mt-1 max-w-md text-sm text-[#274D54]">
          Bấm nút &ldquo;+ Thêm người&rdquo; ở góc trên hoặc vào tab Hồ sơ nhân sự để thêm nhân viên mới.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-[#B8D2D6] bg-white">
      <table className="w-full min-w-[1080px] border-collapse text-left">
        <thead>
          <tr className="border-b border-[#B8D2D6] bg-[#E8F4F7]">
            <th className="w-[196px] border-r border-[#C8DFE3] px-4 py-3 text-xs font-bold text-[#0F2C30] align-top">
              Nhân sự
            </th>
            {days.map((day) => {
              const dayEvents = eventsByDate.get(day.dateStr) ?? [];
              const hasEvents = dayEvents.length > 0;

              return (
                <th
                  key={day.dateStr}
                  className="min-w-[145px] border-r border-[#C8DFE3] px-3 py-2.5 text-left align-top last:border-r-0"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="font-mono-tabular text-xs font-bold text-[#0F2C30] whitespace-nowrap">
                        {day.dayShort} {day.displayDate}
                      </span>
                      {hasEvents && (
                        <span className="rounded-full border border-[#D99B26] bg-[#FDE68A] px-2 py-0.5 text-[11px] font-bold text-[#5C3404] whitespace-nowrap">
                          sự kiện
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onAddEventClick(day)}
                      className="no-print shrink-0 rounded-full border border-[#8ABAC0] bg-white px-2 py-0.5 text-[11px] font-bold text-[#0F4C54] transition-colors hover:bg-[#EAF8F8] whitespace-nowrap"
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
                          className="flex w-full flex-col rounded-md border border-[#8ABAC0] bg-white px-2 py-1 text-left text-xs leading-snug transition-colors hover:bg-[#EAF8F8]"
                          title={ev.note ? `${ev.title} (${ev.note})` : 'Bấm để sửa hoặc xóa sự kiện'}
                        >
                          <div className="flex w-full items-center justify-between gap-1.5">
                            <span className="truncate font-bold text-[#0F2C30]">
                              {ev.title}
                            </span>
                            <span className="font-mono-tabular shrink-0 text-[11px] font-semibold text-[#1E434A]">
                              {ev.startTime}–{ev.endTime}
                            </span>
                          </div>
                          {ev.note && (
                            <span className="truncate text-[11px] font-medium italic text-[#274D54]">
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

        <tbody className="divide-y divide-[#D6E7EA]">
          {filteredEmployees.length === 0 ? (
            <tr>
              <td colSpan={8} className="px-4 py-12 text-center text-sm font-medium text-[#274D54]">
                Không tìm thấy nhân sự phù hợp với bộ lọc hiện tại.
              </td>
            </tr>
          ) : (
            filteredEmployees.map((employee) => {
              const weeklyHours = weeklyHoursByEmployee.totals.get(employee.id) ?? 0;
              const skillsSummary = employee.skills.filter((s) => s !== 'OFF').join('/');

              return (
                <tr key={employee.id} className="transition-colors hover:bg-[#F5FAFB]">
                  <td className="border-r border-[#C8DFE3] px-4 py-3 align-top">
                    <div className="text-[13px] font-bold uppercase tracking-tight text-[#0F2C30]">
                      {employee.name}
                    </div>
                    <div className="mt-1 text-xs font-medium text-[#274D54]">
                      {employee.contractType} · {employee.daysPerWeek ?? (employee.contractType === 'FT' ? 6 : 5)} ngày/tuần · {skillsSummary || 'Chưa gắn vị trí'}
                    </div>
                    {employee.note && (
                      <div className="mt-1 text-xs font-medium italic text-[#1E4B52]">
                        {employee.note}
                      </div>
                    )}
                    <div className="mt-2">
                      <span className="font-mono-tabular inline-block rounded-md border border-[#9EC6CD] bg-[#DCEFF3] px-2.5 py-0.5 text-xs font-bold text-[#0C4148]">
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
                        className={`group/cell relative cursor-pointer border-r border-[#C8DFE3] p-2.5 align-top transition-colors last:border-r-0 ${
                          hasAlert
                            ? 'bg-[#FDF0F0] ring-2 ring-inset ring-[#B91C1C]'
                            : 'hover:bg-[#E7F4F6]'
                        }`}
                      >
                        <div className="flex min-h-[60px] flex-col gap-1.5">
                          {cellShifts.map((shift) => {
                            const cfg = ROLE_CONFIGS[shift.role];
                            const isDimmed =
                              (activeRoleFilter !== null && shift.role !== activeRoleFilter) ||
                              (activeOverBudgetFilter && !shift.isOverBudget);
                            const displayRole = shift.subLabel || cfg.label;
                            const borderStyleClass = shift.isOverBudget
                              ? 'border-2 border-dashed border-[#D9531E]'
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
                                  <div className="rounded-md border border-[#33464B] bg-[#4A6268] px-2.5 py-1.5 text-center text-xs font-bold tracking-wide text-white">
                                    OFF
                                  </div>
                                  {shift.note && (
                                    <div className="mt-1 break-words text-[11px] font-medium italic text-[#1E434A]">
                                      {shift.note}
                                    </div>
                                  )}
                                  {shift.isManual && (
                                    <div className="mt-1 text-[11px] font-semibold text-[#274D54]">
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
                                  className={`rounded-md px-2.5 py-1.5 text-xs font-semibold leading-snug ${borderStyleClass} ${cfg.bgClass} ${cfg.textClass}`}
                                >
                                  <span className="font-mono-tabular font-bold">{shift.startTime}–{shift.endTime}</span>{' '}
                                  <span className="font-bold">{displayRole}</span>
                                </div>
                                {shift.note && (
                                  <div className="mt-1 break-words text-[11px] font-medium italic text-[#1E434A]">
                                    {shift.note}
                                  </div>
                                )}
                                {shift.isManual && (
                                  <div className="mt-1 text-[11px] font-semibold text-[#274D54]">
                                    giữ (đã chỉnh tay)
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          {hasAlert && (
                            <div className="mt-auto flex items-center gap-1 pt-0.5 text-xs font-bold text-[#9B1C1C]">
                              <AlertCircle className="h-3.5 w-3.5 shrink-0" />
                              <span className="truncate">{validation.warnings[0]}</span>
                            </div>
                          )}

                          {cellShifts.length === 0 && (
                            <div className="no-print flex flex-1 items-center justify-center opacity-0 transition-opacity group-hover/cell:opacity-100">
                              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#274D54]">
                                <Plus className="h-3.5 w-3.5" />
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
