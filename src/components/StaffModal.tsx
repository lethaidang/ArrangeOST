import React, { useState } from 'react';
import { X, Check } from 'lucide-react';
import type { ContractType, Employee, ShiftRole } from '../types/schedule';
import { ROLE_CONFIGS, WORK_ROLES } from '../utils/shiftUtils';

interface StaffModalProps {
  editingEmployee: Employee | null;
  onSave: (data: {
    name: string;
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
  onSave,
  onClose,
}) => {
  const [name, setName] = useState(editingEmployee?.name ?? '');
  const [contractType, setContractType] = useState<ContractType>(
    editingEmployee?.contractType ?? 'FT'
  );
  const [daysPerWeek, setDaysPerWeek] = useState<number>(
    editingEmployee?.daysPerWeek ?? (editingEmployee?.contractType === 'PT' ? 5 : 6)
  );
  const [note, setNote] = useState(editingEmployee?.note ?? '');
  const [skills, setSkills] = useState<ShiftRole[]>(
    editingEmployee?.skills ?? ['Server', 'Host']
  );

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
    if (!name.trim()) return;
    const finalSkills: ShiftRole[] = skills.length > 0 ? skills : ['Server'];
    const clampedDays = Math.min(7, Math.max(1, Number(daysPerWeek) || 6));
    onSave({
      name: name.trim().toUpperCase(),
      contractType,
      targetHours: editingEmployee?.targetHours ?? clampedDays * 8,
      daysPerWeek: clampedDays,
      note: note.trim() || undefined,
      skills: finalSkills,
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
        className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl border border-[#E7E5DE] bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-zinc-100 pb-4">
          <div>
            <h2 className="text-base font-bold text-zinc-900">
              {editingEmployee ? 'Chỉnh sửa hồ sơ nhân sự' : 'Thêm nhân sự mới'}
            </h2>
            <p className="mt-0.5 text-xs text-zinc-500">
              Thiết lập hợp đồng (FT/PT), số ngày làm/tuần, ghi chú và các vị trí đảm nhận.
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
              Họ và tên
            </label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: NGUYỄN VĂN A"
              required
              autoFocus
              className="mt-1.5 w-full rounded-lg border border-zinc-300 px-3 py-2 text-sm text-zinc-900 focus:border-[#1F4B38] focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <span className="block text-xs font-semibold text-zinc-700">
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
                        ? 'border-zinc-900 bg-zinc-900 text-white'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                    }`}
                  >
                    {type}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-zinc-700">
                Ngày / tuần
              </label>
              <select
                value={daysPerWeek}
                onChange={(e) => setDaysPerWeek(Number(e.target.value))}
                className="mt-1.5 w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 focus:border-[#1F4B38] focus:outline-none"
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
            <span className="block text-xs font-semibold text-zinc-700">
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
                    className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-semibold transition-colors ${
                      checked
                        ? 'border-[#1F4B38] bg-[#F2FBF7] text-[#145339]'
                        : 'border-zinc-200 bg-white text-zinc-700 hover:bg-zinc-50'
                    }`}
                  >
                    <span className="flex items-center gap-2 truncate">
                      <span
                        className="h-3 w-3 shrink-0 rounded-sm border border-zinc-300"
                        style={{ backgroundColor: cfg.swatchColor }}
                      />
                      <span className="truncate">{cfg.label}</span>
                    </span>
                    <span
                      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                        checked
                          ? 'border-[#1F4B38] bg-[#1F4B38] text-white'
                          : 'border-zinc-300 bg-white'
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
            <label className="block text-xs font-semibold text-zinc-700">
              Ghi chú (tùy chọn)
            </label>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              rows={2}
              placeholder="Ví dụ: Nghỉ cố định T6, ưu tiên ca sáng..."
              className="mt-1.5 w-full resize-none rounded-lg border border-zinc-300 px-3 py-2 text-xs text-zinc-900 placeholder:text-zinc-400 focus:border-[#1F4B38] focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-2 border-t border-zinc-100 pt-4">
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
              {editingEmployee ? 'Cập nhật hồ sơ' : 'Thêm nhân sự'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
