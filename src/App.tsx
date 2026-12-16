import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  LogIn,
  LogOut,
  Plus,
  Sparkles,
  Search,
  AlertTriangle,
  UserX,
  X,
} from 'lucide-react';
import type {
  ActiveTab,
  AvailabilityEntry,
  AvailabilityMap,
  ContractType,
  DayColumn,
  DayEvent,
  Employee,
  FormSubmissionMeta,
  FormSubmissionRecord,
  ShiftEntry,
  ShiftRole,
} from './types/schedule';
import {
  INITIAL_AVAILABILITY,
  INITIAL_EMPLOYEES,
  INITIAL_EVENTS,
  INITIAL_SHIFTS,
} from './data/initialData';
import {
  addDays,
  formatCompactWeekRange,
  formatTimestampVN,
  getMondayOfWeek,
  getVietnamCurrentMonday,
  getVietnamDateISO,
  getWeekDays,
  parseISODate,
} from './utils/dateUtils';
import {
  ROLE_CONFIGS,
  ROLE_ORDER,
  createId,
  generateStaffCode,
  isValidStaffCode,
  normalizeShiftRole,
  normalizeStaffCode,
  normalizeVietnameseKey,
} from './utils/shiftUtils';
import {
  reconcileAiSchedule,
  type AiShiftAssignment,
  type DailyCoverageGap,
} from './utils/autoScheduler';
import { ScheduleGrid } from './components/ScheduleGrid';
import { AvailabilityTab } from './components/AvailabilityTab';
import { StaffTab } from './components/StaffTab';
import { ShiftModal } from './components/ShiftModal';
import { EventModal } from './components/EventModal';
import { StaffModal } from './components/StaffModal';
import { ConfirmModal } from './components/ConfirmModal';
import { PublicScheduleForm } from './components/PublicScheduleForm';
import { LoginModal, type AuthSessionUser } from './components/LoginModal';

const SAVED_SNAPSHOT_KEY = 'foh_ops_saved_snapshot_v7';
const DISMISSED_FORMS_KEY = 'foh_ops_dismissed_forms_v1';

interface SavedSnapshot {
  employees: Employee[];
  shifts: ShiftEntry[];
  availability: AvailabilityMap;
  events: DayEvent[];
  lastScheduledAt: string;
  savedAt: string;
}

function normalizeEmployees(list: Employee[]): Employee[] {
  const usedCodes = new Set<string>();
  return list.map((emp) => {
    const rawCode = normalizeStaffCode(emp.staffCode);
    let finalCode = rawCode;
    if (!isValidStaffCode(rawCode) || usedCodes.has(rawCode)) {
      finalCode = generateStaffCode(usedCodes);
    } else {
      usedCodes.add(rawCode);
    }
    return {
      ...emp,
      staffCode: finalCode,
      skills: (emp.skills || []).map((s) => normalizeShiftRole(s) ?? s),
      daysPerWeek: emp.daysPerWeek ?? (emp.contractType === 'FT' ? 6 : 5),
    };
  });
}

function normalizeShifts(list: ShiftEntry[]): ShiftEntry[] {
  return list.map((s) => ({
    ...s,
    role: normalizeShiftRole(s.role) ?? s.role,
  }));
}

function normalizeAvailability(map: AvailabilityMap): AvailabilityMap {
  const next: AvailabilityMap = {};
  for (const [k, v] of Object.entries(map || {})) {
    next[k] = {
      ...v,
      role: v.role ? normalizeShiftRole(v.role) ?? v.role : undefined,
      slots: v.slots?.map((sl) => ({
        ...sl,
        role: sl.role ? normalizeShiftRole(sl.role) ?? sl.role : undefined,
      })),
    };
  }
  return next;
}

function loadDismissedFormTokens(): Set<string> {
  try {
    const raw = localStorage.getItem(DISMISSED_FORMS_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.map(String)) : new Set();
  } catch {
    return new Set();
  }
}

function writeDismissedFormTokens(tokens: Set<string>): void {
  try {
    localStorage.setItem(DISMISSED_FORMS_KEY, JSON.stringify(Array.from(tokens)));
  } catch {
    // Ignore storage errors
  }
}

function loadSavedSnapshot(): SavedSnapshot {
  const defaultSnapshot: SavedSnapshot = {
    employees: normalizeEmployees(INITIAL_EMPLOYEES),
    shifts: normalizeShifts(INITIAL_SHIFTS),
    availability: normalizeAvailability(INITIAL_AVAILABILITY),
    events: INITIAL_EVENTS,
    lastScheduledAt: '',
    savedAt: '',
  };

  try {
    const raw = localStorage.getItem(SAVED_SNAPSHOT_KEY);
    if (!raw) {
      localStorage.setItem(SAVED_SNAPSHOT_KEY, JSON.stringify(defaultSnapshot));
      return defaultSnapshot;
    }
    const parsed = JSON.parse(raw) as Partial<SavedSnapshot>;
    const rawEmployees = parsed.employees ?? defaultSnapshot.employees;
    const normalizedEmployees = normalizeEmployees(rawEmployees);
    const upgraded: SavedSnapshot = {
      employees: normalizedEmployees,
      shifts: normalizeShifts(parsed.shifts ?? defaultSnapshot.shifts),
      availability: normalizeAvailability(parsed.availability ?? defaultSnapshot.availability),
      events: parsed.events ?? defaultSnapshot.events,
      lastScheduledAt: parsed.lastScheduledAt ?? defaultSnapshot.lastScheduledAt,
      savedAt: parsed.savedAt ?? defaultSnapshot.savedAt,
    };
    const neededStaffCodeBackfill = rawEmployees.some(
      (emp, idx) => emp.staffCode !== normalizedEmployees[idx]?.staffCode
    );
    if (neededStaffCodeBackfill) {
      localStorage.setItem(SAVED_SNAPSHOT_KEY, JSON.stringify(upgraded));
    }
    return upgraded;
  } catch {
    return defaultSnapshot;
  }
}

