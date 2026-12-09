import type {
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
  { role: 'Host', minCount: 2, label: 'Host' },
  { role: 'Server', minCount: 1, label: 'Server' },
];

const MANDATORY_MIN_MAP: Partial<Record<ShiftRole, number>> = {
  'Shift leader': 1,
  Cashier: 1,
  Booking: 1,
  Host: 2,
  Server: 1,
};

const ROLE_CROSS_COVER_FALLBACKS: Record<ShiftRole, ShiftRole[]> = {
  'Shift leader': ['Booking', 'Cashier', 'Training', 'Host', 'Server', 'BKT shipper'],
  Cashier: ['Shift leader', 'Host', 'Booking', 'Server', 'Training'],
  Booking: ['Shift leader', 'BKT shipper', 'Training', 'Host', 'Cashier', 'Server'],
  Host: ['Server', 'Booking', 'Cashier', 'Dọn bàn', 'Shift leader'],
  Server: ['Dọn bàn', 'Host', 'Cashier', 'Booking', 'BKT shipper', 'Training', 'Shift leader'],
  'Dọn bàn': ['Server', 'Host', 'BKT shipper'],
  'BKT shipper': ['Booking', 'Dọn bàn', 'Server'],
  Training: ['Shift leader', 'Booking', 'Server'],
  OFF: [],
};

function isValidWorkRole(role: string): role is ShiftRole {
  return role in ROLE_CONFIGS && role !== 'OFF';
}

