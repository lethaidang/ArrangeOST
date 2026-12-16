import type {
  AvailabilityEntry,
  AvailabilityMap,
  DayColumn,
  DayEvent,
  Employee,
  ShiftEntry,
  ShiftRole,
} from '../types/schedule';
import {
  ROLE_CONFIGS,
  STANDARD_SHIFT_SLOTS,
  createId,
  getShiftDurationHours,
  normalizeShiftRole,
  timeToMinutes,
} from './shiftUtils';

export interface AiShiftAssignment {
  employeeId: string;
  date: string;
  role: string;
  subLabel?: string;
  startTime: string;
  endTime: string;
  isOverBudget?: boolean;
  note?: string;
}

export interface DailyCoverageGap {
  dateStr: string;
  dayLabel: string;
  missing: string[];
}

export const MANDATORY_DAILY_MINIMUMS: Array<{
  role: ShiftRole;
  minCount: number;
  label: string;
}> = [
  { role: 'Shift leader', minCount: 1, label: 'Shift leader' },
  { role: 'Cashier', minCount: 1, label: 'Cashier' },
  { role: 'Booking', minCount: 1, label: 'Booking' },
  { role: 'Host', minCount: 1, label: 'Host' },
  { role: 'Service', minCount: 1, label: 'Service' },
];

const MANDATORY_MIN_MAP: Partial<Record<ShiftRole, number>> = {
  'Shift leader': 1,
  Cashier: 1,
  Booking: 1,
  Host: 1,
  Service: 1,
};

const ROLE_CROSS_COVER_FALLBACKS: Record<ShiftRole, ShiftRole[]> = {
  'Shift leader': ['Booking', 'Cashier', 'Training', 'Host', 'Service', 'BKT shipper'],
  Cashier: ['Shift leader', 'Host', 'Booking', 'Service', 'Training'],
  Booking: ['Shift leader', 'BKT shipper', 'Training', 'Host', 'Cashier', 'Service'],
  Host: ['Service', 'Booking', 'Cashier', 'Dọn bàn', 'Shift leader'],
  Service: ['Dọn bàn', 'Host', 'Cashier', 'Booking', 'BKT shipper', 'Training', 'Shift leader'],
  'Dọn bàn': ['Service', 'Host', 'BKT shipper'],
  'BKT shipper': ['Booking', 'Dọn bàn', 'Service'],
  Training: ['Shift leader', 'Booking', 'Service'],
  OFF: [],
};

interface EligibleSlotOption {
  startTime: string;
  endTime: string;
  hours: number;
  preferredRole?: ShiftRole;
}

function isValidWorkRole(role: string): role is ShiftRole {
  const normalized = normalizeShiftRole(role);
  return Boolean(normalized && normalized !== 'OFF');
}

