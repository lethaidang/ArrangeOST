import type {
  AvailabilityMap,
  DayColumn,
  DayEvent,
  Employee,
  ShiftEntry,
  ShiftRole,
} from '../types/schedule';
import {
  STANDARD_SHIFT_SLOTS,
  createId,
  getShiftDurationHours,
  timeToMinutes,
} from './shiftUtils';

export interface ScheduleStats {
  budgetHours: number;
  eventDaysCount: number;
  scheduledHours: number;
  coveragePercent: number;
  manualLockedCount: number;
}

export function computeWeekStats(
  days: DayColumn[],
  shifts: ShiftEntry[],
  events: DayEvent[]
): ScheduleStats {
  const weekDateSet = new Set(days.map((d) => d.dateStr));
  const eventDates = new Set(
    events.filter((e) => weekDateSet.has(e.date)).map((e) => e.date)
  );
  const eventDaysCount = eventDates.size;

  // Baseline 56h/day (7 positions * 8h) + 11h additional coverage per event day
  const budgetHours = days.length * 56 + eventDaysCount * 11;

  const weekShifts = shifts.filter((s) => weekDateSet.has(s.date));
  const scheduledHours = weekShifts.reduce(
    (sum, s) => sum + getShiftDurationHours(s),
    0
  );
  const manualLockedCount = weekShifts.filter((s) => s.isManual).length;
  const coveragePercent =
    budgetHours > 0 ? Math.min(100, Math.round((scheduledHours / budgetHours) * 100)) : 0;

  return {
    budgetHours,
    eventDaysCount,
    scheduledHours,
    coveragePercent,
    manualLockedCount,
  };
}

interface DemandTemplate {
  role: ShiftRole;
  subLabel?: string;
  startTime: string;
  endTime: string;
  startMin: number;
  endMin: number;
}

const DAILY_DEMAND_TEMPLATES: DemandTemplate[] = [
  { role: 'Shift leader', startTime: '06:00', endTime: '14:00', startMin: 6 * 60, endMin: 14 * 60 },
  { role: 'Shift leader', startTime: '14:00', endTime: '22:00', startMin: 14 * 60, endMin: 22 * 60 },
  { role: 'Cashier', subLabel: 'Cashier dining', startTime: '06:00', endTime: '14:00', startMin: 6 * 60, endMin: 14 * 60 },
  { role: 'Cashier', subLabel: 'Cashier dining', startTime: '14:00', endTime: '22:00', startMin: 14 * 60, endMin: 22 * 60 },
  { role: 'Host', startTime: '06:00', endTime: '14:00', startMin: 6 * 60, endMin: 14 * 60 },
  { role: 'Host', startTime: '14:00', endTime: '22:00', startMin: 14 * 60, endMin: 22 * 60 },
  { role: 'Booking', startTime: '10:00', endTime: '18:00', startMin: 10 * 60, endMin: 18 * 60 },
  { role: 'Server', startTime: '10:00', endTime: '18:00', startMin: 10 * 60, endMin: 18 * 60 },
  { role: 'Server', startTime: '14:00', endTime: '22:00', startMin: 14 * 60, endMin: 22 * 60 },
  { role: 'Server', startTime: '18:00', endTime: '22:00', startMin: 18 * 60, endMin: 22 * 60 },
  { role: 'Host', startTime: '18:00', endTime: '22:00', startMin: 18 * 60, endMin: 22 * 60 },
  { role: 'Server', startTime: '06:00', endTime: '10:00', startMin: 6 * 60, endMin: 10 * 60 },
  { role: 'Cashier', subLabel: 'Cashier dining', startTime: '10:00', endTime: '14:00', startMin: 10 * 60, endMin: 14 * 60 },
  { role: 'Dọn bàn', startTime: '10:00', endTime: '14:00', startMin: 10 * 60, endMin: 14 * 60 },
  { role: 'BKT shipper', startTime: '10:00', endTime: '18:00', startMin: 10 * 60, endMin: 18 * 60 },
];

