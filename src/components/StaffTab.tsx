import React, { useMemo } from 'react';
import { Plus } from 'lucide-react';
import type { DayColumn, Employee, ShiftEntry } from '../types/schedule';
import { ROLE_CONFIGS, formatHoursComma, getShiftDurationHours } from '../utils/shiftUtils';

interface StaffTabProps {
  employees: Employee[];
  days: DayColumn[];
  shifts: ShiftEntry[];
  onAddStaff: () => void;
  onEditStaff: (employee: Employee) => void;
  onDeleteStaff: (employee: Employee) => void;
}

export const StaffTab: React.FC<StaffTabProps> = ({
  employees,
  days,
  shifts,
  onAddStaff,
  onEditStaff,
  onDeleteStaff,
}) => {
  const weekDateSet = useMemo(() => new Set(days.map((d) => d.dateStr)), [days]);

  const weeklyHoursByEmployee = useMemo(() => {
    const totals = new Map<string, number>();
    for (const emp of employees) {
      totals.set(emp.id, 0);
    }
    for (const shift of shifts) {
      if (!weekDateSet.has(shift.date) || shift.role === 'OFF') continue;
      totals.set(
        shift.employeeId,
        (totals.get(shift.employeeId) ?? 0) + getShiftDurationHours(shift)
      );
    }
    return totals;
  }, [employees, shifts, weekDateSet]);

  return (
    <div className="space-y-4">
      {/* Top Banner Card matching Screenshot 3 */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#E7E5DE] bg-white p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-bold text-zinc-900">
            Danh sách &amp; Chuyên môn nhân sự F&amp;B
          </h2>
          <p className="mt-1 text-xs text-zinc-500">
            Quản lý loại hợp đồng (FT/PT), định mức giờ/tuần và các vị trí đảm nhận (Host, Cashier, Booking, Shift leader, Training, Server).
          </p>
        </div>

        <button
          type="button"
          onClick={onAddStaff}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#1F4B38] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#173A2B] whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Thêm nhân sự mới
        </button>
      </div>

      {/* Staff Roster Table matching Screenshot 3 */}
      <div className="overflow-x-auto rounded-xl border border-[#E7E5DE] bg-white">
        <table className="w-full min-w-[880px] border-collapse text-left">
          <thead>
            <tr className="border-b border-[#E7E5DE] bg-[#FBFBF9]">
              <th className="px-5 py-3.5 text-xs font-semibold text-zinc-700">Họ và tên</th>
              <th className="px-4 py-3.5 text-xs font-semibold text-zinc-700">Hợp đồng</th>
              <th className="px-4 py-3.5 text-xs font-semibold text-zinc-700">
                Vị trí chuyên môn
              </th>
              <th className="px-4 py-3.5 text-xs font-semibold text-zinc-700">
                Định mức tuần
              </th>
              <th className="px-4 py-3.5 text-xs font-semibold text-zinc-700">
                Giờ đã xếp tuần này
              </th>
              <th className="px-5 py-3.5 text-right text-xs font-semibold text-zinc-700">
                Thao tác
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#EEEDE8]">
            {employees.map((emp) => {
              const scheduledHours = weeklyHoursByEmployee.get(emp.id) ?? 0;

              return (
                <tr key={emp.id} className="transition-colors hover:bg-[#FAF9F6]">
                  <td className="px-5 py-3.5 text-xs font-bold uppercase tracking-tight text-zinc-900">
                    {emp.name}
                  </td>

                  <td className="px-4 py-3.5">
                    <span
                      className={`inline-flex items-center justify-center rounded-md px-2.5 py-0.5 text-[11px] font-bold ${
                        emp.contractType === 'FT'
                          ? 'bg-zinc-900 text-white'
                          : 'border border-zinc-300 bg-white text-zinc-800'
                      }`}
                    >
                      {emp.contractType}
                    </span>
                  </td>

                  <td className="px-4 py-3.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {emp.skills
                        .filter((r) => r !== 'OFF')
                        .map((skill) => {
                          const cfg = ROLE_CONFIGS[skill];
                          return (
                            <span
                              key={skill}
                              className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-[11px] font-semibold ${cfg.bgClass} ${cfg.textClass} ${cfg.borderClass}`}
                            >
                              {cfg.label}
                            </span>
                          );
                        })}
                    </div>
                  </td>

                  <td className="font-mono-tabular px-4 py-3.5 text-xs text-zinc-700">
                    {emp.targetHours} giờ / tuần
                  </td>

                  <td className="font-mono-tabular px-4 py-3.5 text-xs font-bold text-zinc-900">
                    {formatHoursComma(scheduledHours, 1)} giờ
                  </td>

                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => onEditStaff(emp)}
                        className="rounded-lg border border-[#E2E0D8] bg-white px-3 py-1 text-xs font-medium text-zinc-700 transition-colors hover:bg-zinc-100"
                      >
                        Sửa
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteStaff(emp)}
                        className="rounded-lg border border-red-200 bg-white px-3 py-1 text-xs font-medium text-red-600 transition-colors hover:bg-red-50"
                      >
                        Xóa
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
};