function findMatchingStandardSlots(availStartMin: number, availEndMin: number) {
  return STANDARD_SHIFT_SLOTS.filter((slot) => {
    const sStart = timeToMinutes(slot.startTime);
    const sEnd = timeToMinutes(slot.endTime);
    return availStartMin <= sStart && availEndMin >= sEnd;
  });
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
 * Reconciles AI-generated shift assignments with strict restaurant rules
 * and intelligent multi-tier shortage handling ("tự biết sắp xếp khi thiếu người"):
 * - Preserves all `isManual` locked shifts untouched.
 * - Strictly enforces only the 6 standard working hour slots.
 * - Tier 1: Honors each employee's registered availability, skills, and `daysPerWeek`.
 * - Tier 2: Cross-covers missing specialist roles with available staff of closest affinity.
 * - Tier 3a: Splits/adds non-overlapping 4h standard shifts (<=12h/day) when headcount is short.
 * - Tier 3b: Calls in available staff beyond `daysPerWeek` (`isOverBudget: true`).
 * - Tier 4: Emergency backup coverage if critical daily minimums remain unfilled.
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

  // Non-manual generated work shifts keyed by `${employeeId}_${dateStr}` (supports split 4h shifts)
  const aiWorkByCell = new Map<string, ShiftEntry[]>();
  const deferredAiSuggestions: AiShiftAssignment[] = [];
  const shortageNotesSet = new Set<string>();

  const getCellWorkShifts = (cellKey: string): ShiftEntry[] =>
    aiWorkByCell.get(cellKey) ?? [];

  const getCellTotalHours = (cellKey: string): number =>
    getCellWorkShifts(cellKey).reduce((sum, s) => sum + getShiftDurationHours(s), 0);

  const canAddSlotToCell = (cellKey: string, startTime: string, endTime: string): boolean => {
    if (manualDayKeys.has(cellKey)) return false;
    const current = getCellWorkShifts(cellKey);
    const addedHours = getShiftDurationHours({ role: 'Server', startTime, endTime });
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

  // Pass 0: Accept valid AI-proposed assignments (preserving cross-role coverage if needed)
  for (const raw of aiAssignments) {
    if (!raw || !raw.employeeId || !raw.date) continue;
    if (!weekDateSet.has(raw.date)) continue;

    const emp = empById.get(raw.employeeId);
    if (!emp) continue;

    const cellKey = `${emp.id}_${raw.date}`;
    if (manualDayKeys.has(cellKey)) continue;
    if (!isValidWorkRole(raw.role)) continue;

    const avail = availability[cellKey];
    const maxDays = emp.daysPerWeek ?? (emp.contractType === 'FT' ? 6 : 5);
    const workSet = empWorkDays.get(emp.id);
    const alreadyWorkingThisDay = getCellWorkShifts(cellKey).length > 0;

    if (!avail || !avail.available || (!alreadyWorkingThisDay && workSet && workSet.size >= maxDays)) {
      deferredAiSuggestions.push(raw);
      continue;
    }

    const eligibleSlots = findMatchingStandardSlots(
      timeToMinutes(avail.startTime),
      timeToMinutes(avail.endTime)
    );
    if (eligibleSlots.length === 0) {
      deferredAiSuggestions.push(raw);
      continue;
    }

    const chosenSlot =
      eligibleSlots.find(
        (slot) => slot.startTime === raw.startTime && slot.endTime === raw.endTime
      ) ??
      eligibleSlots.find((slot) =>
        canAddSlotToCell(cellKey, slot.startTime, slot.endTime)
      );

    if (!chosenSlot || !canAddSlotToCell(cellKey, chosenSlot.startTime, chosenSlot.endTime)) {
      continue;
    }

    const isCrossRole = !emp.skills.includes(raw.role);
    const subLabel =
      raw.role === 'Cashier'
        ? raw.subLabel || 'Cashier dining'
        : raw.subLabel || undefined;
    const note =
      raw.note?.trim() ||
      (isCrossRole ? 'Hỗ trợ chéo vị trí khi thiếu người' : undefined);

    if (isCrossRole) {
      shortageNotesSet.add(
        `${emp.name} hỗ trợ chéo vị trí ${ROLE_CONFIGS[raw.role].label}`
      );
    }

    pushShiftToCell(emp.id, raw.date, {
      id: createId('ai'),
      employeeId: emp.id,
      date: raw.date,
      role: raw.role,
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

  // Multi-Tier Zero-Gap Repair Pass per day:
  // Mandatory daily roles: 1 Shift leader, 1 Cashier, 1 Booking, 2 Host, 1 Server
  for (const day of weekDays) {
    for (const req of MANDATORY_DAILY_MINIMUMS) {
      while (getDayRoleCount(day.dateStr, req.role) < req.minCount) {
        let filled = false;

        // Tier 1: Free available employee with matching skill and < daysPerWeek
        const exactCandidates = employees
          .filter((emp) => {
            const cellKey = `${emp.id}_${day.dateStr}`;
            if (manualDayKeys.has(cellKey) || getCellWorkShifts(cellKey).length > 0) {
              return false;
            }
            const avail = availability[cellKey];
            if (!avail || !avail.available) return false;
            const maxDays = emp.daysPerWeek ?? (emp.contractType === 'FT' ? 6 : 5);
            const workSet = empWorkDays.get(emp.id);
            if (workSet && workSet.size >= maxDays) return false;
            const slots = findMatchingStandardSlots(
              timeToMinutes(avail.startTime),
              timeToMinutes(avail.endTime)
            );
            return slots.length > 0 && emp.skills.includes(req.role);
          })
          .sort(
            (a, b) =>
              (empWorkDays.get(a.id)?.size ?? 0) - (empWorkDays.get(b.id)?.size ?? 0) ||
              (empWeeklyHours.get(a.id) ?? 0) - (empWeeklyHours.get(b.id) ?? 0)
          );

        if (exactCandidates.length > 0) {
          const chosenEmp = exactCandidates[0];
          const avail = availability[`${chosenEmp.id}_${day.dateStr}`];
          const slots = findMatchingStandardSlots(
            timeToMinutes(avail.startTime),
            timeToMinutes(avail.endTime)
          );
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

        // Tier 2: Cross-skill cover from free available employee (< daysPerWeek)
        if (!filled) {
          const crossCandidates = employees
            .filter((emp) => {
              const cellKey = `${emp.id}_${day.dateStr}`;
              if (manualDayKeys.has(cellKey) || getCellWorkShifts(cellKey).length > 0) {
                return false;
              }
              const avail = availability[cellKey];
              if (!avail || !avail.available) return false;
              const maxDays = emp.daysPerWeek ?? (emp.contractType === 'FT' ? 6 : 5);
              const workSet = empWorkDays.get(emp.id);
              if (workSet && workSet.size >= maxDays) return false;
              const slots = findMatchingStandardSlots(
                timeToMinutes(avail.startTime),
                timeToMinutes(avail.endTime)
              );
              return slots.length > 0;
            })
            .sort(
              (a, b) =>
                getCrossSkillScore(b, req.role) - getCrossSkillScore(a, req.role) ||
                (empWorkDays.get(a.id)?.size ?? 0) - (empWorkDays.get(b.id)?.size ?? 0)
            );

          if (crossCandidates.length > 0) {
            const chosenEmp = crossCandidates[0];
            const avail = availability[`${chosenEmp.id}_${day.dateStr}`];
            const slots = findMatchingStandardSlots(
              timeToMinutes(avail.startTime),
              timeToMinutes(avail.endTime)
            );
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

        // Tier 2.8: Use Gemini AI's deferred shortage suggestion for this role & day if available
        if (!filled) {
          const matchingSuggestionIdx = deferredAiSuggestions.findIndex((s) => {
            if (s.date !== day.dateStr || s.role !== req.role) return false;
            const cellKey = `${s.employeeId}_${s.date}`;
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
              pushShiftToCell(emp.id, day.dateStr, {
                id: createId('ai'),
                employeeId: emp.id,
                date: day.dateStr,
                role: req.role,
                subLabel: req.role === 'Cashier' ? 'Cashier dining' : undefined,
                startTime: matchedSlot.startTime,
                endTime: matchedSlot.endTime,
                isManual: false,
                isOverBudget: true,
                note: suggestion.note || 'Tăng cường hỗ trợ khi thiếu người',
              });
              shortageNotesSet.add(
                `${day.dayShort} ${day.displayDate}: Tăng cường ${emp.name} (${req.label})`
              );
              filled = true;
            }
          }
        }

        // Tier 3a: Split 06:00-14:00 into 2x4h OR add a second non-overlapping 4h slot on available worker
        if (!filled) {
          for (const emp of employees) {
            const cellKey = `${emp.id}_${day.dateStr}`;
            if (manualDayKeys.has(cellKey)) continue;
            const avail = availability[cellKey];
            if (!avail || !avail.available) continue;

            const currentList = getCellWorkShifts(cellKey);
            if (currentList.length === 0) continue;

            const slots = findMatchingStandardSlots(
              timeToMinutes(avail.startTime),
              timeToMinutes(avail.endTime)
            );
            const extra4hSlot = slots.find(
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

            // Can we split a single 06:00-14:00 shift into 06:00-10:00 + 10:00-14:00?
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
              // Adjust weekly hours (8h -> 4h + 4h = 8h, pushShiftToCell added +4h so subtract 4h from split)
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

        // Tier 3b: Extra day beyond daysPerWeek for an employee marked available on this day
        if (!filled) {
          const overtimeCandidates = employees
            .filter((emp) => {
              const cellKey = `${emp.id}_${day.dateStr}`;
              if (manualDayKeys.has(cellKey) || getCellWorkShifts(cellKey).length > 0) {
                return false;
              }
              const avail = availability[cellKey];
              if (!avail || !avail.available) return false;
              const slots = findMatchingStandardSlots(
                timeToMinutes(avail.startTime),
                timeToMinutes(avail.endTime)
              );
              return slots.length > 0;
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
            const slots = findMatchingStandardSlots(
              timeToMinutes(avail.startTime),
              timeToMinutes(avail.endTime)
            );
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

        // Tier 4: Emergency backup coverage if day still lacks critical staff
        if (!filled) {
          const emergencyCandidates = employees
            .filter((emp) => {
              const cellKey = `${emp.id}_${day.dateStr}`;
              return !manualDayKeys.has(cellKey) && getCellWorkShifts(cellKey).length === 0;
            })
            .sort((a, b) => {
              const aAvail = availability[`${a.id}_${day.dateStr}`];
              const bAvail = availability[`${b.id}_${day.dateStr}`];
              // Prefer unregistered (undefined) over explicit OFF
              const aExplicitOff = aAvail && !aAvail.available ? 1 : 0;
              const bExplicitOff = bAvail && !bAvail.available ? 1 : 0;
              const aFixedNoteOff = doesNoteIndicateDayOff(a.note, aAvail?.note, day)
                ? 1
                : 0;
              const bFixedNoteOff = doesNoteIndicateDayOff(b.note, bAvail?.note, day)
                ? 1
                : 0;

              return (
                aFixedNoteOff - bFixedNoteOff ||
                aExplicitOff - bExplicitOff ||
                getCrossSkillScore(b, req.role) - getCrossSkillScore(a, req.role) ||
                (empWeeklyHours.get(a.id) ?? 0) - (empWeeklyHours.get(b.id) ?? 0)
              );
            });

          if (emergencyCandidates.length > 0) {
            const chosenEmp = emergencyCandidates[0];
            // Pick balanced 8h shift (06:00-14:00 or 14:00-22:00 based on existing day coverage)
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
              isOverBudget: true,
              note: 'Điều động hỗ trợ khẩn cấp khi thiếu người',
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

    // Fill remaining available employees up to their daysPerWeek as Server / primary skill
    const dayEvents = events.filter((e) => e.date === day.dateStr);
    const preferServer = dayEvents.length > 0;

    for (const emp of employees) {
      const cellKey = `${emp.id}_${day.dateStr}`;
      if (manualDayKeys.has(cellKey) || getCellWorkShifts(cellKey).length > 0) continue;
      const avail = availability[cellKey];
      if (!avail || !avail.available) continue;
      const maxDays = emp.daysPerWeek ?? (emp.contractType === 'FT' ? 6 : 5);
      const workSet = empWorkDays.get(emp.id);
      if (workSet && workSet.size >= maxDays) continue;

      const slots = findMatchingStandardSlots(
        timeToMinutes(avail.startTime),
        timeToMinutes(avail.endTime)
      );
      if (slots.length === 0) continue;

      const allowedSkills = emp.skills.filter((r) => r !== 'OFF');
      if (allowedSkills.length === 0) continue;

      let chosenRole: ShiftRole = allowedSkills[0];
      if (preferServer && allowedSkills.includes('Server')) {
        chosenRole = 'Server';
      } else if (
        allowedSkills.includes('Server') &&
        getDayRoleCount(day.dateStr, 'Server') < 3
      ) {
        chosenRole = 'Server';
      }

      const bestSlot = [...slots].sort((a, b) => b.hours - a.hours)[0];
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
