"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { availability, bands, bandDayLabels, bandMembers } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { generateSlug } from "@/lib/slug";
import { requireProfile, toActionError } from "./helpers";
import { ValidationError, type ActionResult } from "@/lib/action-errors";
import { MAX_DAY_LABEL_LENGTH, validateSettings, type BandSettingsInput } from "@/lib/band-validation";
import { getDateColumns, getTimeSlots } from "@/lib/band-settings";
import { isUuid } from "@/lib/uuid";
import type { Band } from "@/types";

export type { BandSettingsInput };

function toBandValues(input: BandSettingsInput) {
  return {
    name: input.name.trim(),
    description: input.description?.trim() || null,
    scheduleType: input.scheduleType,
    startDate: input.startDate,
    endDate: input.endDate,
    activeDays: input.activeDays,
    timeSlotStart: input.timeSlotStart,
    timeSlotEnd: input.timeSlotEnd,
    timeSlotMinutes: input.timeSlotMinutes,
    eventDurationMinutes: input.eventDurationMinutes,
    location: input.location?.trim() || null,
    locationType: input.locationType,
    timezone: input.timezone,
  };
}

export async function createBand(input: BandSettingsInput): Promise<ActionResult<Band>> {
  try {
    const profile = await requireProfile();
    const errors = validateSettings(input);
    if (errors.length > 0) throw new ValidationError(errors[0]);

    // Practically never collides, but guard against it anyway.
    let slug = generateSlug();
    for (let attempt = 0; attempt < 5; attempt++) {
      const existing = await db.query.bands.findFirst({ where: eq(bands.slug, slug) });
      if (!existing) break;
      slug = generateSlug();
    }

    const [band] = await db
      .insert(bands)
      .values({ ...toBandValues(input), slug, leaderId: profile.id })
      .returning();

    revalidatePath("/dashboard");
    return { ok: true, data: band };
  } catch (err) {
    return toActionError(err);
  }
}

export async function updateBandSettings(
  bandId: string,
  input: BandSettingsInput
): Promise<ActionResult<Band>> {
  try {
    const profile = await requireProfile();
    if (!isUuid(bandId)) throw new ValidationError("Event not found.");
    const errors = validateSettings(input);
    if (errors.length > 0) throw new ValidationError(errors[0]);

    const [updated] = await db
      .update(bands)
      .set(toBandValues(input))
      .where(and(eq(bands.id, bandId), eq(bands.leaderId, profile.id)))
      .returning();
    if (!updated) throw new ValidationError("Event not found.");

    revalidatePath("/dashboard");
    revalidatePath(`/dashboard/bands/${bandId}`);
    return { ok: true, data: updated };
  } catch (err) {
    return toActionError(err);
  }
}

