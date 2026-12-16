import type { AvailabilityMap, DayEvent, Employee, ShiftEntry } from '../types/schedule';
import { getVietnamCurrentMonday, getVietnamDateISO } from '../utils/dateUtils';

export const TODAY_BUSINESS_DATE = getVietnamDateISO();
export const SAMPLE_WEEK_MONDAY = getVietnamCurrentMonday();

export const INITIAL_EMPLOYEES: Employee[] = [];

export const INITIAL_EVENTS: DayEvent[] = [];

export const INITIAL_AVAILABILITY: AvailabilityMap = {};

export const INITIAL_SHIFTS: ShiftEntry[] = [];
