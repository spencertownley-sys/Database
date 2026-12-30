import { differenceInCalendarDays, format, isValid, parseISO } from "date-fns";
import {
  SCHEDULE_TYPES,
  LOCATION_TYPES,
  TIMEZONES,
  generateTimeSlots,
  type ScheduleType,
  type LocationType,
} from "@/lib/constants";
import { getDateColumns, getTimeSlots } from "@/lib/band-settings";

/** Longest date range an event can span, in days (inclusive of both ends). */
export const MAX_RANGE_DAYS = 366;
/**
 * Most cells (dates x time slots) one event's grid may have. A member's
 * "fill everything" Save sends one update per cell, so this keeps that under
 * Next's 1 MB Server Action body limit (about 70 bytes per update) and the
 * upsert well under Postgres's 65,535 bind parameters (5 per row). A year of
 * hourly evening slots (366 x 6) or a month of 15-minute slots fits easily.
 */
export const MAX_GRID_CELLS = 5000;
export const MAX_NAME_LENGTH = 80;
export const MAX_DESCRIPTION_LENGTH = 1000;
export const MAX_LOCATION_LENGTH = 200;
export const MAX_DAY_LABEL_LENGTH = 40;

/** A real calendar date in yyyy-MM-dd form (rejects 2026-02-30 and the like). */
export function isIsoDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = parseISO(value);
  return isValid(d) && format(d, "yyyy-MM-dd") === value;
}

export interface BandSettingsInput {
  name: string;
  description?: string;
  scheduleType: ScheduleType;
  startDate: string; // yyyy-MM-dd
  endDate: string; // yyyy-MM-dd
  activeDays: number[];
  timeSlotStart: string; // HH:MM
  timeSlotEnd: string; // HH:MM
  timeSlotMinutes: number;
  eventDurationMinutes: number;
  location?: string;
  locationType: LocationType;
  timezone: string;
}

export function validateSettings(input: BandSettingsInput): string[] {
  const errors: string[] = [];

  if (!input.name?.trim()) errors.push("Give your event a name.");
  if (input.name && input.name.trim().length > MAX_NAME_LENGTH) errors.push("That name's a little long.");
  if (input.description && input.description.trim().length > MAX_DESCRIPTION_LENGTH) {
    errors.push(`Keep the description under ${MAX_DESCRIPTION_LENGTH} characters.`);
  }
  if (input.location && input.location.trim().length > MAX_LOCATION_LENGTH) {
    errors.push(`Keep the location under ${MAX_LOCATION_LENGTH} characters.`);
  }

  if (!SCHEDULE_TYPES.some((t) => t.value === input.scheduleType)) {
    errors.push("Pick a schedule type.");
  }
  if (!LOCATION_TYPES.some((t) => t.value === input.locationType)) {
    errors.push("Pick a location type.");
  }

  if (!TIMEZONES.some((t) => t.value === input.timezone)) errors.push("Pick a time zone from the list.");

  const datesValid = isIsoDate(input.startDate) && isIsoDate(input.endDate);
  if (!isIsoDate(input.startDate)) errors.push("Invalid start date.");
  if (!isIsoDate(input.endDate)) errors.push("Invalid end date.");
  if (datesValid && input.endDate < input.startDate) {
    errors.push("End date can't be before the start date.");
  }
  const rangeDays = datesValid
    ? differenceInCalendarDays(parseISO(input.endDate), parseISO(input.startDate)) + 1
    : 0;
  if (rangeDays > MAX_RANGE_DAYS) {
    errors.push(`An event can span at most ${MAX_RANGE_DAYS} days. Pick a shorter date range.`);
  }

  const activeDaysValid =
    Array.isArray(input.activeDays) &&
    input.activeDays.every((d) => Number.isInteger(d) && d >= 0 && d <= 6);
  if (!Array.isArray(input.activeDays) || input.activeDays.length === 0) {
    errors.push("Pick at least one day of the week.");
  } else if (!activeDaysValid) {
    errors.push("Invalid day of week.");
  }

  if (input.scheduleType === "date_time") {
    const timeRe = /^([01]\d|2[0-3]):[0-5]\d$/;
    if (!timeRe.test(input.timeSlotStart ?? "")) errors.push("Invalid start time.");
    if (!timeRe.test(input.timeSlotEnd ?? "")) errors.push("Invalid end time.");
    if (
      timeRe.test(input.timeSlotStart ?? "") &&
      timeRe.test(input.timeSlotEnd ?? "") &&
      input.timeSlotEnd === input.timeSlotStart
    ) {
      // An earlier end time is fine: the window runs past midnight.
      errors.push("Start and end times can't be the same.");
    }
    if (!input.timeSlotMinutes || input.timeSlotMinutes < 5 || input.timeSlotMinutes > 480) {
      errors.push("Time slot length should be between 5 and 480 minutes.");
    }
    if (errors.length === 0 && generateTimeSlots(input.timeSlotStart, input.timeSlotEnd, input.timeSlotMinutes).length === 0) {
      errors.push("The time window is shorter than one time slot. Widen it or use shorter slots.");
    }
  }

  if (input.eventDurationMinutes && (input.eventDurationMinutes < 0 || input.eventDurationMinutes > 1440)) {
    errors.push("Event duration looks off.");
  }

  // Only size the grid once its inputs are known to be sane (the range is capped above).
  if (errors.length === 0) {
    const cells = getDateColumns(input).length * getTimeSlots(input).length;
    if (cells > MAX_GRID_CELLS) {
      errors.push(
        `That makes ${cells.toLocaleString("en-US")} boxes for each member to fill in (the limit is ${MAX_GRID_CELLS.toLocaleString("en-US")}). Use a shorter date range, fewer days of the week, or longer time slots.`
      );
    }
  }

  return errors;
}
