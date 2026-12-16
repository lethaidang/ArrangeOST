import React, { useState } from 'react';
import { Check, Copy, Plus } from 'lucide-react';
import type { Employee } from '../types/schedule';
import { ROLE_CONFIGS } from '../utils/shiftUtils';

interface StaffTabProps {
  employees: Employee[];
  onAddStaff: () => void;
  onEditStaff: (employee: Employee) => void;
  onDeleteStaff: (employee: Employee) => void;
}

export const StaffTab: React.FC<StaffTabProps> = ({
  employees,
  onAddStaff,
  onEditStaff,
  onDeleteStaff,
}) => {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyCode = async (emp: Employee) => {
    if (!emp.staffCode) return;
    try {
      await navigator.clipboard.writeText(emp.staffCode);
      setCopiedId(emp.id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === emp.id ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard error
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Banner Card */}
      <div className="flex flex-col justify-between gap-4 rounded-xl border border-[#B8D2D6] bg-white p-5 sm:flex-row sm:items-center">
        <div>
          <h2 className="text-base font-bold text-[#0F2C30]">
            Danh sách &amp; Chuyên môn nhân sự F&amp;B
          </h2>
          <p className="mt-1 text-sm text-[#274D54]">
            Quản lý loại hợp đồng (FT/PT), mã ID điền form, số ngày làm/tuần, ghi chú và các vị trí đảm nhận.
          </p>
        </div>

        <button
          type="button"
          onClick={onAddStaff}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-[#0F4C54] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#093338] whitespace-nowrap"
        >
          <Plus className="h-4 w-4" />
          Thêm nhân sự mới
        </button>
      </div>

      {/* Staff Roster Table */}
      <div className="overflow-x-auto rounded-xl border border-[#B8D2D6] bg-white">
        <table className="w-full min-w-[920px] border-collapse text-left">
          <thead>
            <tr className="border-b border-[#B8D2D6] bg-[#E8F4F7]">
              <th className="px-5 py-3.5 text-xs font-bold text-[#0F2C30]">Họ và tên</th>
              <th className="px-4 py-3.5 text-xs font-bold text-[#0F2C30]">Mã ID (Form)</th>
              <th className="px-4 py-3.5 text-xs font-bold text-[#0F2C30]">Hợp đồng</th>
              <th className="px-4 py-3.5 text-xs font-bold text-[#0F2C30]">Ngày / tuần</th>
              <th className="px-4 py-3.5 text-xs font-bold text-[#0F2C30]">
                Vị trí chuyên môn
              </th>
              <th className="px-4 py-3.5 text-xs font-bold text-[#0F2C30]">Ghi chú</th>
              <th className="px-5 py-3.5 text-right text-xs font-bold text-[#0F2C30]">
                Thao tác
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#D6E7EA]">
            {employees.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-5 py-10 text-center text-sm font-medium text-[#274D54]">
                  Chưa có nhân sự nào trong danh sách. Bấm <strong className="font-bold text-[#0F4C54]">Thêm nhân sự mới</strong> để tự thêm nhân viên.
                </td>
              </tr>
            ) : (
              employees.map((emp) => {
                const daysCount = emp.daysPerWeek ?? (emp.contractType === 'FT' ? 6 : 5);
                return (
                  <tr key={emp.id} className="transition-colors hover:bg-[#F5FAFB]">
                    <td className="px-5 py-3.5 text-[13px] font-bold uppercase tracking-tight text-[#0F2C30]">
                      {emp.name}
                    </td>

                    <td className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => void handleCopyCode(emp)}
                        title="Bấm để sao chép ID"
                        className="font-mono-tabular inline-flex items-center gap-1.5 rounded-md border border-[#9ECAD0] bg-[#EAF6F8] px-2.5 py-1 text-xs font-bold tracking-wider text-[#0F4C54] transition-colors hover:bg-[#D5EEF2]"
                      >
                        <span>{emp.staffCode}</span>
                        {copiedId === emp.id ? (
                          <Check className="h-3 w-3 text-[#0E6A52]" />
                        ) : (
                          <Copy className="h-3 w-3 opacity-70" />
                        )}
                      </button>
                    </td>

                    <td className="px-4 py-3.5">
                      <span
                        className={`inline-flex items-center justify-center rounded-md px-2.5 py-0.5 text-xs font-bold ${
                          emp.contractType === 'FT'
                            ? 'bg-[#0F4C54] text-white'
                            : 'border border-[#7EAAB1] bg-[#EAF5F7] text-[#0F2C30]'
                        }`}
                      >
                        {emp.contractType}
                      </span>
                    </td>

                    <td className="px-4 py-3.5">
                      <span className="font-mono-tabular whitespace-nowrap text-xs font-bold text-[#0F2C30]">
                        {daysCount} ngày / tuần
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
                                className={`inline-flex items-center rounded-md border px-2.5 py-0.5 text-xs font-bold ${cfg.bgClass} ${cfg.textClass} ${cfg.borderClass}`}
                              >
                                {cfg.label}
                              </span>
                            );
                          })}
                      </div>
                    </td>

                    <td className="max-w-[240px] px-4 py-3.5">
                      {emp.note ? (
                        <span className="text-xs font-medium italic text-[#274D54]">{emp.note}</span>
                      ) : (
                        <span className="text-xs font-semibold text-[#5B7C82]">—</span>
                      )}
                    </td>

                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onEditStaff(emp)}
                          className="rounded-lg border border-[#A6C9CE] bg-white px-3 py-1 text-xs font-bold text-[#0F2C30] transition-colors hover:bg-[#F3FAFB]"
                        >
                          Sửa
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteStaff(emp)}
                          className="rounded-lg border border-[#E2B4B0] bg-white px-3 py-1 text-xs font-bold text-[#8F2420] transition-colors hover:bg-[#FDF2F2]"
                        >
                          Xóa
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
