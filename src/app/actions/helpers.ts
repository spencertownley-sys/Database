// Plain server-side helpers shared by the action modules. Deliberately not a
// "use server" module, so these are not exposed as callable Server Actions.
import { getCurrentProfile } from "@/lib/auth";
import { ValidationError, type ActionResult } from "@/lib/action-errors";
import type { Profile } from "@/types";

export async function requireProfile(): Promise<Profile> {
  const profile = await getCurrentProfile();
  if (!profile) throw new Error("Not authenticated");
  return profile;
}

export async function toActionError(err: unknown): Promise<ActionResult<never>> {
  console.error(err);
  if (err instanceof ValidationError) {
    return { ok: false, error: err.message };
  }
  if (err instanceof Error && err.message === "Not authenticated") {
    return { ok: false, error: "You must be signed in." };
  }
  return { ok: false, error: "Something went wrong. Please try again." };
}