function normalizeTimeHHMM(rawTime: string | undefined): string {
  if (typeof rawTime !== 'string') return '';
  const match = rawTime.trim().match(/^(\d{1,2}):(\d{2})/);
  if (!match) return '';
  const hh = Math.min(23, Math.max(0, Number(match[1])));
  const mm = Math.min(59, Math.max(0, Number(match[2])));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function resolveWeekDateStr(
  rawDate: string | undefined,
  weekDays: DayColumn[],
  weekDateSet: Set<string>
): string | null {
  if (!rawDate || typeof rawDate !== 'string') return null;
  const trimmed = rawDate.trim();
  if (weekDateSet.has(trimmed)) return trimmed;
  // Support DD/MM or DD/MM/YYYY returned by LLM
  const ddmm = trimmed.match(/^(\d{1,2})\/(\d{1,2})(?:\/(\d{4}))?$/);
  if (ddmm) {
    const dStr = `${String(Number(ddmm[1])).padStart(2, '0')}/${String(Number(ddmm[2])).padStart(2, '0')}`;
    const found = weekDays.find((d) => d.displayDate === dStr);
    if (found) return found.dateStr;
  }
  return null;
}

function getAvailabilitySlotWindows(avail: AvailabilityEntry | undefined) {
  if (!avail || !avail.available) return [];
  if (Array.isArray(avail.slots) && avail.slots.length > 0) {
    return avail.slots.map((sl) => ({
      startTime: sl.startTime,
      endTime: sl.endTime,
      role: sl.role ?? avail.role,
    }));
  }
  return [
    {
      startTime: avail.startTime,
      endTime: avail.endTime,
      role: avail.role,
    },
  ];
}

function getEligibleStandardSlotsForEntry(
  avail: AvailabilityEntry | undefined
): EligibleSlotOption[] {
  const windows = getAvailabilitySlotWindows(avail);
  if (windows.length === 0) return [];

  const resultMap = new Map<string, EligibleSlotOption>();

  for (const w of windows) {
    const wStart = timeToMinutes(w.startTime);
    const wEnd = timeToMinutes(w.endTime);
    if (wEnd <= wStart) continue;

    const exactMatches = STANDARD_SHIFT_SLOTS.filter((slot) => {
      const sStart = timeToMinutes(slot.startTime);
      const sEnd = timeToMinutes(slot.endTime);
      return wStart <= sStart && wEnd >= sEnd;
    });

    if (exactMatches.length > 0) {
      for (const slot of exactMatches) {
        const key = `${slot.startTime}_${slot.endTime}`;
        const existing = resultMap.get(key);
        const prefRole = w.role && isValidWorkRole(w.role) ? w.role : undefined;
        if (!existing || (!existing.preferredRole && prefRole)) {
          resultMap.set(key, {
            startTime: slot.startTime,
            endTime: slot.endTime,
            hours: slot.hours,
            preferredRole: prefRole ?? existing?.preferredRole,
          });
        }
      }
    } else if (wEnd - wStart >= 210) {
      // Custom availability window >= 3.5h that doesn't align cleanly on standard boundaries:
      // pick the 4h/8h standard slot with highest overlap (>= 3h overlap)
      let bestSlot: (typeof STANDARD_SHIFT_SLOTS)[number] | null = null;
      let bestOverlap = 0;
      for (const slot of STANDARD_SHIFT_SLOTS) {
        const sStart = timeToMinutes(slot.startTime);
        const sEnd = timeToMinutes(slot.endTime);
        const overlap = Math.min(wEnd, sEnd) - Math.max(wStart, sStart);
        if (overlap >= 180 && overlap > bestOverlap) {
          bestOverlap = overlap;
          bestSlot = slot;
        }
      }
      if (bestSlot) {
        const key = `${bestSlot.startTime}_${bestSlot.endTime}`;
        const prefRole = w.role && isValidWorkRole(w.role) ? w.role : undefined;
        if (!resultMap.has(key)) {
          resultMap.set(key, {
            startTime: bestSlot.startTime,
            endTime: bestSlot.endTime,
            hours: bestSlot.hours,
            preferredRole: prefRole,
          });
        }
      }
    }
  }

  return Array.from(resultMap.values());
}

function slotsOverlap(
  aStart: string,
  aEnd: string,
  bStart: string,
  bEnd: string
): boolean {
  const s1 = timeToMinutes(aStart);
  const e1 = timeToMinutes(aEnd);
  const s2 = timeToMinutes(bStart);
  const e2 = timeToMinutes(bEnd);
  return s1 < e2 && s2 < e1;
}

function doesNoteIndicateDayOff(
  profileNote: string | undefined,
  availNote: string | undefined,
  day: DayColumn
): boolean {
  const combined = `${profileNote ?? ''} ${availNote ?? ''}`.toLowerCase();
  if (!combined.trim()) return false;
  const mentionsOff =
    combined.includes('nghỉ') || combined.includes('bận') || combined.includes('off');
  if (!mentionsOff) return false;

  const fullLower = day.dayFull.toLowerCase();
  const shortLower = day.dayShort.toLowerCase();
  const numericAlt = shortLower === 'cn' ? 'chủ nhật' : `thứ ${shortLower.replace('t', '')}`;
  return (
    combined.includes(fullLower) ||
    combined.includes(shortLower) ||
    combined.includes(numericAlt)
  );
}

function getCrossSkillScore(emp: Employee, targetRole: ShiftRole): number {
  if (emp.skills.includes(targetRole)) return 100;
  const priorityList = ROLE_CROSS_COVER_FALLBACKS[targetRole] ?? [];
  let best = 10;
  for (let i = 0; i < priorityList.length; i++) {
    if (emp.skills.includes(priorityList[i])) {
      best = Math.max(best, 80 - i * 10);
    }
  }
  if (emp.contractType === 'FT') best += 5;
  return best;
}

export function analyzeDailyCoverage(
  weekDays: DayColumn[],
  shifts: ShiftEntry[]
): DailyCoverageGap[] {
  const gaps: DailyCoverageGap[] = [];

  for (const day of weekDays) {
    const counts = new Map<ShiftRole, number>();
    for (const s of shifts) {
      if (s.date === day.dateStr && s.role !== 'OFF') {
        counts.set(s.role, (counts.get(s.role) ?? 0) + 1);
      }
    }

    const missing: string[] = [];
    for (const req of MANDATORY_DAILY_MINIMUMS) {
      const actual = counts.get(req.role) ?? 0;
      if (actual < req.minCount) {
        missing.push(`thiếu ${req.minCount - actual} ${req.label}`);
      }
    }

    if (missing.length > 0) {
      gaps.push({
        dateStr: day.dateStr,
        dayLabel: `${day.dayShort} ${day.displayDate}`,
        missing,
      });
    }
  }

  return gaps;
}

/**
 * Reconciles AI-generated shift assignments with strict restaurant rules:
 * - Preserves all `isManual` locked shifts untouched.
 * - Strictly enforces only the 6 standard working hour slots.
 * - Daily minimum staffing: 1 Host, 1 Service, 1 Booking, 1 Cashier, 1 Shift leader.
 * - Guarantees EVERY employee at least 1 OFF day per week ("mỗi người được 1 off lần").
 * - Multi-tier shortage handling: cross-role cover and 4h split shifts without taking away anyone's OFF day.
 */
export function reconcileAiSchedule(params: {
  employees: Employee[];
  weekDays: DayColumn[];
  existingShifts: ShiftEntry[];
  availability: AvailabilityMap;
  events: DayEvent[];
  aiAssignments: AiShiftAssignment[];
}): { shifts: ShiftEntry[]; dailyGaps: DailyCoverageGap[]; shortageNotes: string[] } {
  const { employees, weekDays, existingShifts, availability, events, aiAssignments } = params;
  const weekDateSet = new Set(weekDays.map((d) => d.dateStr));
  const empById = new Map(employees.map((e) => [e.id, e]));

  // Every employee must get at least 1 OFF day in a 7-day week (max 6 work days)
  const maxWorkDaysWithGuaranteedOff = Math.max(1, weekDays.length - 1);
  const getRegularMaxDays = (emp: Employee) =>
    Math.min(
      emp.daysPerWeek ?? (emp.contractType === 'FT' ? 6 : 5),
      maxWorkDaysWithGuaranteedOff
    );

  // Keep shifts outside this week and all manual-locked shifts inside this week
  const preservedShifts = existingShifts.filter(
    (s) => !weekDateSet.has(s.date) || s.isManual
  );

  const manualDayKeys = new Set<string>();
  const empWorkDays = new Map<string, Set<string>>();
  const empWeeklyHours = new Map<string, number>();

  for (const emp of employees) {
    empWorkDays.set(emp.id, new Set());
    empWeeklyHours.set(emp.id, 0);
  }

  for (const s of preservedShifts) {
    if (!weekDateSet.has(s.date)) continue;
    manualDayKeys.add(`${s.employeeId}_${s.date}`);
    empWeeklyHours.set(
      s.employeeId,
      (empWeeklyHours.get(s.employeeId) ?? 0) + getShiftDurationHours(s)
    );
    if (s.role !== 'OFF') {
      empWorkDays.get(s.employeeId)?.add(s.date);
    }
  }

  // Non-manual generated work shifts keyed by `${employeeId}_${dateStr}`
  const aiWorkByCell = new Map<string, ShiftEntry[]>();
  const deferredAiSuggestions: AiShiftAssignment[] = [];
  const shortageNotesSet = new Set<string>();

  const getCellWorkShifts = (cellKey: string): ShiftEntry[] =>
    aiWorkByCell.get(cellKey) ?? [];

  const getCellTotalHours = (cellKey: string): number =>
    getCellWorkShifts(cellKey).reduce((sum, s) => sum + getShiftDurationHours(s), 0);

  const canTakeWorkOnDate = (
    empId: string,
    dateStr: string,
    maxAllowedDays: number
  ): boolean => {
    const workSet = empWorkDays.get(empId);
    if (workSet?.has(dateStr)) return true; // Extra non-overlapping slot on an existing workday keeps OFF count intact
    return (workSet?.size ?? 0) < maxAllowedDays;
  };

  const canAddSlotToCell = (cellKey: string, startTime: string, endTime: string): boolean => {
    if (manualDayKeys.has(cellKey)) return false;
    const current = getCellWorkShifts(cellKey);
    const addedHours = getShiftDurationHours({ role: 'Service', startTime, endTime });
    if (getCellTotalHours(cellKey) + addedHours > 12) return false;
    return !current.some((s) => slotsOverlap(s.startTime, s.endTime, startTime, endTime));
  };

  const pushShiftToCell = (
    empId: string,
    dateStr: string,
    shift: ShiftEntry
  ) => {
    const cellKey = `${empId}_${dateStr}`;
    const list = aiWorkByCell.get(cellKey);
    if (list) list.push(shift);
    else aiWorkByCell.set(cellKey, [shift]);

    empWorkDays.get(empId)?.add(dateStr);
    empWeeklyHours.set(
      empId,
      (empWeeklyHours.get(empId) ?? 0) + getShiftDurationHours(shift)
    );
  };

  // Pass 0: Accept valid AI-proposed assignments for registered-available staff
  // while strictly preserving at least 1 OFF day per employee.
  for (const raw of aiAssignments) {
    if (!raw || !raw.employeeId || !raw.date) continue;
    const resolvedDate = resolveWeekDateStr(raw.date, weekDays, weekDateSet);
    if (!resolvedDate) continue;

    const emp = empById.get(raw.employeeId);
    if (!emp) continue;

    const cellKey = `${emp.id}_${resolvedDate}`;
    if (manualDayKeys.has(cellKey)) continue;
    const normalizedRole = normalizeShiftRole(raw.role);
    if (!normalizedRole || normalizedRole === 'OFF') continue;

    const normStart = normalizeTimeHHMM(raw.startTime);
    const normEnd = normalizeTimeHHMM(raw.endTime);

    const avail = availability[cellKey];
    const regularMaxDays = getRegularMaxDays(emp);

    if (!avail || !avail.available || !canTakeWorkOnDate(emp.id, resolvedDate, regularMaxDays)) {
      deferredAiSuggestions.push({
        ...raw,
        date: resolvedDate,
        startTime: normStart || raw.startTime,
        endTime: normEnd || raw.endTime,
        role: normalizedRole,
      });
      continue;
    }

    const eligibleSlots = getEligibleStandardSlotsForEntry(avail);
    if (eligibleSlots.length === 0) {
      deferredAiSuggestions.push({
        ...raw,
        date: resolvedDate,
        startTime: normStart || raw.startTime,
        endTime: normEnd || raw.endTime,
        role: normalizedRole,
      });
      continue;
    }

    const chosenSlot =
      eligibleSlots.find(
        (slot) => slot.startTime === normStart && slot.endTime === normEnd
      ) ??
      eligibleSlots.find((slot) =>
        canAddSlotToCell(cellKey, slot.startTime, slot.endTime)
      );

    if (!chosenSlot || !canAddSlotToCell(cellKey, chosenSlot.startTime, chosenSlot.endTime)) {
      continue;
    }

    const isCrossRole = !emp.skills.includes(normalizedRole);
    const subLabel =
      normalizedRole === 'Cashier'
        ? raw.subLabel?.trim() || 'Cashier dining'
        : undefined;
    const note =
      raw.note?.trim() ||
      (isCrossRole ? 'Hỗ trợ chéo vị trí khi thiếu người' : undefined);

    if (isCrossRole) {
      shortageNotesSet.add(
        `${emp.name} hỗ trợ chéo vị trí ${ROLE_CONFIGS[normalizedRole].label}`
      );
    }

    pushShiftToCell(emp.id, resolvedDate, {
      id: createId('ai'),
      employeeId: emp.id,
      date: resolvedDate,
      role: normalizedRole,
      subLabel,
      startTime: chosenSlot.startTime,
      endTime: chosenSlot.endTime,
      isManual: false,
      isOverBudget: Boolean(raw.isOverBudget),
      note,
    });
  }

  // Helper to get role count on a day across manual + current AI shifts
  const getDayRoleCount = (dateStr: string, role: ShiftRole): number => {
    let count = 0;
    for (const s of preservedShifts) {
      if (s.date === dateStr && s.role === role) count++;
    }
    for (const list of aiWorkByCell.values()) {
      for (const s of list) {
        if (s.date === dateStr && s.role === role) count++;
      }
    }
    return count;
  };

  // Staggered rotating OFF day per employee (for staff without an explicit OFF day in weekDays)
  // Prevents Mon-Sat from consuming all staff workdays and leaving Sunday starved.
  const rotatingOffDateByEmp = new Map<string, string>();
  employees.forEach((emp, empIdx) => {
    if (weekDays.length === 0) return;
    const hasExplicitOff = weekDays.some((day) => {
      const cellKey = `${emp.id}_${day.dateStr}`;
      const avail = availability[cellKey];
      const hasManualOff = preservedShifts.some(
        (s) => s.employeeId === emp.id && s.date === day.dateStr && s.role === 'OFF'
      );
      return (
        hasManualOff ||
        (avail && !avail.available) ||
        doesNoteIndicateDayOff(emp.note, avail?.note, day)
      );
    });
    if (!hasExplicitOff) {
      // Pick the rotating day (preferring days where employee hasn't already been manually scheduled)
      for (let offset = 0; offset < weekDays.length; offset++) {
        const candidateDay = weekDays[(empIdx + offset) % weekDays.length];
        if (!manualDayKeys.has(`${emp.id}_${candidateDay.dateStr}`)) {
          rotatingOffDateByEmp.set(emp.id, candidateDay.dateStr);
          break;
        }
      }
    }
  });

  // Multi-Tier Zero-Gap Repair Pass per day:
  // Mandatory daily roles: 1 Shift leader, 1 Cashier, 1 Booking, 1 Host, 1 Service
  for (const day of weekDays) {
    for (const req of MANDATORY_DAILY_MINIMUMS) {
      while (getDayRoleCount(day.dateStr, req.role) < req.minCount) {
        let filled = false;

        // Tier 1: Free registered-available employee with matching skill and < regularMaxDays (preserving rotating OFF day)
        const exactCandidates = employees
          .filter((emp) => {
            if (rotatingOffDateByEmp.get(emp.id) === day.dateStr) return false;
            const cellKey = `${emp.id}_${day.dateStr}`;
            if (manualDayKeys.has(cellKey) || getCellWorkShifts(cellKey).length > 0) {
              return false;
            }
            const avail = availability[cellKey];
            if (!avail || !avail.available) return false;
            if (!canTakeWorkOnDate(emp.id, day.dateStr, getRegularMaxDays(emp))) {
              return false;
            }
            const slots = getEligibleStandardSlotsForEntry(avail);
            return slots.length > 0 && emp.skills.includes(req.role);
          })
          .sort((a, b) => {
            const aSlots = getEligibleStandardSlotsForEntry(availability[`${a.id}_${day.dateStr}`]);
            const bSlots = getEligibleStandardSlotsForEntry(availability[`${b.id}_${day.dateStr}`]);
            const aPref = aSlots.some((sl) => sl.preferredRole === req.role) ? 1 : 0;
            const bPref = bSlots.some((sl) => sl.preferredRole === req.role) ? 1 : 0;
            return (
              bPref - aPref ||
              (empWorkDays.get(a.id)?.size ?? 0) - (empWorkDays.get(b.id)?.size ?? 0) ||
              (empWeeklyHours.get(a.id) ?? 0) - (empWeeklyHours.get(b.id) ?? 0)
            );
          });

        if (exactCandidates.length > 0) {
          const chosenEmp = exactCandidates[0];
          const avail = availability[`${chosenEmp.id}_${day.dateStr}`];
          const slots = getEligibleStandardSlotsForEntry(avail);
          const bestSlot =
            slots.find((sl) => sl.preferredRole === req.role) ??
            [...slots].sort((a, b) => b.hours - a.hours)[0];

          pushShiftToCell(chosenEmp.id, day.dateStr, {
            id: createId('ai'),
            employeeId: chosenEmp.id,
            date: day.dateStr,
            role: req.role,
            subLabel: req.role === 'Cashier' ? 'Cashier dining' : undefined,
            startTime: bestSlot.startTime,
            endTime: bestSlot.endTime,
            isManual: false,
          });
          filled = true;
        }

        // Tier 1.5: Reassign a surplus non-manual shift today whose employee HAS req.role
        if (!filled) {
          for (const emp of employees) {
            const cellKey = `${emp.id}_${day.dateStr}`;
            const list = aiWorkByCell.get(cellKey);
            if (!list || list.length === 0 || !emp.skills.includes(req.role)) continue;

            const surplusIdx = list.findIndex((s) => {
              const minRequired = MANDATORY_MIN_MAP[s.role] ?? 0;
              return getDayRoleCount(day.dateStr, s.role) > minRequired;
            });

            if (surplusIdx >= 0) {
              list[surplusIdx] = {
                ...list[surplusIdx],
                role: req.role,
                subLabel: req.role === 'Cashier' ? 'Cashier dining' : undefined,
              };
              filled = true;
              break;
            }
          }
        }

        // Tier 2: Cross-skill cover from free registered-available employee (< regularMaxDays, preserving rotating OFF day)
        if (!filled) {
          const crossCandidates = employees
            .filter((emp) => {
              if (rotatingOffDateByEmp.get(emp.id) === day.dateStr) return false;
              const cellKey = `${emp.id}_${day.dateStr}`;
              if (manualDayKeys.has(cellKey) || getCellWorkShifts(cellKey).length > 0) {
                return false;
              }
              const avail = availability[cellKey];
              if (!avail || !avail.available) return false;
              if (!canTakeWorkOnDate(emp.id, day.dateStr, getRegularMaxDays(emp))) {
                return false;
              }
              return getEligibleStandardSlotsForEntry(avail).length > 0;
            })
            .sort(
              (a, b) =>
                getCrossSkillScore(b, req.role) - getCrossSkillScore(a, req.role) ||
                (empWorkDays.get(a.id)?.size ?? 0) - (empWorkDays.get(b.id)?.size ?? 0)
            );

          if (crossCandidates.length > 0) {
            const chosenEmp = crossCandidates[0];
            const avail = availability[`${chosenEmp.id}_${day.dateStr}`];
            const slots = getEligibleStandardSlotsForEntry(avail);
            const bestSlot = [...slots].sort((a, b) => b.hours - a.hours)[0];

            pushShiftToCell(chosenEmp.id, day.dateStr, {
              id: createId('ai'),
              employeeId: chosenEmp.id,
              date: day.dateStr,
              role: req.role,
              subLabel: req.role === 'Cashier' ? 'Cashier dining' : undefined,
              startTime: bestSlot.startTime,
              endTime: bestSlot.endTime,
              isManual: false,
              note: 'Hỗ trợ chéo vị trí khi thiếu người',
            });
            shortageNotesSet.add(
              `${day.dayShort} ${day.displayDate}: ${chosenEmp.name} hỗ trợ chéo ${req.label}`
            );
            filled = true;
          }
        }

        // Tier 2.5: Cross-reassign a surplus non-manual shift today even without exact skill
        if (!filled) {
          const surplusWorkers = employees
            .filter((emp) => {
              const list = aiWorkByCell.get(`${emp.id}_${day.dateStr}`);
              return (
                list &&
                list.some(
                  (s) => getDayRoleCount(day.dateStr, s.role) > (MANDATORY_MIN_MAP[s.role] ?? 0)
                )
              );
            })
            .sort(
              (a, b) =>
                getCrossSkillScore(b, req.role) - getCrossSkillScore(a, req.role)
            );

          if (surplusWorkers.length > 0) {
            const emp = surplusWorkers[0];
            const list = aiWorkByCell.get(`${emp.id}_${day.dateStr}`)!;
            const surplusIdx = list.findIndex(
              (s) => getDayRoleCount(day.dateStr, s.role) > (MANDATORY_MIN_MAP[s.role] ?? 0)
            );
            if (surplusIdx >= 0) {
              list[surplusIdx] = {
                ...list[surplusIdx],
                role: req.role,
                subLabel: req.role === 'Cashier' ? 'Cashier dining' : undefined,
                note: 'Điều phối chéo vị trí khi thiếu người',
              };
              shortageNotesSet.add(
                `${day.dayShort} ${day.displayDate}: Điều phối ${emp.name} sang ${req.label}`
              );
              filled = true;
            }
          }
        }

        // Tier 2.8: Use Gemini AI's deferred suggestion (e.g. for unregistered staff)
        // ONLY if employee still preserves >= 1 OFF day and is NOT marked explicit OFF
        if (!filled) {
          const matchingSuggestionIdx = deferredAiSuggestions.findIndex((s) => {
            if (s.date !== day.dateStr || s.role !== req.role) return false;
            const emp = empById.get(s.employeeId);
            if (!emp) return false;
            const cellKey = `${s.employeeId}_${s.date}`;
            const avail = availability[cellKey];
            if (avail && !avail.available) return false; // Respect explicit BẬN / OFF
            if (doesNoteIndicateDayOff(emp.note, avail?.note, day)) return false;
            if (!canTakeWorkOnDate(emp.id, s.date, maxWorkDaysWithGuaranteedOff)) return false;
            return !manualDayKeys.has(cellKey) && getCellWorkShifts(cellKey).length === 0;
          });

          if (matchingSuggestionIdx >= 0) {
            const suggestion = deferredAiSuggestions.splice(matchingSuggestionIdx, 1)[0];
            const emp = empById.get(suggestion.employeeId);
            const matchedSlot =
              STANDARD_SHIFT_SLOTS.find(
                (slot) =>
                  slot.startTime === suggestion.startTime &&
                  slot.endTime === suggestion.endTime
              ) ?? STANDARD_SHIFT_SLOTS[3]; // 06:00-14:00 fallback

            if (emp) {
              const isOver =
                (empWorkDays.get(emp.id)?.size ?? 0) >= getRegularMaxDays(emp);
              pushShiftToCell(emp.id, day.dateStr, {
                id: createId('ai'),
                employeeId: emp.id,
                date: day.dateStr,
                role: req.role,
                subLabel: req.role === 'Cashier' ? 'Cashier dining' : undefined,
                startTime: matchedSlot.startTime,
                endTime: matchedSlot.endTime,
                isManual: false,
                isOverBudget: isOver || Boolean(suggestion.isOverBudget),
                note: suggestion.note || (isOver ? 'Tăng cường hỗ trợ khi thiếu người' : undefined),
              });
              if (isOver) {
                shortageNotesSet.add(
                  `${day.dayShort} ${day.displayDate}: Tăng cường ${emp.name} (${req.label})`
                );
              }
              filled = true;
            }
          }
        }

        // Tier 3a: Split 06:00-14:00 into 2x4h OR add a second non-overlapping 4h slot on a worker ALREADY working today
        // (Does NOT reduce any employee's weekly OFF days)
        if (!filled) {
          for (const emp of employees) {
            const cellKey = `${emp.id}_${day.dateStr}`;
            if (manualDayKeys.has(cellKey)) continue;
            const currentList = getCellWorkShifts(cellKey);
            if (currentList.length === 0) continue;

            const avail = availability[cellKey];
            const eligibleSlots = avail && avail.available
              ? getEligibleStandardSlotsForEntry(avail)
              : STANDARD_SHIFT_SLOTS.filter((s) => s.hours === 4).map((s) => ({
                  ...s,
                  preferredRole: undefined,
                }));

            const extra4hSlot = eligibleSlots.find(
              (slot) =>
                slot.hours === 4 &&
                canAddSlotToCell(cellKey, slot.startTime, slot.endTime)
            );

            if (extra4hSlot) {
              pushShiftToCell(emp.id, day.dateStr, {
                id: createId('ai'),
                employeeId: emp.id,
                date: day.dateStr,
                role: req.role,
                subLabel: req.role === 'Cashier' ? 'Cashier dining' : undefined,
                startTime: extra4hSlot.startTime,
                endTime: extra4hSlot.endTime,
                isManual: false,
                isOverBudget: true,
                note: 'Kiêm thêm ca 4h khi thiếu người',
              });
              shortageNotesSet.add(
                `${day.dayShort} ${day.displayDate}: ${emp.name} kiêm thêm ca ${extra4hSlot.startTime}–${extra4hSlot.endTime} (${req.label})`
              );
              filled = true;
              break;
            }

            // Split a single 06:00-14:00 shift into 06:00-10:00 + 10:00-14:00
            if (
              currentList.length === 1 &&
              currentList[0].startTime === '06:00' &&
              currentList[0].endTime === '14:00'
            ) {
              const firstShift = currentList[0];
              currentList[0] = {
                ...firstShift,
                endTime: '10:00',
                note: 'Chia ca 4h khi thiếu người',
              };
              pushShiftToCell(emp.id, day.dateStr, {
                id: createId('ai'),
                employeeId: emp.id,
                date: day.dateStr,
                role: req.role,
                subLabel: req.role === 'Cashier' ? 'Cashier dining' : undefined,
                startTime: '10:00',
                endTime: '14:00',
                isManual: false,
                isOverBudget: true,
                note: 'Kiêm ca 4h khi thiếu người',
              });
              empWeeklyHours.set(
                emp.id,
                Math.max(0, (empWeeklyHours.get(emp.id) ?? 0) - 4)
              );
              shortageNotesSet.add(
                `${day.dayShort} ${day.displayDate}: Tách ca ${emp.name} (06–10h & 10–14h) để phủ ${req.label}`
              );
              filled = true;
              break;
            }
          }
        }

        // Tier 3b: Extra day beyond daysPerWeek for registered-available staff,
        // STILL strictly capped at maxWorkDaysWithGuaranteedOff so every person gets 1 OFF day!
        if (!filled) {
          const overtimeCandidates = employees
            .filter((emp) => {
              const cellKey = `${emp.id}_${day.dateStr}`;
              if (manualDayKeys.has(cellKey) || getCellWorkShifts(cellKey).length > 0) {
                return false;
              }
              if (!canTakeWorkOnDate(emp.id, day.dateStr, maxWorkDaysWithGuaranteedOff)) {
                return false;
              }
              const avail = availability[cellKey];
              if (!avail || !avail.available) return false;
              return getEligibleStandardSlotsForEntry(avail).length > 0;
            })
            .sort((a, b) => {
              const aOffNote = doesNoteIndicateDayOff(
                a.note,
                availability[`${a.id}_${day.dateStr}`]?.note,
                day
              )
                ? 1
                : 0;
              const bOffNote = doesNoteIndicateDayOff(
                b.note,
                availability[`${b.id}_${day.dateStr}`]?.note,
                day
              )
                ? 1
                : 0;
              return (
                aOffNote - bOffNote ||
                getCrossSkillScore(b, req.role) - getCrossSkillScore(a, req.role) ||
                (empWeeklyHours.get(a.id) ?? 0) - (empWeeklyHours.get(b.id) ?? 0)
              );
            });

          if (overtimeCandidates.length > 0) {
            const chosenEmp = overtimeCandidates[0];
            const avail = availability[`${chosenEmp.id}_${day.dateStr}`];
            const slots = getEligibleStandardSlotsForEntry(avail);
            const bestSlot = [...slots].sort((a, b) => b.hours - a.hours)[0];

            pushShiftToCell(chosenEmp.id, day.dateStr, {
              id: createId('ai'),
              employeeId: chosenEmp.id,
              date: day.dateStr,
              role: req.role,
              subLabel: req.role === 'Cashier' ? 'Cashier dining' : undefined,
              startTime: bestSlot.startTime,
              endTime: bestSlot.endTime,
              isManual: false,
              isOverBudget: true,
              note: 'Tăng cường thêm ngày khi thiếu người',
            });
            shortageNotesSet.add(
              `${day.dayShort} ${day.displayDate}: Tăng cường ${chosenEmp.name} thêm ngày (${req.label})`
            );
            filled = true;
          }
        }

        // Tier 4: Emergency backup coverage for unregistered staff (avoiding explicit OFF),
        // STILL strictly capped at maxWorkDaysWithGuaranteedOff so every person gets 1 OFF day!
        if (!filled) {
          const emergencyCandidates = employees
            .filter((emp) => {
              const cellKey = `${emp.id}_${day.dateStr}`;
              if (manualDayKeys.has(cellKey) || getCellWorkShifts(cellKey).length > 0) {
                return false;
              }
              if (!canTakeWorkOnDate(emp.id, day.dateStr, maxWorkDaysWithGuaranteedOff)) {
                return false;
              }
              const avail = availability[cellKey];
              // Do not overwrite an employee's explicit BẬN / OFF registration
              if (avail && !avail.available) return false;
              return true;
            })
            .sort((a, b) => {
              const aAvail = availability[`${a.id}_${day.dateStr}`];
              const bAvail = availability[`${b.id}_${day.dateStr}`];
              const aFixedNoteOff = doesNoteIndicateDayOff(a.note, aAvail?.note, day)
                ? 1
                : 0;
              const bFixedNoteOff = doesNoteIndicateDayOff(b.note, bAvail?.note, day)
                ? 1
                : 0;

              return (
                aFixedNoteOff - bFixedNoteOff ||
                (empWorkDays.get(a.id)?.size ?? 0) - (empWorkDays.get(b.id)?.size ?? 0) ||
                getCrossSkillScore(b, req.role) - getCrossSkillScore(a, req.role) ||
                (empWeeklyHours.get(a.id) ?? 0) - (empWeeklyHours.get(b.id) ?? 0)
              );
            });

          if (emergencyCandidates.length > 0) {
            const chosenEmp = emergencyCandidates[0];
            const morningCount = Array.from(aiWorkByCell.entries()).filter(
              ([k, list]) =>
                k.endsWith(`_${day.dateStr}`) &&
                list.some((s) => timeToMinutes(s.startTime) < 12 * 60)
            ).length;
            const chosenSlot =
              morningCount <= 2 ? STANDARD_SHIFT_SLOTS[3] : STANDARD_SHIFT_SLOTS[5]; // 06-14 or 14-22

            pushShiftToCell(chosenEmp.id, day.dateStr, {
              id: createId('ai'),
              employeeId: chosenEmp.id,
              date: day.dateStr,
              role: req.role,
              subLabel: req.role === 'Cashier' ? 'Cashier dining' : undefined,
              startTime: chosenSlot.startTime,
              endTime: chosenSlot.endTime,
              isManual: false,
              isOverBudget: (empWorkDays.get(chosenEmp.id)?.size ?? 0) >= getRegularMaxDays(chosenEmp),
              note: 'Điều động hỗ trợ khi chưa đăng ký lịch',
            });
            shortageNotesSet.add(
              `${day.dayShort} ${day.displayDate}: Điều động ${chosenEmp.name} hỗ trợ ${req.label}`
            );
            filled = true;
          }
        }

        if (!filled) break;
      }
    }
  }

  // Surplus-Day Rebalance & Post-Rebalance Split Pass:
  // If any day still misses a mandatory role (e.g. because Gemini AI's Pass 0 created a surplus shift on an earlier day),
  // 1) split any eligible 06:00-14:00 or add a 4h slot on gapDay;
  // 2) move a non-manual surplus shift from an over-staffed day to gapDay;
  // 3) or split a coworker's 06:00-14:00 on another day to free a worker for gapDay.
  for (const gapDay of weekDays) {
    for (const req of MANDATORY_DAILY_MINIMUMS) {
      while (getDayRoleCount(gapDay.dateStr, req.role) < req.minCount) {
        let rebalanced = false;
        const gapDateKey = gapDay.dateStr;

        // Step R1: Try extra 4h slot or splitting 06:00-14:00 among staff already working gapDay
        for (const emp of employees) {
          const gapCellKey = `${emp.id}_${gapDateKey}`;
          if (manualDayKeys.has(gapCellKey)) continue;
          const currentList = getCellWorkShifts(gapCellKey);
          if (currentList.length === 0) continue;

          if (
            currentList.length === 1 &&
            currentList[0].startTime === '06:00' &&
            currentList[0].endTime === '14:00'
          ) {
            const firstShift = currentList[0];
            currentList[0] = {
              ...firstShift,
              endTime: '10:00',
              note: 'Chia ca 4h khi thiếu người',
            };
            pushShiftToCell(emp.id, gapDateKey, {
              id: createId('ai'),
              employeeId: emp.id,
              date: gapDateKey,
              role: req.role,
              subLabel: req.role === 'Cashier' ? 'Cashier dining' : undefined,
              startTime: '10:00',
              endTime: '14:00',
              isManual: false,
              isOverBudget: true,
              note: 'Kiêm ca 4h khi thiếu người',
            });
            empWeeklyHours.set(
              emp.id,
              Math.max(0, (empWeeklyHours.get(emp.id) ?? 0) - 4)
            );
            rebalanced = true;
            break;
          }
        }
        if (rebalanced) continue;

        const candidates = employees
          .filter((emp) => {
            const gapCellKey = `${emp.id}_${gapDateKey}`;
            if (manualDayKeys.has(gapCellKey) || getCellWorkShifts(gapCellKey).length > 0) {
              return false;
            }
            const gapAvail = availability[gapCellKey];
            if (gapAvail && !gapAvail.available) return false;
            return true;
          })
          .sort(
            (a, b) =>
              getCrossSkillScore(b, req.role) - getCrossSkillScore(a, req.role)
          );

        for (const emp of candidates) {
          const gapAvail = availability[`${emp.id}_${gapDateKey}`];
          if (doesNoteIndicateDayOff(emp.note, gapAvail?.note, gapDay)) continue;

          // Step R2: Find another day where this employee has a single non-manual SURPLUS shift
          for (const otherDay of weekDays) {
            if (otherDay.dateStr === gapDateKey) continue;
            const otherCellKey = `${emp.id}_${otherDay.dateStr}`;
            if (manualDayKeys.has(otherCellKey)) continue;
            const otherList = aiWorkByCell.get(otherCellKey);
            if (!otherList || otherList.length !== 1) continue;
            const surplusShift = otherList[0];
            if (getDayRoleCount(otherDay.dateStr, surplusShift.role) <= (MANDATORY_MIN_MAP[surplusShift.role] ?? 0)) {
              continue;
            }

            aiWorkByCell.delete(otherCellKey);
            empWorkDays.get(emp.id)?.delete(otherDay.dateStr);
            empWeeklyHours.set(
              emp.id,
              Math.max(0, (empWeeklyHours.get(emp.id) ?? 0) - getShiftDurationHours(surplusShift))
            );

            const gapSlots = getEligibleStandardSlotsForEntry(gapAvail);
            const chosenSlot =
              gapSlots.length > 0
                ? [...gapSlots].sort((a, b) => b.hours - a.hours)[0]
                : STANDARD_SHIFT_SLOTS[3];

            pushShiftToCell(emp.id, gapDateKey, {
              id: createId('ai'),
              employeeId: emp.id,
              date: gapDateKey,
              role: req.role,
              subLabel: req.role === 'Cashier' ? 'Cashier dining' : undefined,
              startTime: chosenSlot.startTime,
              endTime: chosenSlot.endTime,
              isManual: false,
              note: emp.skills.includes(req.role)
                ? 'Điều chỉnh ngày nghỉ luân phiên để đủ định biên'
                : 'Điều chỉnh ngày nghỉ & hỗ trợ chéo vị trí',
            });
            rebalanced = true;
            break;
          }
          if (rebalanced) break;

          // Step R3: If no surplus role exists on otherDay, have a coworker on otherDay split 06-14 into 2x4h
          // so `emp` can be freed from otherDay to cover gapDay!
          for (const otherDay of weekDays) {
            if (otherDay.dateStr === gapDateKey) continue;
            const otherCellKey = `${emp.id}_${otherDay.dateStr}`;
            if (manualDayKeys.has(otherCellKey)) continue;
            const otherList = aiWorkByCell.get(otherCellKey);
            if (!otherList || otherList.length !== 1) continue;
            const shiftToCover = otherList[0];

            const coverWorker = employees.find((coworker) => {
              if (coworker.id === emp.id) return false;
              const cwKey = `${coworker.id}_${otherDay.dateStr}`;
              if (manualDayKeys.has(cwKey)) return false;
              const cwList = aiWorkByCell.get(cwKey);
              return (
                cwList &&
                cwList.length === 1 &&
                cwList[0].startTime === '06:00' &&
                cwList[0].endTime === '14:00'
              );
            });

            if (!coverWorker) continue;
            const cwKey = `${coverWorker.id}_${otherDay.dateStr}`;
            const cwList = aiWorkByCell.get(cwKey)!;
            cwList[0] = {
              ...cwList[0],
              endTime: '10:00',
              note: 'Chia ca 4h để luân phiên ngày nghỉ',
            };
            pushShiftToCell(coverWorker.id, otherDay.dateStr, {
              id: createId('ai'),
              employeeId: coverWorker.id,
              date: otherDay.dateStr,
              role: shiftToCover.role,
              subLabel: shiftToCover.role === 'Cashier' ? 'Cashier dining' : undefined,
              startTime: '10:00',
              endTime: '14:00',
              isManual: false,
              isOverBudget: true,
              note: 'Kiêm ca 4h để luân phiên ngày nghỉ',
            });
            empWeeklyHours.set(
              coverWorker.id,
              Math.max(0, (empWeeklyHours.get(coverWorker.id) ?? 0) - 4)
            );

            aiWorkByCell.delete(otherCellKey);
            empWorkDays.get(emp.id)?.delete(otherDay.dateStr);
            empWeeklyHours.set(
              emp.id,
              Math.max(0, (empWeeklyHours.get(emp.id) ?? 0) - getShiftDurationHours(shiftToCover))
            );

            const gapSlots = getEligibleStandardSlotsForEntry(gapAvail);
            const chosenSlot =
              gapSlots.length > 0
                ? [...gapSlots].sort((a, b) => b.hours - a.hours)[0]
                : STANDARD_SHIFT_SLOTS[3];

            pushShiftToCell(emp.id, gapDateKey, {
              id: createId('ai'),
              employeeId: emp.id,
              date: gapDateKey,
              role: req.role,
              subLabel: req.role === 'Cashier' ? 'Cashier dining' : undefined,
              startTime: chosenSlot.startTime,
              endTime: chosenSlot.endTime,
              isManual: false,
              note: 'Điều chỉnh ngày nghỉ luân phiên để đủ định biên',
            });
            rebalanced = true;
            break;
          }
          if (rebalanced) break;
        }

        if (!rebalanced) break;
      }
    }
  }

  // Phase B: Fill remaining registered-available employees up to regularMaxDays (always preserving >= 1 OFF day)
  // Running this AFTER Phase A across all 7 days guarantees extra shifts on Mon-Fri never starve Sat/Sun coverage.
  for (const day of weekDays) {
    const dayEvents = events.filter((e) => e.date === day.dateStr);
    const preferService = dayEvents.length > 0;

    for (const emp of employees) {
      const cellKey = `${emp.id}_${day.dateStr}`;
      if (manualDayKeys.has(cellKey) || getCellWorkShifts(cellKey).length > 0) continue;
      const avail = availability[cellKey];
      if (!avail || !avail.available) continue;
      if (!canTakeWorkOnDate(emp.id, day.dateStr, getRegularMaxDays(emp))) continue;

      const slots = getEligibleStandardSlotsForEntry(avail);
      if (slots.length === 0) continue;

      const allowedSkills = emp.skills.filter((r) => r !== 'OFF');
      const bestSlot = [...slots].sort((a, b) => b.hours - a.hours)[0];

      let chosenRole: ShiftRole =
        bestSlot.preferredRole && isValidWorkRole(bestSlot.preferredRole)
          ? bestSlot.preferredRole
          : allowedSkills[0] ?? 'Service';

      if (!bestSlot.preferredRole) {
        if (preferService && allowedSkills.includes('Service')) {
          chosenRole = 'Service';
        } else if (
          allowedSkills.includes('Service') &&
          getDayRoleCount(day.dateStr, 'Service') < 3
        ) {
          chosenRole = 'Service';
        }
      }

      pushShiftToCell(emp.id, day.dateStr, {
        id: createId('ai'),
        employeeId: emp.id,
        date: day.dateStr,
        role: chosenRole,
        subLabel: chosenRole === 'Cashier' ? 'Cashier dining' : undefined,
        startTime: bestSlot.startTime,
        endTime: bestSlot.endTime,
        isManual: false,
      });
    }
  }

  // Generate explicit OFF entries for unlocked days with no work shift
  // Guaranteeing each employee has at least 1 OFF day per week
  const generatedShifts: ShiftEntry[] = [];
  for (const list of aiWorkByCell.values()) {
    generatedShifts.push(...list);
  }

  for (const day of weekDays) {
    for (const emp of employees) {
      const cellKey = `${emp.id}_${day.dateStr}`;
      if (manualDayKeys.has(cellKey) || getCellWorkShifts(cellKey).length > 0) continue;
      generatedShifts.push({
        id: createId('auto_off'),
        employeeId: emp.id,
        date: day.dateStr,
        role: 'OFF',
        startTime: '00:00',
        endTime: '00:00',
        isManual: false,
      });
    }
  }

  const finalShifts = [...preservedShifts, ...generatedShifts];
  const dailyGaps = analyzeDailyCoverage(weekDays, finalShifts);

  return {
    shifts: finalShifts,
    dailyGaps,
    shortageNotes: Array.from(shortageNotesSet),
  };
}