function writeSavedSnapshot(snapshot: SavedSnapshot): void {
  try {
    localStorage.setItem(SAVED_SNAPSHOT_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore storage quota errors
  }
}

export const App: React.FC = () => {
  const initialSnapshot = useMemo(() => loadSavedSnapshot(), []);

  const [vietnamTodayStr, setVietnamTodayStr] = useState<string>(() => getVietnamDateISO());
  const todayMonday = useMemo(
    () => getMondayOfWeek(parseISODate(vietnamTodayStr)),
    [vietnamTodayStr]
  );
  const [currentMonday, setCurrentMonday] = useState<string>(() =>
    getVietnamCurrentMonday()
  );
  const [activeTab, setActiveTab] = useState<ActiveTab>('schedule');

  const [employees, setEmployees] = useState<Employee[]>(initialSnapshot.employees);
  const [shifts, setShifts] = useState<ShiftEntry[]>(initialSnapshot.shifts);
  const [availability, setAvailability] = useState<AvailabilityMap>(initialSnapshot.availability);
  const [events, setEvents] = useState<DayEvent[]>(initialSnapshot.events);
  const [lastScheduledAt, setLastScheduledAt] = useState<string>(initialSnapshot.lastScheduledAt);
  const [savedAt, setSavedAt] = useState<string>(initialSnapshot.savedAt);
  const hasMountedAutoSaveRef = useRef<boolean>(false);
  const skipNextAutoSaveRef = useRef<boolean>(false);

  // Filters on Lịch xếp tab
  const [activeRoleFilter, setActiveRoleFilter] = useState<ShiftRole | null>(null);
  const [activeOverBudgetFilter, setActiveOverBudgetFilter] = useState<boolean>(false);
  const [hideEmptyEmployees, setHideEmptyEmployees] = useState<boolean>(false);
  const [showNoShiftByDay, setShowNoShiftByDay] = useState<boolean>(false);
  const [weekMenuOpen, setWeekMenuOpen] = useState<boolean>(false);
  const weekMenuRef = useRef<HTMLDivElement | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');

  // Submission tracking for Đăng ký thời gian
  const [submittedWeekKeys, setSubmittedWeekKeys] = useState<Record<string, boolean>>({});
  const [formMetaByEmpWeek, setFormMetaByEmpWeek] = useState<Record<string, FormSubmissionMeta>>({});
  const [isSyncingForms, setIsSyncingForms] = useState<boolean>(false);
  const [formPreviewOpen, setFormPreviewOpen] = useState<boolean>(false);

  const isStandaloneFormMode = useMemo(() => {
    if (typeof window === 'undefined') return false;
    const pathClean = window.location.pathname.replace(/\/+$/, '');
    return (
      pathClean === '/form' ||
      new URLSearchParams(window.location.search).get('mode') === 'form'
    );
  }, []);

  const employeesRef = useRef<Employee[]>(employees);
  employeesRef.current = employees;
  const formMetaRef = useRef<Record<string, FormSubmissionMeta>>(formMetaByEmpWeek);
  formMetaRef.current = formMetaByEmpWeek;
  const isSyncInFlightRef = useRef<boolean>(false);

  // Auth state (Bearer token kept strictly in JS memory)
  const [authUser, setAuthUser] = useState<AuthSessionUser | null>(null);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [loginModalOpen, setLoginModalOpen] = useState<boolean>(false);
  const isAuthenticated = Boolean(authUser && authToken);

  // Feedback banner/toast & AI state
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isSchedulingAI, setIsSchedulingAI] = useState<boolean>(false);
  const [aiScheduleStep, setAiScheduleStep] = useState<'idle' | 'reviewing' | 'scheduling'>('idle');
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiCoverageGaps, setAiCoverageGaps] = useState<DailyCoverageGap[]>([]);
  const [aiShortageNotes, setAiShortageNotes] = useState<string[]>([]);
  const [aiReviewSummary, setAiReviewSummary] = useState<string | null>(null);
  const [aiTightDays, setAiTightDays] = useState<string[]>([]);
  const [aiSummary, setAiSummary] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthenticated && activeTab === 'staff') {
      setActiveTab('schedule');
    }
  }, [isAuthenticated, activeTab]);

  const handleSignOut = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' }).catch(() => {
        // Ignore network error on logout
      });
    } finally {
      setAuthUser(null);
      setAuthToken(null);
      setFormPreviewOpen(false);
      setToastMessage('Đã đăng xuất.');
    }
  };

  // Modals
  const [shiftModalState, setShiftModalState] = useState<{
    employee: Employee;
    day: DayColumn;
    editingShift: ShiftEntry | null;
  } | null>(null);

  const [eventModalState, setEventModalState] = useState<{
    day: DayColumn;
    editingEvent: DayEvent | null;
  } | null>(null);

  const [staffModalState, setStaffModalState] = useState<{
    open: boolean;
    editingEmployee: Employee | null;
  }>({ open: false, editingEmployee: null });

  const [confirmState, setConfirmState] = useState<
    | { type: 'deleteEmployee'; employee: Employee }
    | { type: 'restoreSample' }
    | null
  >(null);

  useEffect(() => {
    const syncVietnamToday = () => {
      const nextToday = getVietnamDateISO();
      setVietnamTodayStr((prevToday) => {
        if (prevToday === nextToday) return prevToday;
        const prevTodayMonday = getMondayOfWeek(parseISODate(prevToday));
        const nextTodayMonday = getMondayOfWeek(parseISODate(nextToday));
        setCurrentMonday((curr) =>
          curr === prevTodayMonday ? nextTodayMonday : curr
        );
        return nextToday;
      });
    };

    const intervalId = window.setInterval(syncVietnamToday, 30_000);
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncVietnamToday();
      }
    };
    window.addEventListener('focus', syncVietnamToday);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncVietnamToday);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  useEffect(() => {
    if (!toastMessage) return;
    const t = window.setTimeout(() => setToastMessage(null), 4000);
    return () => window.clearTimeout(t);
  }, [toastMessage]);

  useEffect(() => {
    if (!weekMenuOpen) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (weekMenuRef.current && !weekMenuRef.current.contains(event.target as Node)) {
        setWeekMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [weekMenuOpen]);

  const syncFormSubmissions = useCallback(async (quiet = true) => {
    if (isSyncInFlightRef.current) return;
    isSyncInFlightRef.current = true;
    if (!quiet) setIsSyncingForms(true);
    try {
      const res = await fetch('/api/form-submissions');
      if (!res.ok) return;
      const data = (await res.json().catch(() => ({}))) as {
        submissions?: FormSubmissionRecord[];
      };
      const submissions = Array.isArray(data.submissions) ? data.submissions : [];
      if (submissions.length === 0) return;

      const workingEmployees = [...employeesRef.current];
      const prevMeta = formMetaRef.current;
      const dismissedTokens = loadDismissedFormTokens();

      const addedEmployees: Employee[] = [];
      const matchedEntries: AvailabilityMap = {};
      const matchedSubmittedKeys: Record<string, boolean> = {};
      const matchedMeta: Record<string, FormSubmissionMeta> = {};
      const newlyReceivedNames: string[] = [];

      for (const sub of submissions) {
        const subNormName = normalizeVietnameseKey(sub.employeeName || '');
        const token = `${subNormName}_${sub.submittedAt}`;
        if (dismissedTokens.has(token)) continue;

        let matchedEmp =
          (sub.employeeId
            ? workingEmployees.find((e) => e.id === sub.employeeId)
            : undefined) ??
          workingEmployees.find(
            (e) => normalizeVietnameseKey(e.name) === subNormName
          );

        if (!matchedEmp && sub.employeeName?.trim()) {
          const detectedRoles = new Set<ShiftRole>();
          let workingDayCount = 0;
          for (const entry of Object.values(sub.entriesByDate || {})) {
            if (!entry.available) continue;
            workingDayCount++;
            const normEntryRole = normalizeShiftRole(entry.role);
            if (normEntryRole && normEntryRole !== 'OFF') detectedRoles.add(normEntryRole);
            for (const sl of entry.slots || []) {
              const normSlotRole = normalizeShiftRole(sl.role);
              if (normSlotRole && normSlotRole !== 'OFF') detectedRoles.add(normSlotRole);
            }
          }
          const skills: ShiftRole[] =
            detectedRoles.size > 0 ? Array.from(detectedRoles) : ['Service'];
          const isFt = workingDayCount >= 5;
          const usedCodes = new Set(workingEmployees.map((e) => normalizeStaffCode(e.staffCode)));
          const incomingCode = normalizeStaffCode(sub.staffCode);
          const assignedCode =
            isValidStaffCode(incomingCode) && !usedCodes.has(incomingCode)
              ? incomingCode
              : generateStaffCode(usedCodes);
          matchedEmp = {
            id: sub.employeeId || createId('emp'),
            staffCode: assignedCode,
            name: sub.employeeName.trim().toUpperCase(),
            contractType: isFt ? 'FT' : 'PT',
            skills,
            targetHours: isFt ? 44 : 24,
            daysPerWeek: isFt ? 6 : Math.max(1, workingDayCount || 5),
          };
          workingEmployees.push(matchedEmp);
          addedEmployees.push(matchedEmp);
        }

        if (!matchedEmp) continue;

        const empWeekKey = `${matchedEmp.id}_${sub.weekMonday}`;
        const existingMeta = prevMeta[empWeekKey];
        if (!existingMeta || existingMeta.submittedAt !== sub.submittedAt) {
          if (sub.source !== 'manager-tab') {
            newlyReceivedNames.push(matchedEmp.name);
          }
          matchedMeta[empWeekKey] = {
            submittedAt: sub.submittedAt,
            source: sub.source,
          };
          matchedSubmittedKeys[empWeekKey] = true;
          for (const [dateStr, entry] of Object.entries(sub.entriesByDate || {})) {
            matchedEntries[`${matchedEmp.id}_${dateStr}`] = {
              ...entry,
              role: entry.role ? normalizeShiftRole(entry.role) ?? entry.role : undefined,
              slots: entry.slots?.map((sl) => ({
                ...sl,
                role: sl.role ? normalizeShiftRole(sl.role) ?? sl.role : undefined,
              })),
            };
          }
        }
      }

      if (addedEmployees.length > 0) {
        setEmployees((prev) => {
          const existingIds = new Set(prev.map((e) => e.id));
          const existingNames = new Set(prev.map((e) => normalizeVietnameseKey(e.name)));
          const uniqueAdditions = addedEmployees.filter(
            (emp) =>
              !existingIds.has(emp.id) &&
              !existingNames.has(normalizeVietnameseKey(emp.name))
          );
          return uniqueAdditions.length > 0 ? [...prev, ...uniqueAdditions] : prev;
        });
      }

      if (Object.keys(matchedMeta).length > 0) {
        setAvailability((prev) => ({ ...prev, ...matchedEntries }));
        setSubmittedWeekKeys((prev) => ({ ...prev, ...matchedSubmittedKeys }));
        setFormMetaByEmpWeek((prev) => ({ ...prev, ...matchedMeta }));
        if (newlyReceivedNames.length > 0) {
          setToastMessage(
            newlyReceivedNames.length === 1
              ? `Đã nhận lịch đăng ký từ Form của ${newlyReceivedNames[0]}.`
              : `Đã đồng bộ ${newlyReceivedNames.length} lịch đăng ký mới từ Form.`
          );
        }
      } else if (!quiet) {
        setToastMessage('Đã đồng bộ: chưa có form mới nào thêm từ website.');
      }
    } catch {
      if (!quiet) {
        setToastMessage('Không thể kiểm tra dữ liệu form lúc này.');
      }
    } finally {
      isSyncInFlightRef.current = false;
      if (!quiet) setIsSyncingForms(false);
    }
  }, []);

  useEffect(() => {
    if (isStandaloneFormMode) return;
    void syncFormSubmissions(true);
    const interval = window.setInterval(() => {
      void syncFormSubmissions(true);
    }, 4000);
    return () => window.clearInterval(interval);
  }, [isStandaloneFormMode, syncFormSubmissions]);

  // Keep backend staff roster synced immediately so /form works standalone & enforces ID checks
  useEffect(() => {
    if (isStandaloneFormMode) return;
    void fetch('/api/staff-roster', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ employees }),
    }).catch(() => {
      // Ignore transient network error
    });
  }, [isStandaloneFormMode, employees]);

  // Automatic save whenever schedule, staff, availability, or events change
  useEffect(() => {
    if (!hasMountedAutoSaveRef.current) {
      hasMountedAutoSaveRef.current = true;
      return;
    }
    if (skipNextAutoSaveRef.current) {
      skipNextAutoSaveRef.current = false;
      return;
    }
    const nowTs = formatTimestampVN(new Date());
    writeSavedSnapshot({
      employees,
      shifts,
      availability,
      events,
      lastScheduledAt,
      savedAt: nowTs,
    });
    setSavedAt(nowTs);
  }, [employees, shifts, availability, events, lastScheduledAt]);

  const weekDays = useMemo(() => getWeekDays(currentMonday), [currentMonday]);

  // Keep workspace .md files (SCHEDULE_DATA.md & SCHEDULE_ERRORS.md) in sync
  useEffect(() => {
    if (isStandaloneFormMode) return;
    const timer = window.setTimeout(() => {
      void fetch('/api/schedule-markdown', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          currentMonday,
          weekDays,
          employees,
          shifts,
          availability,
          events,
          lastScheduledAt,
          aiReviewSummary,
          aiTightDays,
          aiSummary,
          aiShortageNotes,
          aiCoverageGaps,
          aiError,
        }),
      }).catch(() => {
        // Ignore transient sync error
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [
    isStandaloneFormMode,
    currentMonday,
    weekDays,
    employees,
    shifts,
    availability,
    events,
    lastScheduledAt,
    aiReviewSummary,
    aiTightDays,
    aiSummary,
    aiShortageNotes,
    aiCoverageGaps,
    aiError,
  ]);
  const weekRangeLabel = useMemo(
    () => formatCompactWeekRange(currentMonday),
    [currentMonday]
  );
  const isDefaultCurrentWeek = currentMonday === todayMonday;
  const weekOptions = useMemo(() => {
    const candidates = [
      addDays(currentMonday, -14),
      addDays(currentMonday, -7),
      currentMonday,
      addDays(currentMonday, 7),
      addDays(currentMonday, 14),
      todayMonday,
    ];
    const uniqueSorted = Array.from(new Set(candidates)).sort();
    return uniqueSorted.map((mondayStr) => ({
      mondayStr,
      label: formatCompactWeekRange(mondayStr),
      isSampleCurrent: mondayStr === todayMonday,
      isTodayWeek: mondayStr === todayMonday,
    }));
  }, [currentMonday, todayMonday]);

  const noShiftByDaySummary = useMemo(() => {
    return weekDays.map((day) => {
      const unassignedEmployees: Employee[] = [];
      const offEmployees: Employee[] = [];
      let workingCount = 0;

      for (const emp of employees) {
        const dayShifts = shifts.filter(
          (s) => s.employeeId === emp.id && s.date === day.dateStr
        );
        const hasWorkShift = dayShifts.some((s) => s.role !== 'OFF');

        if (hasWorkShift) {
          workingCount++;
        } else if (dayShifts.length === 0) {
          unassignedEmployees.push(emp);
        } else {
          offEmployees.push(emp);
        }
      }

      return {
        day,
        workingCount,
        hasNoOneWorking: workingCount === 0,
        unassignedEmployees,
        offEmployees,
        totalNoWorkCount: unassignedEmployees.length + offEmployees.length,
      };
    });
  }, [weekDays, employees, shifts]);


  // 2-Step AI Auto-schedule handler ("Xếp ca AI"):
  // Step 1: AI inspects "Đăng ký thời gian" first
  // Step 2: AI schedules onto "Lịch xếp" based on Step 1 findings
  const handleRunAutoSchedule = async () => {
    if (isSchedulingAI) return;
    if (employees.length === 0) {
      setToastMessage(
        'Chưa có nhân sự nào trong danh sách. Hãy bấm "+ Thêm người" để thêm nhân viên trước khi chạy Xếp ca AI.'
      );
      return;
    }
    setIsSchedulingAI(true);
    setAiScheduleStep('reviewing');
    setAiError(null);
    setAiCoverageGaps([]);
    setAiShortageNotes([]);
    setAiReviewSummary(null);
    setAiTightDays([]);
    setAiSummary(null);

    // Show "Đăng ký thời gian" first while AI reads it
    setActiveTab('availability');

    try {
      // Step 1: Review Đăng ký thời gian
      let reviewOverview = '';
      let tightDays: string[] = [];
      const reviewRes = await fetch('/api/ai-review-availability', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employees,
          weekDays,
          existingShifts: shifts,
          availability,
          events,
        }),
      });

      const reviewPayload = (await reviewRes.json().catch(() => ({}))) as {
        overview?: string;
        tightDays?: string[];
        error?: string;
      };

      if (!reviewRes.ok) {
        // Halt immediately on API key / bad request errors; only bypass Step 1 on transient 503/429 spikes
        const isTransientOverload =
          reviewRes.status === 503 || reviewRes.status === 429 || reviewRes.status >= 502;
        if (!isTransientOverload) {
          throw new Error(
            reviewPayload.error ||
              `Không thể kiểm tra Đăng ký thời gian (mã lỗi ${reviewRes.status}).`
          );
        }
        reviewOverview = 'Bước đọc nhanh tạm quá tải, đã chuyển thẳng sang xếp lịch tổng hợp.';
      } else {
        reviewOverview = reviewPayload.overview?.trim() || '';
        tightDays = Array.isArray(reviewPayload.tightDays)
          ? reviewPayload.tightDays
          : [];
      }
      setAiReviewSummary(reviewOverview || null);
      setAiTightDays(tightDays);

      // Step 2: Schedule shifts onto Lịch xếp using audited Đăng ký thời gian
      setAiScheduleStep('scheduling');

      const response = await fetch('/api/ai-schedule', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employees,
          weekDays,
          existingShifts: shifts,
          availability,
          events,
          availabilityAuditSummary: [
            reviewOverview,
            tightDays.length > 0 ? `Ngày cần lưu ý: ${tightDays.join('; ')}` : '',
          ]
            .filter(Boolean)
            .join(' | '),
        }),
      });

      const payload = (await response.json().catch(() => ({}))) as {
        assignments?: AiShiftAssignment[];
        summary?: string;
        error?: string;
      };

      if (!response.ok) {
        throw new Error(
          payload.error || `Không thể chạy AI xếp ca (mã lỗi ${response.status}).`
        );
      }

      const { shifts: nextShifts, dailyGaps, shortageNotes } = reconcileAiSchedule({
        employees,
        weekDays,
        existingShifts: shifts,
        availability,
        events,
        aiAssignments: Array.isArray(payload.assignments) ? payload.assignments : [],
      });

      setShifts(nextShifts);
      const ts = formatTimestampVN(new Date());
      setLastScheduledAt(ts);
      setActiveTab('schedule');
      setAiCoverageGaps(dailyGaps);
      setAiShortageNotes(shortageNotes);
      setAiSummary(payload.summary?.trim() || null);

      if (dailyGaps.length === 0 && shortageNotes.length > 0) {
        setToastMessage(
          'AI đã xem Đăng ký thời gian và tự động xếp, lưu đủ định biên (mỗi người đều có 1 ngày OFF).'
        );
      } else if (dailyGaps.length === 0) {
        setToastMessage(
          'AI đã xem Đăng ký thời gian và tự động lưu lịch: đủ 1 Host, 1 Service, 1 Booking, 1 Cashier, 1 Shift leader mỗi ngày (mỗi người 1 ngày OFF).'
        );
      } else {
        setToastMessage(
          'AI đã xếp tối đa khả năng từ Đăng ký thời gian và tự động lưu lịch, nhưng vẫn còn thiếu quân số tối thiểu.'
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Lỗi kết nối khi gọi AI xếp ca.';
      setAiError(msg);
      setToastMessage(msg);
    } finally {
      setIsSchedulingAI(false);
      setAiScheduleStep('idle');
    }
  };

  // Shift CRUD (supports OFF cả ngày, multi-slot khung giờ, and multi-day apply)
  const handleSaveDayShifts = (params: {
    employeeId: string;
    targetDates: string[];
    isOff: boolean;
    slots: Array<{
      role: ShiftRole;
      subLabel?: string;
      startTime: string;
      endTime: string;
      isOverBudget?: boolean;
    }>;
    note?: string;
  }) => {
    const targetDateSet = new Set(params.targetDates);

    setShifts((prev) => {
      const remaining = prev.filter(
        (s) => !(s.employeeId === params.employeeId && targetDateSet.has(s.date))
      );

      const added: ShiftEntry[] = [];
      for (const dateStr of params.targetDates) {
        if (params.isOff) {
          added.push({
            id: createId('sh'),
            employeeId: params.employeeId,
            date: dateStr,
            role: 'OFF',
            startTime: '00:00',
            endTime: '00:00',
            isManual: true,
            note: params.note,
          });
        } else {
          params.slots.forEach((slot, idx) => {
            added.push({
              id: createId('sh'),
              employeeId: params.employeeId,
              date: dateStr,
              role: slot.role,
              subLabel: slot.subLabel,
              startTime: slot.startTime,
              endTime: slot.endTime,
              isManual: true,
              isOverBudget: slot.isOverBudget,
              note: idx === 0 ? params.note : undefined,
            });
          });
        }
      }

      return [...remaining, ...added];
    });

    setShiftModalState(null);
  };

  const handleDeleteDayShifts = (employeeId: string, dateStr: string) => {
    setShifts((prev) =>
      prev.filter((s) => !(s.employeeId === employeeId && s.date === dateStr))
    );
    setShiftModalState(null);
  };

  // Event CRUD (+ SK)
  const handleSaveEvent = (data: {
    title: string;
    startTime: string;
    endTime: string;
    note?: string;
  }) => {
    if (!eventModalState) return;
    const { day, editingEvent } = eventModalState;
    if (editingEvent) {
      setEvents((prev) =>
        prev.map((ev) =>
          ev.id === editingEvent.id
            ? {
                ...ev,
                title: data.title,
                startTime: data.startTime,
                endTime: data.endTime,
                note: data.note,
              }
            : ev
        )
      );
    } else {
      setEvents((prev) => [
        ...prev,
        {
          id: createId('ev'),
          date: day.dateStr,
          title: data.title,
          startTime: data.startTime,
          endTime: data.endTime,
          note: data.note,
        },
      ]);
    }
    setEventModalState(null);
  };

  const handleDeleteEvent = (eventId: string) => {
    setEvents((prev) => prev.filter((ev) => ev.id !== eventId));
    setEventModalState(null);
  };

  // Staff CRUD
  const handleSaveStaff = (data: {
    name: string;
    staffCode: string;
    contractType: ContractType;
    targetHours: number;
    daysPerWeek: number;
    note?: string;
    skills: ShiftRole[];
  }) => {
    const editing = staffModalState.editingEmployee;
    if (editing) {
      setEmployees((prev) =>
        prev.map((emp) =>
          emp.id === editing.id
            ? {
                ...emp,
                name: data.name,
                staffCode: isValidStaffCode(emp.staffCode)
                  ? emp.staffCode
                  : data.staffCode,
                contractType: data.contractType,
                targetHours: data.targetHours,
                daysPerWeek: data.daysPerWeek,
                note: data.note,
                skills: data.skills,
              }
            : emp
        )
      );
      const preservedCode = isValidStaffCode(editing.staffCode)
        ? editing.staffCode
        : data.staffCode;
      setToastMessage(`Đã cập nhật hồ sơ nhân sự ${data.name} (ID: ${preservedCode}).`);
    } else {
      const newEmp: Employee = {
        id: createId('emp'),
        staffCode: data.staffCode,
        name: data.name,
        contractType: data.contractType,
        targetHours: data.targetHours,
        daysPerWeek: data.daysPerWeek,
        note: data.note,
        skills: data.skills,
      };
      setEmployees((prev) => [...prev, newEmp]);
      setToastMessage(`Đã thêm nhân sự ${data.name} (ID: ${data.staffCode}).`);
    }
    setStaffModalState({ open: false, editingEmployee: null });
  };

  const handleQuickAddStaffWithId = (
    rawName: string
  ): { ok: boolean; error?: string; employee?: Employee } => {
    const trimmed = rawName.trim().toUpperCase();
    if (!trimmed) {
      return { ok: false, error: 'Vui lòng nhập họ và tên nhân sự.' };
    }
    const norm = normalizeVietnameseKey(trimmed);
    const duplicate = employees.find(
      (emp) => normalizeVietnameseKey(emp.name) === norm
    );
    if (duplicate) {
      return {
        ok: false,
        error: `Nhân sự "${duplicate.name}" đã có trong danh sách (ID: ${duplicate.staffCode}).`,
      };
    }
    const usedCodes = new Set(
      employees.map((e) => normalizeStaffCode(e.staffCode)).filter(Boolean)
    );
    const staffCode = generateStaffCode(usedCodes);
    const newEmp: Employee = {
      id: createId('emp'),
      staffCode,
      name: trimmed,
      contractType: 'FT',
      skills: ['Service'],
      targetHours: 48,
      daysPerWeek: 6,
    };
    setEmployees((prev) => [...prev, newEmp]);
    setToastMessage(`Đã thêm ${newEmp.name} với ID: ${newEmp.staffCode}`);
    return { ok: true, employee: newEmp };
  };

  const handleConfirmDeleteEmployee = (employee: Employee) => {
    const normName = normalizeVietnameseKey(employee.name);
    const tokens = loadDismissedFormTokens();
    for (const [key, meta] of Object.entries(formMetaByEmpWeek)) {
      if (key.startsWith(`${employee.id}_`) && meta.submittedAt) {
        tokens.add(`${normName}_${meta.submittedAt}`);
      }
    }
    writeDismissedFormTokens(tokens);

    setEmployees((prev) => prev.filter((e) => e.id !== employee.id));
    setShifts((prev) => prev.filter((s) => s.employeeId !== employee.id));
    setAvailability((prev) => {
      const next: AvailabilityMap = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(`${employee.id}_`)) next[k] = v;
      }
      return next;
    });
    setSubmittedWeekKeys((prev) => {
      const next: Record<string, boolean> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(`${employee.id}_`)) next[k] = v;
      }
      return next;
    });
    setFormMetaByEmpWeek((prev) => {
      const next: Record<string, FormSubmissionMeta> = {};
      for (const [k, v] of Object.entries(prev)) {
        if (!k.startsWith(`${employee.id}_`)) next[k] = v;
      }
      return next;
    });
    setConfirmState(null);
    setToastMessage(`Đã xóa nhân sự ${employee.name}.`);
  };

  // Availability handlers
  const handleUpdateAvailability = (
    employeeId: string,
    dateStr: string,
    entry: AvailabilityEntry
  ) => {
    setAvailability((prev) => ({
      ...prev,
      [`${employeeId}_${dateStr}`]: entry,
    }));
  };

  // Clear all schedule & staff data
  const handleConfirmRestoreSample = () => {
    skipNextAutoSaveRef.current = true;
    setCurrentMonday(todayMonday);
    setEmployees([]);
    setShifts([]);
    setAvailability({});
    setSubmittedWeekKeys({});
    setFormMetaByEmpWeek({});
    setEvents([]);
    setLastScheduledAt('');
    setSavedAt('');
    setActiveRoleFilter(null);
    setActiveOverBudgetFilter(false);
    setSearchQuery('');
    setAiError(null);
    setAiCoverageGaps([]);
    setAiShortageNotes([]);
    setAiReviewSummary(null);
    setAiTightDays([]);
    setAiSummary(null);
    writeDismissedFormTokens(new Set());
    writeSavedSnapshot({
      employees: [],
      shifts: [],
      availability: {},
      events: [],
      lastScheduledAt: '',
      savedAt: '',
    });
    void fetch('/api/form-submissions', { method: 'DELETE' }).catch(() => {
      // Ignore network error
    });
    setConfirmState(null);
    setToastMessage('Đã xóa toàn bộ danh sách lịch để bắt đầu lại từ đầu.');
  };

  const existingShiftsForModalCell = useMemo(() => {
    if (!shiftModalState) return [];
    return shifts.filter(
      (s) =>
        s.employeeId === shiftModalState.employee.id &&
        s.date === shiftModalState.day.dateStr
    );
  }, [shiftModalState, shifts]);

  if (isStandaloneFormMode || formPreviewOpen) {
    return (
      <PublicScheduleForm
        employees={employees}
        initialMonday={currentMonday}
        onSubmittedSuccess={() => {
          void syncFormSubmissions(true);
        }}
        onBackToApp={
          formPreviewOpen
            ? () => {
                setFormPreviewOpen(false);
                setActiveTab('availability');
                void syncFormSubmissions(false);
              }
            : undefined
        }
      />
    );
  }

  return (
    <div className="min-h-screen bg-[#F0F8FB] text-[#0F2C30]">
      {/* Top Utility Strip */}
      <div className="no-print border-b border-[#B8D2D6] bg-[#E8F4F7]">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-2 text-xs sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-2 font-bold text-[#0F2C30]">
              <span className="h-2.5 w-2.5 rounded-full bg-[#0F4C54]" />
              <span>FOH Operations · Xếp ca</span>
            </div>
            <span className="text-[#9AC0C6]">|</span>
            <button
              type="button"
              onClick={() => setConfirmState({ type: 'restoreSample' })}
              className="font-semibold text-[#274D54] underline decoration-[#0F4C54]/50 underline-offset-2 transition-colors hover:text-[#0F4C54]"
            >
              Xóa toàn bộ lịch
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 font-medium text-[#274D54]">
            <div className="flex items-center gap-2 font-semibold text-[#0C4148]">
              <span>{savedAt ? `Đã tự động lưu (${savedAt})` : 'Tự động lưu'}</span>
              <span className="h-2.5 w-2.5 rounded-full bg-[#2B7A84]" />
            </div>

            <span className="text-[#9AC0C6]">|</span>

            {isAuthenticated ? (
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-[#9ECAD0] bg-white px-2.5 py-0.5 text-[11px] font-bold text-[#0F4C54]">
                  <span className="h-2 w-2 rounded-full bg-[#1E8E6E]" />
                  <span className="max-w-[160px] truncate">
                    {authUser?.displayName || authUser?.email || 'Đã đăng nhập'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="inline-flex items-center gap-1 rounded-full border border-[#A6C9CE] bg-white px-3 py-1 text-xs font-bold text-[#0F2C30] transition-colors hover:border-[#E2B4B0] hover:bg-[#FDF2F2] hover:text-[#8F2420] whitespace-nowrap"
                >
                  <LogOut className="h-3 w-3" />
                  <span>Đăng xuất</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setLoginModalOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full bg-[#0F4C54] px-3.5 py-1 text-xs font-bold text-white shadow-2xs transition-colors hover:bg-[#093338] whitespace-nowrap"
              >
                <LogIn className="h-3 w-3" />
                <span>Đăng nhập</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Main Container */}
      <div className="mx-auto max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8">
        {/* Header Bar */}
        <header className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-3.5">
            {/* < [📅 Tuần v] > Pill */}
            <div
              ref={weekMenuRef}
              className="no-print relative inline-flex items-center gap-1 rounded-full border border-[#B8D2D6] bg-white/85 p-1 shadow-2xs"
            >
              <button
                type="button"
                onClick={() => setCurrentMonday((m) => addDays(m, -7))}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#274D54] transition-colors hover:bg-[#EAF8F8] hover:text-[#0F4C54]"
                aria-label="Tuần trước"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>

              <button
                type="button"
                onClick={() => setWeekMenuOpen((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-full border border-[#C8DFE3] bg-white px-3.5 py-1.5 text-sm font-bold text-[#0F2C30] shadow-2xs transition-colors hover:border-[#8ABAC0] hover:bg-[#F5FAFB]"
                aria-expanded={weekMenuOpen}
                aria-haspopup="listbox"
              >
                <Calendar className="h-4 w-4 text-[#2B7A84]" />
                <span>Tuần</span>
                <ChevronDown className="h-3.5 w-3.5 text-[#274D54]" />
              </button>

              <button
                type="button"
                onClick={() => setCurrentMonday((m) => addDays(m, 7))}
                className="flex h-8 w-8 items-center justify-center rounded-full text-[#274D54] transition-colors hover:bg-[#EAF8F8] hover:text-[#0F4C54]"
                aria-label="Tuần sau"
              >
                <ChevronRight className="h-4 w-4" />
              </button>

              {weekMenuOpen && (
                <div
                  role="listbox"
                  className="absolute top-full left-0 z-30 mt-2 w-64 rounded-xl border border-[#B8D2D6] bg-white p-1.5 shadow-lg"
                >
                  {weekOptions.map((opt) => {
                    const active = opt.mondayStr === currentMonday;
                    return (
                      <button
                        key={opt.mondayStr}
                        type="button"
                        onClick={() => {
                          setCurrentMonday(opt.mondayStr);
                          setWeekMenuOpen(false);
                        }}
                        className={`flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors ${
                          active
                            ? 'bg-[#E3F5F7] font-bold text-[#0F4C54]'
                            : 'text-[#0F2C30] hover:bg-[#F5FAFB]'
                        }`}
                      >
                        <span className="font-mono-tabular">{opt.label}</span>
                        {opt.isSampleCurrent ? (
                          <span className="rounded-full bg-[#0F4C54] px-2 py-0.5 text-[10px] font-bold text-white">
                            Tuần hiện tại
                          </span>
                        ) : opt.isTodayWeek ? (
                          <span className="rounded-full bg-[#DCEFF3] px-2 py-0.5 text-[10px] font-bold text-[#0C4148]">
                            Hôm nay
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            <h1 className="font-mono-tabular text-2xl font-bold tracking-tight text-[#0F2C30] sm:text-[26px]">
              Xếp ca {weekRangeLabel}
            </h1>

            <button
              type="button"
              onClick={() => setCurrentMonday(todayMonday)}
              className={`no-print inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold transition-colors whitespace-nowrap ${
                isDefaultCurrentWeek
                  ? 'border-[#96D0D7] bg-[#E3F5F7] text-[#0F4C54]'
                  : 'border-[#B8D2D6] bg-white text-[#274D54] hover:border-[#72B6BE] hover:bg-[#E3F5F7] hover:text-[#0F4C54]'
              }`}
              title={`Quay về tuần hiện tại (${formatCompactWeekRange(todayMonday)})`}
            >
              <Sparkles className="h-3.5 w-3.5 text-[#2B7A84]" />
              <span>Tuần hiện tại</span>
            </button>
          </div>

          {/* Right Action Buttons */}
          <div className="no-print flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setStaffModalState({ open: true, editingEmployee: null })}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#A6C9CE] bg-white px-4 py-2 text-xs font-bold text-[#0F2C30] transition-colors hover:bg-[#F3FAFB] whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5 text-[#0F4C54]" />
              Thêm người
            </button>

            <button
              type="button"
              onClick={handleRunAutoSchedule}
              disabled={isSchedulingAI}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#0F4C54] px-4 py-2 text-xs font-bold text-white transition-colors hover:bg-[#093338] disabled:cursor-not-allowed disabled:opacity-70 whitespace-nowrap"
            >
              <Sparkles
                className={`h-3.5 w-3.5 ${isSchedulingAI ? 'animate-spin' : ''}`}
              />
              <span>
                {aiScheduleStep === 'reviewing'
                  ? 'AI đang xem Đăng ký thời gian...'
                  : aiScheduleStep === 'scheduling'
                    ? 'AI đang xếp sang Lịch xếp...'
                    : 'Xếp ca AI'}
              </span>
            </button>
          </div>
        </header>

        {/* Live 2-Step AI Progress Indicator */}
        {isSchedulingAI && (
          <div className="no-print mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-[#8ABAC0] bg-[#E3F5F7] px-4 py-2.5 text-xs font-bold text-[#0F4C54]">
            <Sparkles className="h-4 w-4 shrink-0 animate-spin" />
            <span className={aiScheduleStep === 'reviewing' ? 'text-[#0F2C30]' : 'text-[#0F4C54]'}>
              {aiScheduleStep === 'reviewing' ? '1. Đang xem dữ liệu bên Đăng ký thời gian...' : '✓ 1. Đã xem xong Đăng ký thời gian'}
            </span>
            <span aria-hidden="true" className="text-[#72B6BE]">→</span>
            <span className={aiScheduleStep === 'scheduling' ? 'text-[#0F2C30]' : 'text-[#3C6269] opacity-75'}>
              2. Đang xếp lịch sang trang Lịch xếp...
            </span>
          </div>
        )}

        {/* Tabs Navigation */}
        <nav className="no-print mt-5 flex items-center justify-between border-b border-[#B8D2D6]">
          <div className="flex items-center gap-6">
            {(
              (isAuthenticated
                ? [
                    { id: 'schedule', label: 'Lịch xếp' },
                    { id: 'availability', label: 'Đăng ký thời gian' },
                    { id: 'staff', label: 'Hồ sơ nhân sự' },
                  ]
                : [
                    { id: 'schedule', label: 'Lịch xếp' },
                    { id: 'availability', label: 'Đăng ký thời gian' },
                  ]) as Array<{ id: ActiveTab; label: string }>
            ).map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`border-b-2 pb-2.5 text-sm transition-colors whitespace-nowrap ${
                    isActive
                      ? 'border-[#0F4C54] font-bold text-[#0F4C54]'
                      : 'border-transparent font-semibold text-[#274D54] hover:text-[#0F2C30]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {toastMessage && (
            <span className="pb-2 text-xs font-bold text-[#0F4C54]">{toastMessage}</span>
          )}
        </nav>

        {/* Tab Content */}
        <div className="mt-4 space-y-3.5">
          {aiError && (
            <div className="no-print flex items-start justify-between gap-3 rounded-xl border border-[#E2B4B0] bg-[#FDF2F2] px-4 py-3 text-xs font-semibold text-[#8F2420]">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{aiError}</span>
              </div>
              <button
                type="button"
                onClick={() => setAiError(null)}
                className="rounded p-0.5 text-[#8F2420] hover:bg-[#F7DCDA]"
                aria-label="Đóng thông báo lỗi"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {activeTab === 'schedule' && (
            <div className="space-y-3.5">
              {/* Role Filter Bar + Dư định biên row + nút Lưu dưới chữ OFF thục lề sang phải */}
              <div className="no-print space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  {ROLE_ORDER.map((roleKey) => {
                    const cfg = ROLE_CONFIGS[roleKey];
                    const isSelected = activeRoleFilter === roleKey;

                    if (roleKey === 'OFF') {
                      return (
                        <div key={roleKey} className="relative flex items-center">
                          <button
                            type="button"
                            onClick={() => {
                              setActiveOverBudgetFilter(false);
                              setActiveRoleFilter((prev) => (prev === roleKey ? null : roleKey));
                            }}
                            className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs transition-all whitespace-nowrap ${
                              isSelected
                                ? 'border-2 border-[#0F4C54] bg-white font-bold text-[#0F4C54] shadow-xs'
                                : 'border border-[#C8DFE3] bg-white/80 font-semibold text-[#0F2C30] hover:border-[#8ABAC0] hover:bg-white'
                            }`}
                          >
                            <span
                              className="h-4 w-4 shrink-0 rounded-[4px] border border-[#0F2C30]/35 shadow-2xs"
                              style={{ backgroundColor: cfg.swatchColor }}
                            />
                            <span>{cfg.filterLabel}</span>
                          </button>
                        </div>
                      );
                    }

                    return (
                      <button
                        key={roleKey}
                        type="button"
                        onClick={() => {
                          setActiveOverBudgetFilter(false);
                          setActiveRoleFilter((prev) => (prev === roleKey ? null : roleKey));
                        }}
                        className={`inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs transition-all whitespace-nowrap ${
                          isSelected
                            ? 'border-2 border-[#0F4C54] bg-white font-bold text-[#0F4C54] shadow-xs'
                            : 'border border-[#C8DFE3] bg-white/80 font-semibold text-[#0F2C30] hover:border-[#8ABAC0] hover:bg-white'
                        }`}
                      >
                        <span
                          className="h-4 w-4 shrink-0 rounded-[4px] border border-[#0F2C30]/35 shadow-2xs"
                          style={{ backgroundColor: cfg.swatchColor }}
                        />
                        <span>{cfg.filterLabel}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Second legend row: Dư định biên (máy xếp để đủ ngày công) */}
                <div className="flex min-h-[30px] flex-wrap items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveRoleFilter(null);
                      setActiveOverBudgetFilter((prev) => !prev);
                    }}
                    className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs transition-all whitespace-nowrap ${
                      activeOverBudgetFilter
                        ? 'border-2 border-[#C95B2B] bg-white font-bold text-[#8B3512] shadow-xs'
                        : 'border border-[#C8DFE3] bg-white/80 font-semibold text-[#0F2C30] hover:border-[#C95B2B]/60 hover:bg-white'
                    }`}
                  >
                    <span className="h-4 w-5 shrink-0 rounded-[4px] border-2 border-dashed border-[#C95B2B] bg-white" />
                    <span>Dư định biên (máy xếp để đủ ngày công)</span>
                  </button>
                </div>
              </div>

              {/* Unfillable Role Gap Alert */}

              {aiCoverageGaps.length > 0 && (
                <div className="no-print flex items-start justify-between gap-3 rounded-xl border border-[#DFAC46] bg-[#FEF7E6] px-4 py-3 text-xs font-semibold text-[#6B4008]">
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 font-bold">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      <span>Một số ngày chưa đủ nhân sự rảnh cho định biên bắt buộc (1 Host, 1 Service, 1 Booking, 1 Cashier, 1 Shift leader và mỗi người 1 ngày OFF):</span>
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 pl-5.5">
                      {aiCoverageGaps.map((g) => (
                        <span key={g.dateStr}>
                          <strong>{g.dayLabel}:</strong> {g.missing.join(', ')}
                        </span>
                      ))}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAiCoverageGaps([])}
                    className="rounded p-0.5 text-[#6B4008] hover:bg-[#FCE8B2]"
                    aria-label="Đóng cảnh báo"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {(aiShortageNotes.length > 0 || aiSummary || aiReviewSummary) && (
                <div className="no-print flex items-start justify-between gap-3 rounded-xl border border-[#8ABAC0] bg-[#E3F5F7] px-4 py-3 text-xs font-medium text-[#0C4148]">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-1.5 font-bold text-[#0F4C54]">
                      <Sparkles className="h-4 w-4 shrink-0" />
                      <span>Kết quả AI đọc Đăng ký thời gian &amp; Xếp ca</span>
                    </div>
                    {aiReviewSummary && (
                      <p className="pl-5.5 text-[#0F2C30]">
                        <strong className="font-bold">1. Đã xem Đăng ký thời gian:</strong>{' '}
                        {aiReviewSummary}
                        {aiTightDays.length > 0 ? ` (${aiTightDays.join('; ')})` : ''}
                      </p>
                    )}
                    {aiSummary && (
                      <p className="pl-5.5 text-[#0F2C30]">
                        <strong className="font-bold">2. Đã xếp trang Lịch xếp:</strong>{' '}
                        {aiSummary}
                      </p>
                    )}
                    {aiShortageNotes.length > 0 && (
                      <div className="flex flex-wrap gap-x-4 gap-y-1 pl-5.5 font-semibold text-[#0F4C54]">
                        {aiShortageNotes.map((note, idx) => (
                          <span key={idx}>• {note}</span>
                        ))}
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setAiShortageNotes([]);
                      setAiReviewSummary(null);
                      setAiTightDays([]);
                      setAiSummary(null);
                    }}
                    className="rounded p-0.5 text-[#0F4C54] hover:bg-[#D0EFF3]"
                    aria-label="Đóng ghi chú AI"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* Filter & Search Row */}
              <div className="no-print flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-3">
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-[#0F2C30]">
                    <input
                      type="checkbox"
                      checked={hideEmptyEmployees}
                      onChange={(e) => setHideEmptyEmployees(e.target.checked)}
                      className="h-4 w-4 rounded border-[#7EAAB1] text-[#0F4C54] focus:ring-[#2B7A84]"
                    />
                    <span>Ẩn người không có ca trong tuần</span>
                  </label>

                  <button
                    type="button"
                    onClick={() => setShowNoShiftByDay((prev) => !prev)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors whitespace-nowrap ${
                      showNoShiftByDay
                        ? 'border-[#0F4C54] bg-[#0F4C54] text-white shadow-2xs'
                        : 'border-[#A6C9CE] bg-white text-[#0F2C30] hover:bg-[#F3FAFB]'
                    }`}
                  >
                    <UserX className="h-3.5 w-3.5" />
                    <span>Người không có ca theo ngày</span>
                  </button>
                </div>

                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#274D54]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Tìm tên nhân viên..."
                    className="w-56 rounded-full border border-[#A6C9CE] bg-white py-1.5 pr-4 pl-8 text-xs font-medium text-[#0F2C30] placeholder:text-[#4C6E75] focus:border-[#0F4C54] focus:outline-none"
                  />
                </div>
              </div>

              {/* Expandable Panel: Employees Without Shifts By Day */}
              {showNoShiftByDay && (
                <div className="no-print rounded-xl border border-[#B8D2D6] bg-white p-4 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#D6E7EA] pb-3">
                    <div>
                      <h3 className="text-sm font-bold text-[#0F2C30]">
                        Danh sách nhân sự chưa có ca / không có ca làm theo từng ngày
                      </h3>
                      <p className="mt-0.5 text-xs font-medium text-[#274D54]">
                        Bấm vào tên nhân viên để mở hộp thoại xếp ca nhanh cho ngày đó.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowNoShiftByDay(false)}
                      className="rounded-lg p-1 text-[#274D54] hover:bg-[#F3FAFB] hover:text-[#0F2C30]"
                      aria-label="Đóng danh sách người không có ca"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7">
                    {noShiftByDaySummary.map(
                      ({
                        day,
                        hasNoOneWorking,
                        unassignedEmployees,
                        offEmployees,
                        totalNoWorkCount,
                      }) => (
                        <div
                          key={day.dateStr}
                          className={`flex flex-col rounded-lg border p-3 ${
                            hasNoOneWorking
                              ? 'border-[#C95B2B] bg-[#FDF4EF]'
                              : 'border-[#C8DFE3] bg-[#F5FAFB]'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1.5 border-b border-[#D6E7EA] pb-2">
                            <span className="font-mono-tabular text-xs font-bold text-[#0F2C30]">
                              {day.dayShort} {day.displayDate}
                            </span>
                            {hasNoOneWorking ? (
                              <span className="rounded-full bg-[#B4322C] px-2 py-0.5 text-[10px] font-bold text-white whitespace-nowrap">
                                Không ai có ca
                              </span>
                            ) : totalNoWorkCount === 0 ? (
                              <span className="rounded-full bg-[#CFF1E3] px-2 py-0.5 text-[10px] font-bold text-[#0E4D3B] whitespace-nowrap">
                                Đi làm đủ
                              </span>
                            ) : (
                              <span className="rounded-full bg-[#DCEFF3] px-2 py-0.5 text-[10px] font-bold text-[#0C4148] whitespace-nowrap">
                                {totalNoWorkCount} người
                              </span>
                            )}
                          </div>

                          <div className="mt-2.5 flex-1 space-y-2.5 text-xs">
                            {totalNoWorkCount === 0 ? (
                              <p className="text-[11px] font-medium text-[#274D54]">
                                Tất cả nhân sự đều có ca làm trong ngày này.
                              </p>
                            ) : (
                              <>
                                {unassignedEmployees.length > 0 && (
                                  <div>
                                    <div className="text-[11px] font-bold uppercase tracking-wide text-[#8B3512]">
                                      Chưa xếp ca ({unassignedEmployees.length})
                                    </div>
                                    <div className="mt-1 flex flex-wrap gap-1">
                                      {unassignedEmployees.map((emp) => (
                                        <button
                                          key={emp.id}
                                          type="button"
                                          onClick={() =>
                                            setShiftModalState({
                                              employee: emp,
                                              day,
                                              editingShift: null,
                                            })
                                          }
                                          className="rounded-md border border-[#D99F2B] bg-[#FEF0B8] px-2 py-0.5 text-left text-[11px] font-bold text-[#5C3A06] transition-colors hover:brightness-95"
                                        >
                                          {emp.name}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {offEmployees.length > 0 && (
                                  <div>
                                    <div className="text-[11px] font-bold uppercase tracking-wide text-[#274D54]">
                                      Nghỉ OFF ({offEmployees.length})
                                    </div>
                                    <div className="mt-1 flex flex-wrap gap-1">
                                      {offEmployees.map((emp) => (
                                        <button
                                          key={emp.id}
                                          type="button"
                                          onClick={() =>
                                            setShiftModalState({
                                              employee: emp,
                                              day,
                                              editingShift: null,
                                            })
                                          }
                                          className="rounded-md border border-[#A6C9CE] bg-white px-2 py-0.5 text-left text-[11px] font-semibold text-[#0F2C30] transition-colors hover:bg-[#E3F5F7]"
                                        >
                                          {emp.name}
                                        </button>
                                      ))}
                                    </div>
                                  </div>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      )
                    )}
                  </div>
                </div>
              )}

              {/* Schedule Grid */}
              <ScheduleGrid
                employees={employees}
                days={weekDays}
                shifts={shifts}
                events={events}
                todayDateStr={vietnamTodayStr}
                activeRoleFilter={activeRoleFilter}
                activeOverBudgetFilter={activeOverBudgetFilter}
                hideEmptyEmployees={hideEmptyEmployees}
                searchQuery={searchQuery}
                onCellClick={(employee, day) =>
                  setShiftModalState({ employee, day, editingShift: null })
                }
                onShiftClick={(employee, day, shift) =>
                  setShiftModalState({ employee, day, editingShift: shift })
                }
                onAddEventClick={(day) =>
                  setEventModalState({ day, editingEvent: null })
                }
                onEditEventClick={(day, event) =>
                  setEventModalState({ day, editingEvent: event })
                }
              />
            </div>
          )}

          {activeTab === 'availability' && (
            <AvailabilityTab
              employees={employees}
              days={weekDays}
              currentMonday={currentMonday}
              todayDateStr={vietnamTodayStr}
              availability={availability}
              submittedWeekKeys={submittedWeekKeys}
              formMetaByEmpWeek={formMetaByEmpWeek}
              isSyncingForms={isSyncingForms}
              canManage={isAuthenticated}
              aiError={aiError}
              onDismissError={() => setAiError(null)}
              onPrevWeek={() => setCurrentMonday((m) => addDays(m, -7))}
              onNextWeek={() => setCurrentMonday((m) => addDays(m, 7))}
              onUpdateAvailability={handleUpdateAvailability}
              onSyncForms={() => void syncFormSubmissions(false)}
              onOpenWebForm={() => setFormPreviewOpen(true)}
              onAddStaff={() =>
                setStaffModalState({ open: true, editingEmployee: null })
              }
              onQuickAddStaffWithId={handleQuickAddStaffWithId}
            />
          )}

          {isAuthenticated && activeTab === 'staff' && (
            <StaffTab
              employees={employees}
              onAddStaff={() =>
                setStaffModalState({ open: true, editingEmployee: null })
              }
              onEditStaff={(emp) =>
                setStaffModalState({ open: true, editingEmployee: emp })
              }
              onDeleteStaff={(emp) =>
                setConfirmState({ type: 'deleteEmployee', employee: emp })
              }
            />
          )}
        </div>
      </div>

      {/* Modals */}
      {shiftModalState && (
        <ShiftModal
          employee={shiftModalState.employee}
          day={shiftModalState.day}
          weekDays={weekDays}
          existingShiftsInCell={existingShiftsForModalCell}
          editingShift={shiftModalState.editingShift}
          onSaveDayShifts={handleSaveDayShifts}
          onDeleteDayShifts={handleDeleteDayShifts}
          onClose={() => setShiftModalState(null)}
        />
      )}

      {eventModalState && (
        <EventModal
          day={eventModalState.day}
          editingEvent={eventModalState.editingEvent}
          onSave={handleSaveEvent}
          onDelete={handleDeleteEvent}
          onClose={() => setEventModalState(null)}
        />
      )}

      {staffModalState.open && (
        <StaffModal
          editingEmployee={staffModalState.editingEmployee}
          existingEmployees={employees}
          onSave={handleSaveStaff}
          onClose={() => setStaffModalState({ open: false, editingEmployee: null })}
        />
      )}

      {confirmState?.type === 'deleteEmployee' && (
        <ConfirmModal
          title="Xóa nhân sự khỏi danh sách?"
          description={`Toàn bộ ca làm việc của ${confirmState.employee.name} cũng sẽ bị xóa. Hành động này không thể hoàn tác.`}
          confirmLabel="Xóa nhân sự"
          confirmTone="danger"
          onConfirm={() => handleConfirmDeleteEmployee(confirmState.employee)}
          onCancel={() => setConfirmState(null)}
        />
      )}

      {confirmState?.type === 'restoreSample' && (
        <ConfirmModal
          title="Xóa toàn bộ dữ liệu lịch?"
          description="Thao tác này sẽ xóa toàn bộ danh sách nhân sự, đăng ký thời gian, sự kiện và lịch xếp hiện tại để tự thêm mới từ đầu."
          confirmLabel="Xóa toàn bộ"
          confirmTone="danger"
          onConfirm={handleConfirmRestoreSample}
          onCancel={() => setConfirmState(null)}
        />
      )}

      {loginModalOpen && (
        <LoginModal
          onClose={() => setLoginModalOpen(false)}
          onSuccess={(user, token) => {
            setAuthUser(user);
            setAuthToken(token);
            setToastMessage(`Đã đăng nhập: ${user.displayName || user.email}`);
          }}
        />
      )}
    </div>
  );
};

export default App;
