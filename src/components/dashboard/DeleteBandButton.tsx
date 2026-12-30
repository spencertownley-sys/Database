"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { deleteBand } from "@/app/actions/bands";
import { Button, type ButtonProps } from "@/components/ui/button";
import { toast } from "@/components/ui/use-toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

/** Band leader: permanently delete an event after a confirmation step. */
export function DeleteBandButton({
  bandId,
  bandName,
  variant = "destructive",
  size,
  className,
}: {
  bandId: string;
  bandName: string;
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirmDelete() {
    setBusy(true);
    setError(null);
    const result = await deleteBand(bandId);
    if (!result.ok) {
      setBusy(false);
      setError(result.error);
      return;
    }
    setOpen(false);
    // The toaster lives in the root layout, so this survives the move to the dashboard.
    toast({ title: `Deleted “${bandName}”`, description: "The event and everyone's availability are gone." });
    router.push("/dashboard");
    router.refresh();
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" variant={variant} size={size} className={className}>
          <Trash2 className="h-4 w-4" />
          Delete event
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete “{bandName}”?</DialogTitle>
          <DialogDescription>
            Everyone&apos;s availability for this event is deleted and its links stop working. This
            can&apos;t be undone.
          </DialogDescription>
        </DialogHeader>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" onClick={confirmDelete} disabled={busy}>
            {busy ? "Deleting…" : "Delete event"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
