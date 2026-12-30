import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/auth";
import { getBandForLeader } from "@/db/queries/bands";
import { getDateColumns, getTimeSlots, describeSchedule, describeEvent, timezoneLabel } from "@/lib/band-settings";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { AggregateDateGrid } from "@/components/availability/AggregateDateGrid";
import { StatusLegend } from "@/components/availability/StatusLegend";
import { CopyLinkButton } from "@/components/shared/CopyLinkButton";
import { DayLabelsEditor } from "@/components/dashboard/DayLabelsEditor";
import { RejoinLinkButton } from "@/components/dashboard/RejoinLinkButton";
import { RemoveMemberButton } from "@/components/dashboard/RemoveMemberButton";
import { DeleteBandButton } from "@/components/dashboard/DeleteBandButton";
import { BestTimes } from "@/components/dashboard/BestTimes";
import { Badge } from "@/components/ui/badge";
import { ALL_DAY_SLOT } from "@/lib/constants";
import { rankBestTimes, slotsNeeded, todayInTimeZone } from "@/lib/best-times";
import { Pencil } from "lucide-react";

/** "2 hours", "90 minutes"; with `adjective`, "2-hour", "90-minute". */
function durationLabel(minutes: number, adjective = false): string {
  const [n, unit] = minutes % 60 === 0 ? [minutes / 60, "hour"] : [minutes, "minute"];
  if (adjective) return `${n}-${unit}`;
  return `${n} ${unit}${n === 1 ? "" : "s"}`;
}

/** "Nov 3" in the band's time zone (with the year if it isn't this year). */
function formatInTimeZone(date: Date, timeZone: string): string {
  const opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric", timeZone };
  const year = (d: Date) => new Intl.DateTimeFormat("en-US", { year: "numeric", timeZone }).format(d);
  if (year(date) !== year(new Date())) opts.year = "numeric";
  return new Intl.DateTimeFormat("en-US", opts).format(date);
}

export default async function BandDetailPage({ params }: { params: Promise<{ bandId: string }> }) {
  const { bandId } = await params;
  const profile = await getCurrentProfile();
  if (!profile) redirect("/login");

  const band = await getBandForLeader(bandId, profile.id);
  if (!band) notFound();

  const dateColumns = getDateColumns(band, band.dayLabels);
  const timeSlots = getTimeSlots(band);
  const waiting = band.members.filter((m) => !m.responseCount).length;
  const cellCount = dateColumns.length * timeSlots.length;
  const allDay = timeSlots.length === 1 && timeSlots[0] === ALL_DAY_SLOT;
  const bestTimes = rankBestTimes({
    aggregate: band.aggregate,
    dateColumns,
    timeSlots,
    slotMinutes: band.timeSlotMinutes,
    durationMinutes: band.eventDurationMinutes,
    today: todayInTimeZone(band.timezone),
  });
  const runSlots = allDay ? 1 : slotsNeeded(band.eventDurationMinutes, band.timeSlotMinutes, timeSlots.length);
  const windowMinutes = timeSlots.length * band.timeSlotMinutes;
  const runNote = allDay
    ? null
    : band.eventDurationMinutes > windowMinutes
      ? `Your event (${durationLabel(band.eventDurationMinutes)}) is longer than the time window, so each option covers the whole window.`
      : runSlots > 1
        ? `Each option is a ${durationLabel(runSlots * band.timeSlotMinutes, true)} block, counting only people free for all of it.`
        : null;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight">{band.name}</h1>
          {band.description && <p className="mt-1 text-muted-foreground">{band.description}</p>}
          <p className="mt-2 text-sm text-muted-foreground">
            {describeSchedule(band)} &middot; {timezoneLabel(band.timezone)}
            {describeEvent(band) ? ` · ${describeEvent(band)}` : ""}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {band.members.length} member{band.members.length === 1 ? "" : "s"}
            {waiting > 0 && ` · ${waiting} ${waiting === 1 ? "hasn't" : "haven't"} responded`}
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm">
            <Link href={`/dashboard/bands/${band.id}/edit`}>
              <Pencil className="h-4 w-4" />
              Edit event
            </Link>
          </Button>
          <DeleteBandButton
            bandId={band.id}
            bandName={band.name}
            variant="outline"
            size="sm"
            className="text-destructive hover:bg-destructive/10 hover:text-destructive"
          />
        </div>
      </div>

      {band.members.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Best times</CardTitle>
          </CardHeader>
          <CardContent>
            <BestTimes
              bestTimes={bestTimes}
              memberCount={band.members.length}
              slotMinutes={band.timeSlotMinutes}
              runNote={runNote}
            />
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Invite link</CardTitle>
        </CardHeader>
        <CardContent>
          <CopyLinkButton path={`/join/${band.slug}`} shareTitle={`Mark your availability for ${band.name}`} />
          <p className="mt-2 text-sm text-muted-foreground">
            Send this to your bandmates. They&apos;ll enter their name and mark their availability
            — no account needed.
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Label specific dates</CardTitle>
        </CardHeader>
        <CardContent>
          <DayLabelsEditor
            bandId={band.id}
            minDate={band.startDate}
            maxDate={band.endDate}
            activeDays={band.activeDays ?? [0, 1, 2, 3, 4, 5, 6]}
            dayLabels={band.dayLabels}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">When the band overlaps</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <AggregateDateGrid
            grid={band.aggregate}
            dateColumns={dateColumns}
            timeSlots={timeSlots}
            memberCount={band.members.length}
          />
          <StatusLegend />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Members</CardTitle>
        </CardHeader>
        <CardContent>
          {band.members.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No one has joined yet — share the link above.
            </p>
          ) : (
            <ul className="space-y-3">
              {band.members.map((member) => {
                const responses = member.responseCount ?? 0;
                return (
                  <li key={member.id} className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-medium">{member.name}</span>
                      {member.instrument && (
                        <span className="text-xs text-muted-foreground">{member.instrument}</span>
                      )}
                      {responses === 0 && (
                        <Badge variant="secondary" className="font-normal">
                          No availability yet
                        </Badge>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      {responses > 0 && (
                        <span className="text-xs text-muted-foreground">
                          {responses} of {cellCount} answered
                          {member.lastAnsweredAt &&
                            ` · updated ${formatInTimeZone(member.lastAnsweredAt, band.timezone)}`}
                        </span>
                      )}
                      <RejoinLinkButton bandId={band.id} memberId={member.id} memberName={member.name} />
                      <RemoveMemberButton bandId={band.id} memberId={member.id} memberName={member.name} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
