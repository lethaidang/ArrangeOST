import React, { useMemo, useState } from 'react';
import { X, Check, Lock } from 'lucide-react';
import type { ContractType, Employee, ShiftRole } from '../types/schedule';
import {
  ROLE_CONFIGS,
  WORK_ROLES,
  generateStaffCode,
  isValidStaffCode,
  normalizeStaffCode,
} from '../utils/shiftUtils';

interface StaffModalProps {
  editingEmployee: Employee | null;
  existingEmployees?: Employee[];
  onSave: (data: {
    name: string;
    staffCode: string;
    contractType: ContractType;
    targetHours: number;
    daysPerWeek: number;
    note?: string;
    skills: ShiftRole[];
  }) => void;
  onClose: () => void;
}

export const StaffModal: React.FC<StaffModalProps> = ({
  editingEmployee,
  existingEmployees = [],
  onSave,
  onClose,
}) => {
  const otherCodes = useMemo(() => {
    const set = new Set<string>();
    for (const emp of existingEmployees) {
      if (editingEmployee && emp.id === editingEmployee.id) continue;
      const normalized = normalizeStaffCode(emp.staffCode);
      if (normalized) set.add(normalized);
    }
    return set;
  }, [existingEmployees, editingEmployee]);

  const [name, setName] = useState(editingEmployee?.name ?? '');
  const [staffCode] = useState<string>(() => {
    const existing = normalizeStaffCode(editingEmployee?.staffCode);
    if (isValidStaffCode(existing) && !otherCodes.has(existing)) {
      return existing;
    }
    return generateStaffCode(new Set(otherCodes));
  });
  const [contractType, setContractType] = useState<ContractType>(
    editingEmployee?.contractType ?? 'FT'
  );
  const [daysPerWeek, setDaysPerWeek] = useState<number>(
    editingEmployee?.daysPerWeek ?? (editingEmployee?.contractType === 'PT' ? 5 : 6)
  );
  const [note, setNote] = useState(editingEmployee?.note ?? '');
  const [skills, setSkills] = useState<ShiftRole[]>(
    editingEmployee?.skills ?? ['Service', 'Host']
  );

  const normalizedCode = normalizeStaffCode(staffCode);
  const isCodeFormatValid = isValidStaffCode(normalizedCode);
  const isCodeDuplicate = isCodeFormatValid && otherCodes.has(normalizedCode);
  const codeError = !isCodeFormatValid
    ? "ID phải gồm 8 chữ & số và có dấu '-' (ví dụ: A7K2-9M4P)."
    : isCodeDuplicate
      ? 'Mã ID này đã thuộc về nhân sự khác. Vui lòng tạo mã mới.'
      : null;

  const toggleSkill = (role: ShiftRole) => {
    setSkills((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const handleContractChange = (nextType: ContractType) => {
    setContractType(nextType);
    if (!editingEmployee) {
      setDaysPerWeek(nextType === 'FT' ? 6 : 5);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || codeError) return;
    const finalSkills: ShiftRole[] = skills.length > 0 ? skills : ['Service'];
    const clampedDays = Math.min(7, Math.max(1, Number(daysPerWeek) || 6));
    const existingFixedCode = normalizeStaffCode(editingEmployee?.staffCode);
    const fixedCode =
      editingEmployee && isValidStaffCode(existingFixedCode)
        ? existingFixedCode
        : normalizedCode;
    onSave({
      name: name.trim().toUpperCase(),
      staffCode: fixedCode,
      contractType,
      targetHours: editingEmployee?.targetHours ?? clampedDays * 8,
      daysPerWeek: clampedDays,
      note: note.trim() || undefined,
      skills: finalSkills,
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
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl border border-[#B8D2D6] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[#D6E7EA] pb-4">
          <div>
            <h2 className="text-base font-bold text-[#0F4C54]">
              {editingEmployee ? 'Chỉnh sửa hồ sơ nhân sự' : 'Thêm nhân sự mới'}
            </h2>
            <p className="mt-0.5 text-xs font-medium text-[#274D54]">
              Thiết lập hợp đồng (FT/PT), mã ID điền form, số ngày làm/tuần và các vị trí đảm nhận.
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
              Họ và tên
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: NGUYỄN VĂN A"
              required
              autoFocus
              className="mt-1.5 w-full rounded-lg border border-[#8FBAC0] px-3 py-2 text-sm font-semibold text-[#0F2C30] placeholder:font-normal placeholder:text-[#4C6E75] focus:border-[#0F4C54] focus:outline-none"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold text-[#0F2C30]">
                ID nhân sự điền form (8 chữ &amp; số, có dấu -)
              </label>
              <span className="inline-flex items-center gap-1 rounded-md border border-[#9ECAD0] bg-[#E3F5F7] px-2 py-0.5 text-[10px] font-bold text-[#0F4C54]">
                <Lock className="h-2.5 w-2.5" />
                <span>Cố định</span>
              </span>
            </div>
            <input
              type="text"
              value={staffCode}
              readOnly
              aria-readonly="true"
              className="font-mono-tabular mt-1.5 w-full cursor-not-allowed rounded-lg border border-[#B8D2D6] bg-[#EFF6F8] px-3 py-2 text-sm font-bold tracking-wider text-[#0F4C54] focus:outline-none"
            />
            {codeError ? (
              <p className="mt-1 text-[11px] font-semibold text-[#B4322C]">{codeError}</p>
            ) : (
              <p className="mt-1 text-[11px] font-medium text-[#274D54]">
                ID cố định được cấp cho nhân sự, không có quyền thay đổi hay xóa.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="block text-xs font-bold text-[#0F2C30]">
                Loại hợp đồng
              </span>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {(['FT', 'PT'] as ContractType[]).map((type) => (
                  <button
                    key={type}
                    type="button"
                    onClick={() => handleContractChange(type)}
                    className={`rounded-lg border px-3 py-2 text-xs font-bold transition-colors ${
                      contractType === type
                        ? 'border-[#0F4C54] bg-[#0F4C54] text-white'
                        : 'border-[#A6C9CE] bg-white text-[#0F2C30] hover:bg-[#F3FAFB]'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#0F2C30]">
                Ngày / tuần
              </label>
              <select
                value={daysPerWeek}
                onChange={(e) => setDaysPerWeek(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-[#8FBAC0] bg-white px-3 py-2 text-xs font-bold text-[#0F2C30] focus:border-[#0F4C54] focus:outline-none"
              >
                {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                  <option key={d} value={d}>
                    {d} ngày / tuần
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <span className="block text-xs font-bold text-[#0F2C30]">
              Vị trí chuyên môn
            </span>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {WORK_ROLES.map((roleKey) => {
                const cfg = ROLE_CONFIGS[roleKey];
                const checked = skills.includes(roleKey);
                return (
                  <button
                    key={roleKey}
                    type="button"
                    onClick={() => toggleSkill(roleKey)}
                    className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs transition-colors ${
                      checked
                        ? 'border-2 border-[#0F4C54] bg-[#D1F2F5] font-bold text-[#0A3F46]'
                        : 'border border-[#A6C9CE] bg-white font-semibold text-[#0F2C30] hover:bg-[#F3FAFB]'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span
                        className="h-3.5 w-3.5 shrink-0 rounded-sm border border-[#0F2C30]/35"
                        style={{ backgroundColor: cfg.swatchColor }}
                      />
                      <span className="truncate">{cfg.label}</span>
                    </span>
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        checked
                          ? 'border-[#0F4C54] bg-[#0F4C54] text-white'
                          : 'border-[#7EAAB1] bg-white'
                      }`}
                    >
                      {checked && <Check className="h-3 w-3" />}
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
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="Ví dụ: Nghỉ cố định T6, ưu tiên ca sáng..."
              className="mt-1.5 w-full resize-none rounded-lg border border-[#8FBAC0] px-3 py-2 text-xs font-medium text-[#0F2C30] placeholder:text-[#4C6E75] focus:border-[#0F4C54] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-[#D6E7EA] pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-[#A6C9CE] bg-white px-4 py-2 text-xs font-bold text-[#0F2C30] hover:bg-[#F3FAFB]"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={Boolean(codeError) || !name.trim()}
              className="rounded-lg bg-[#0F4C54] px-4 py-2 text-xs font-bold text-white hover:bg-[#093338] disabled:cursor-not-allowed disabled:opacity-55"
            >
              {editingEmployee ? 'Cập nhật hồ sơ' : 'Thêm nhân sự'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