/**
 * Fixed-Slot FOH Auto-Scheduling Algorithm:
 * - Preserves all manual shifts (`isManual === true`) untouched.
 * - ONLY schedules working shifts from the 6 allowed time frames:
 *   06:00–10:00, 10:00–14:00, 18:00–22:00, 06:00–14:00, 10:00–18:00, 14:00–22:00.
 * - Matches employee availability windows (`Đăng ký rảnh`), skills (`Hồ sơ nhân sự`),
 *   and event/extra shift windows (`+ SK`).
 */
export function runAutoSchedule(params: {
  employees: Employee[];
  weekDays: DayColumn[];
  existingShifts: ShiftEntry[];
  availability: AvailabilityMap;
  events: DayEvent[];
}): ShiftEntry[] {
  const { employees, weekDays, existingShifts, availability, events } = params;
  const weekDateSet = new Set(weekDays.map((d) => d.dateStr));

  // Keep shifts outside this week and all manual-locked shifts inside this week
  const preservedShifts = existingShifts.filter(
    (s) => !weekDateSet.has(s.date) || s.isManual
  );

  // Track hours and unique work dates already scheduled per employee in this week
  const empWeeklyHours = new Map<string, number>();
  const empWorkDays = new Map<string, Set<string>>();
  for (const emp of employees) {
    empWeeklyHours.set(emp.id, 0);
    empWorkDays.set(emp.id, new Set<string>());
  }
  for (const s of preservedShifts) {
    if (!weekDateSet.has(s.date)) continue;
    empWeeklyHours.set(
      s.employeeId,
      (empWeeklyHours.get(s.employeeId) ?? 0) + getShiftDurationHours(s)
    );
    if (s.role !== 'OFF') {
      const workSet = empWorkDays.get(s.employeeId);
      if (workSet) workSet.add(s.date);
    }
  }

  // Track which employee-days already have a manual shift
  const manualDayKeys = new Set<string>();
  for (const s of preservedShifts) {
    if (!weekDateSet.has(s.date)) continue;
    manualDayKeys.add(`${s.employeeId}_${s.date}`);
  }

  // Track which role slots are already filled per day by manual shifts
  const roleCountByDay = new Map<string, Map<ShiftRole, number>>();
  for (const day of weekDays) {
    roleCountByDay.set(day.dateStr, new Map());
  }
  for (const s of preservedShifts) {
    if (!weekDateSet.has(s.date) || s.role === 'OFF') continue;
    const counts = roleCountByDay.get(s.date);
    if (counts) {
      counts.set(s.role, (counts.get(s.role) ?? 0) + 1);
    }
  }

  const generatedShifts: ShiftEntry[] = [];

  for (const day of weekDays) {
    const dayEvents = events.filter((e) => e.date === day.dateStr);
    const dayCounts = roleCountByDay.get(day.dateStr) ?? new Map<ShiftRole, number>();

    // Build ordered demand list using ONLY standard shift slots
    const demands: DemandTemplate[] = [...DAILY_DEMAND_TEMPLATES];
    for (const ev of dayEvents) {
      const evStart = timeToMinutes(ev.startTime);
      const evEnd = timeToMinutes(ev.endTime);

      // Find standard slots that match or overlap the event window
      for (const slot of STANDARD_SHIFT_SLOTS) {
        const sStart = timeToMinutes(slot.startTime);
        const sEnd = timeToMinutes(slot.endTime);
        if (sStart < evEnd && evStart < sEnd) {
          demands.unshift({
            role: 'Server',
            startTime: slot.startTime,
            endTime: slot.endTime,
            startMin: sStart,
            endMin: sEnd,
          });
          demands.unshift({
            role: 'Host',
            startTime: slot.startTime,
            endTime: slot.endTime,
            startMin: sStart,
            endMin: sEnd,
          });
        }
      }
    }

    for (const emp of employees) {
      const cellKey = `${emp.id}_${day.dateStr}`;
      if (manualDayKeys.has(cellKey)) continue;

      const avail = availability[cellKey];
      if (!avail || !avail.available) {
        generatedShifts.push({
          id: createId('auto_off'),
          employeeId: emp.id,
          date: day.dateStr,
          role: 'OFF',
          startTime: '00:00',
          endTime: '00:00',
          isManual: false,
        });
        continue;
      }

      const currentWeekly = empWeeklyHours.get(emp.id) ?? 0;
      const currentWorkDays = empWorkDays.get(emp.id)?.size ?? 0;
      const maxDaysPerWeek = emp.daysPerWeek ?? (emp.contractType === 'FT' ? 6 : 5);
      const remainingBudget = emp.targetHours - currentWeekly;
      if (currentWorkDays >= maxDaysPerWeek || remainingBudget < 4) {
        generatedShifts.push({
          id: createId('auto_off'),
          employeeId: emp.id,
          date: day.dateStr,
          role: 'OFF',
          startTime: '00:00',
          endTime: '00:00',
          isManual: false,
        });
        continue;
      }

      const availStart = timeToMinutes(avail.startTime);
      const availEnd = timeToMinutes(avail.endTime);

      // Standard slots fully covered by employee's availability and remaining weekly hours
      const eligibleSlots = STANDARD_SHIFT_SLOTS.filter((slot) => {
        const sStart = timeToMinutes(slot.startTime);
        const sEnd = timeToMinutes(slot.endTime);
        return availStart <= sStart && availEnd >= sEnd && slot.hours <= remainingBudget;
      });

      if (eligibleSlots.length === 0) {
        generatedShifts.push({
          id: createId('auto_off'),
          employeeId: emp.id,
          date: day.dateStr,
          role: 'OFF',
          startTime: '00:00',
          endTime: '00:00',
          isManual: false,
        });
        continue;
      }

      const allowedSkills: ShiftRole[] = emp.skills.filter((r) => r !== 'OFF');
      let bestMatch: {
        role: ShiftRole;
        subLabel?: string;
        startTime: string;
        endTime: string;
        hours: number;
        score: number;
        isOverBudget?: boolean;
      } | null = null;

      for (const demand of demands) {
        if (demand.role === 'OFF' || !allowedSkills.includes(demand.role)) continue;

        const matchingSlot = eligibleSlots.find(
          (slot) => slot.startTime === demand.startTime && slot.endTime === demand.endTime
        );
        if (!matchingSlot) continue;

        const currentRoleCount = dayCounts.get(demand.role) ?? 0;
        const needScore = Math.max(0, 3 - currentRoleCount) * 10;
        const skillPriorityScore =
          allowedSkills.indexOf(demand.role) === 0 ? 5 : 2;
        const durationScore = matchingSlot.hours;
        const totalScore = needScore + skillPriorityScore + durationScore;

        if (!bestMatch || totalScore > bestMatch.score) {
          bestMatch = {
            role: demand.role,
            subLabel: demand.subLabel,
            startTime: matchingSlot.startTime,
            endTime: matchingSlot.endTime,
            hours: matchingSlot.hours,
            score: totalScore,
            isOverBudget: false,
          };
        }
      }

      // Fallback: pick the longest eligible standard slot with primary skill ("Dư định biên - đủ ngày công")
      if (!bestMatch && allowedSkills.length > 0) {
        const primaryRole = allowedSkills[0];
        const sortedEligible = [...eligibleSlots].sort((a, b) => b.hours - a.hours);
        const chosen = sortedEligible[0];
        if (chosen) {
          bestMatch = {
            role: primaryRole,
            subLabel: primaryRole === 'Cashier' ? 'Cashier dining' : undefined,
            startTime: chosen.startTime,
            endTime: chosen.endTime,
            hours: chosen.hours,
            score: 1,
            isOverBudget: true,
          };
        }
      }

      if (bestMatch) {
        generatedShifts.push({
          id: createId('auto'),
          employeeId: emp.id,
          date: day.dateStr,
          role: bestMatch.role,
          subLabel: bestMatch.subLabel,
          startTime: bestMatch.startTime,
          endTime: bestMatch.endTime,
          isManual: false,
          isOverBudget: bestMatch.isOverBudget,
        });

        empWeeklyHours.set(emp.id, currentWeekly + bestMatch.hours);
        const workSet = empWorkDays.get(emp.id);
        if (workSet) workSet.add(day.dateStr);
        dayCounts.set(bestMatch.role, (dayCounts.get(bestMatch.role) ?? 0) + 1);
      }
    }
  }

  return [...preservedShifts, ...generatedShifts];
}
