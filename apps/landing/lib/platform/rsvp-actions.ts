"use server";

// The RSVP toggle for events, in the shape of lib/platform/kudos-actions.ts: (previous state, FormData), a FormState out.
// The person acting is always the signed-in viewer, and a banned viewer never reaches this (the session refuses them). The
// write itself is one EventRsvp row at most per person and event (the unique pair in the schema), so a second press flips
// the first. The window rules (not ended, not stopped) are checked on the server just before the write (toggleRsvp in
// community-data.ts), so a stale page cannot push a late RSVP in; the check and the write are not one transaction, so an event that
// stops in the same instant can still take one. Revalidates every Community page that shows the live count: This Era (its next event), the Events list and the
// event's own page.
import { revalidatePath } from "next/cache";
import type { FormState } from "./actions";
import { toggleRsvp } from "./community-data";
import { admissionRefusal } from "./eligibility-gate";
import { requireWritableViewer } from "./session";

const NOT_FOUND: FormState = { status: "error", message: "That event is not taking RSVPs." };
// The form's eventId is raw input: only an id of the shape the ids are written in may become part of a path.
const EVENT_ID_SHAPE = /^[A-Za-z0-9_-]{1,64}$/;

export async function toggleRsvpAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const viewer = await requireWritableViewer();
  const notAdmitted = await admissionRefusal(viewer);
  if (notAdmitted) return { status: "error", message: notAdmitted };
  const raw = formData.get("eventId");
  const eventId = typeof raw === "string" ? raw : "";
  if (eventId === "") return NOT_FOUND;
  const result = await toggleRsvp(viewer.id, eventId);
  if (!result.ok) return { status: "error", message: result.message };
  revalidatePath("/dashboard/community");
  revalidatePath("/dashboard/community/events");
  if (EVENT_ID_SHAPE.test(eventId)) revalidatePath(`/dashboard/community/events/${eventId}`);
  return { status: "saved", message: result.going ? "You are going." : "RSVP taken back." };
}
