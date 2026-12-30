"use server";

import { revalidatePath } from "next/cache";
import { sql, or, and, eq } from "drizzle-orm";
import { db } from "@/db";
import { availability, bandMembers, bands } from "@/db/schema";
import { AVAILABILITY_STATUSES, type AvailabilityStatus } from "@/lib/constants";
import { toActionError } from "./helpers";
import { ValidationError, type ActionResult } from "@/lib/action-errors";
import { isUuid } from "@/lib/uuid";
import { enforceActionLimits } from "@/lib/action-limits";
import { getDateColumns, getTimeSlots } from "@/lib/band-settings";
import { MAX_GRID_CELLS } from "@/lib/band-validation";

export interface AvailabilityUpdate {
  date: string; // yyyy-MM-dd
  timeSlot: string; // "HH:MM" or ALL_DAY_SLOT
  /** null clears the cell entirely (deletes the row) instead of setting a status. */
  status: AvailabilityStatus | null;
}

async function requireMember(slug: string, token: string) {
  if (!isUuid(token)) throw new ValidationError("That link doesn't look right.");
  const band = await db.query.bands.findFirst({ where: eq(bands.slug, slug) });
  if (!band) throw new ValidationError("That link doesn't look right.");
  const member = await db.query.bandMembers.findFirst({
    where: and(eq(bandMembers.memberToken, token), eq(bandMembers.bandId, band.id)),
  });
  if (!member) throw new ValidationError("That link doesn't look right.");
  return { band, member };
}

/** Rows per INSERT/DELETE statement: 5 bind parameters a row stays far below Postgres's 65,535. */
const CHUNK = 1000;

function chunks<T>(items: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += CHUNK) out.push(items.slice(i, i + CHUNK));
  return out;
}

/**
 * Validates the member token, then upserts all cell changes in one
 * transaction. Every update must be a cell of the band's current grid (its
 * active dates x its time slots), so a client can't write arbitrary rows.
 */
export async function setAvailabilityBulk(
  slug: string,
  token: string,
  updates: AvailabilityUpdate[]
): Promise<ActionResult> {
  try {
    if (!Array.isArray(updates)) throw new ValidationError("Nothing to save.");
    const { band, member } = await requireMember(slug, token);
    if (updates.length === 0) return { ok: true };

    const dates = new Set(getDateColumns(band).map((c) => c.date));
    const slots = new Set(getTimeSlots(band));
    if (updates.length > Math.min(dates.size * slots.size, MAX_GRID_CELLS)) {
      throw new ValidationError("That's more changes than this event has boxes. Reload the page and try again.");
    }

    await enforceActionLimits(["availabilityPerMember"], { availabilityPerMember: member.id });

    // One entry per cell (the last one wins), so the upsert never touches a row twice.
    const byCell = new Map<string, AvailabilityUpdate>();
    for (const u of updates) {
      if (u?.status != null && !AVAILABILITY_STATUSES.includes(u.status)) {
        throw new ValidationError("Unknown availability status.");
      }
      if (!dates.has(u?.date) || !slots.has(u?.timeSlot)) {
        throw new ValidationError("Some of those times aren't part of this event anymore. Reload the page and try again.");
      }
      byCell.set(`${u.date} ${u.timeSlot}`, { date: u.date, timeSlot: u.timeSlot, status: u.status ?? null });
    }
    const cells = Array.from(byCell.values());

    const sets = cells.filter((u) => u.status !== null) as (AvailabilityUpdate & {
      status: AvailabilityStatus;
    })[];
    const clears = cells.filter((u) => u.status === null);

    const now = new Date();
    await db.transaction(async (tx) => {
      for (const chunk of chunks(sets)) {
        // Multi-row insert with onConflictDoUpdate; each row keeps its own new
        // status via a reference to the excluded (proposed) row.
        await tx
          .insert(availability)
          .values(
            chunk.map((u) => ({
              memberId: member.id,
              date: u.date,
              timeSlot: u.timeSlot,
              status: u.status,
              updatedAt: now,
            }))
          )
          .onConflictDoUpdate({
            target: [availability.memberId, availability.date, availability.timeSlot],
            set: { status: sql`excluded.status`, updatedAt: now },
          });
      }

      for (const chunk of chunks(clears)) {
        // A true unset: delete the row entirely rather than storing a status,
        // so the cell reverts to "not yet responded" instead of some value.
        await tx.delete(availability).where(
          and(
            eq(availability.memberId, member.id),
            or(
              ...chunk.map((u) =>
                and(eq(availability.date, u.date), eq(availability.timeSlot, u.timeSlot))
              )
            )
          )
        );
      }
    });

    revalidatePath(`/a/${slug}/${token}`);
    revalidatePath(`/dashboard`);
    return { ok: true };
  } catch (err) {
    return toActionError(err);
  }
}
