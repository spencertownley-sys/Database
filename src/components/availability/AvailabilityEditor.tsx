import { DateAvailabilityGrid } from "@/components/availability/DateAvailabilityGrid";
import { StatusLegend } from "@/components/availability/StatusLegend";
import { todayInTimeZone } from "@/lib/grid-layout";
import type { DateColumn, MemberGrid } from "@/types";

export function AvailabilityEditor({
  slug,
  token,
  dateColumns,
  timeSlots,
  grid,
  timezone,
}: {
  slug: string;
  token: string;
  dateColumns: DateColumn[];
  timeSlots: string[];
  grid: MemberGrid;
  /** The band's timezone, which decides which dates have already passed. */
  timezone: string;
}) {
  return (
    <section className="rounded-xl border bg-card p-4 sm:p-6">
      <h2 className="mb-4 font-semibold">Your availability</h2>
      <DateAvailabilityGrid
        slug={slug}
        token={token}
        dateColumns={dateColumns}
        timeSlots={timeSlots}
        initialGrid={grid}
        today={todayInTimeZone(timezone)}
      />
      <StatusLegend className="mt-4" />
    </section>
  );
}