export async function deleteBand(bandId: string): Promise<ActionResult> {
  try {
    const profile = await requireProfile();
    if (!isUuid(bandId)) throw new ValidationError("Event not found.");
    const deleted = await db
      .delete(bands)
      .where(and(eq(bands.id, bandId), eq(bands.leaderId, profile.id)))
      .returning({ id: bands.id });
    if (deleted.length === 0) throw new ValidationError("Event not found.");
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

async function requireLeaderBand(bandId: string) {
  const profile = await requireProfile();
  if (!isUuid(bandId)) throw new ValidationError("Event not found.");
  const band = await db.query.bands.findFirst({
    where: and(eq(bands.id, bandId), eq(bands.leaderId, profile.id)),
  });
  if (!band) throw new ValidationError("Event not found.");
  return band;
}

/** Upserts a `bandDayLabels` row per date — supports labeling many days at once. */
export async function addDayLabel(
  bandId: string,
  dates: string[],
  label: string
): Promise<ActionResult> {
  try {
    const band = await requireLeaderBand(bandId);
    const trimmed = typeof label === "string" ? label.trim() : "";
    if (!trimmed) throw new ValidationError("Give the label some text.");
    if (trimmed.length > MAX_DAY_LABEL_LENGTH) {
      throw new ValidationError(`Keep labels to ${MAX_DAY_LABEL_LENGTH} characters.`);
    }
    if (!Array.isArray(dates) || dates.length === 0) throw new ValidationError("Pick at least one date.");
    // Only days the event actually has (inside its range, on its active weekdays). That set is
    // at most 366 dates, which also bounds how many one call can write.
    const eventDates = new Set(getDateColumns(band).map((c) => c.date));
    const unique = Array.from(new Set(dates));
    if (unique.some((d) => !eventDates.has(d))) {
      throw new ValidationError("You can only label days that are part of this event.");
    }

    await db
      .insert(bandDayLabels)
      .values(unique.map((date) => ({ bandId: band.id, date, label: trimmed })))
      .onConflictDoUpdate({
        target: [bandDayLabels.bandId, bandDayLabels.date],
        set: { label: trimmed },
      });

    revalidatePath(`/dashboard/bands/${bandId}`);
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

export async function removeDayLabel(bandId: string, date: string): Promise<ActionResult> {
  try {
    const band = await requireLeaderBand(bandId);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new ValidationError("Invalid date.");
    await db
      .delete(bandDayLabels)
      .where(and(eq(bandDayLabels.bandId, band.id), eq(bandDayLabels.date, date)));
    revalidatePath(`/dashboard/bands/${bandId}`);
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

/** Band leader: remove a member from the event. Their availability, passkeys and links go with them. */
export async function removeMember(bandId: string, memberId: string): Promise<ActionResult> {
  try {
    const band = await requireLeaderBand(bandId);
    if (!isUuid(memberId)) throw new ValidationError("Member not found.");
    const deleted = await db
      .delete(bandMembers)
      .where(and(eq(bandMembers.id, memberId), eq(bandMembers.bandId, band.id)))
      .returning({ id: bandMembers.id });
    if (deleted.length === 0) throw new ValidationError("Member not found.");
    revalidatePath("/dashboard");
    revalidatePath(`/dashboard/bands/${bandId}`);
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}

type GridShape = Pick<
  Band,
  "scheduleType" | "startDate" | "endDate" | "activeDays" | "timeSlotStart" | "timeSlotEnd" | "timeSlotMinutes"
>;

function gridCells(shape: GridShape): { dates: Set<string>; slots: Set<string> } {
  return { dates: new Set(getDateColumns(shape).map((c) => c.date)), slots: new Set(getTimeSlots(shape)) };
}

/**
 * Band leader, before saving new settings: how many saved answers that show
 * on the grid now would fall outside the proposed grid (and from how many
 * members). Nothing is deleted — the rows come back if the grid does.
 */
export async function previewHiddenResponses(
  bandId: string,
  input: BandSettingsInput
): Promise<ActionResult<{ responses: number; members: number }>> {
  try {
    const band = await requireLeaderBand(bandId);
    const errors = validateSettings(input);
    if (errors.length > 0) throw new ValidationError(errors[0]);

    const current = gridCells(band);
    const proposed = gridCells(input);
    const rows = await db
      .select({ memberId: availability.memberId, date: availability.date, timeSlot: availability.timeSlot })
      .from(availability)
      .innerJoin(bandMembers, eq(bandMembers.id, availability.memberId))
      .where(eq(bandMembers.bandId, band.id));

    let responses = 0;
    const members = new Set<string>();
    for (const row of rows) {
      const visibleNow = current.dates.has(row.date) && current.slots.has(row.timeSlot);
      const visibleAfter = proposed.dates.has(row.date) && proposed.slots.has(row.timeSlot);
      if (visibleNow && !visibleAfter) {
        responses += 1;
        members.add(row.memberId);
      }
    }
    return { ok: true, data: { responses, members: members.size } };
  } catch (err) {
    return toActionError(err);
  }
}
