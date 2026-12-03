"use client";

import { useActionState, useCallback, useEffect, useRef, useState } from "react";
import type { FormState } from "@/lib/platform/actions";
import { BIO_MAX, HANDLE_MAX } from "@/lib/platform/profile";
import { saveProfile } from "@/lib/platform/profile-actions";
import { Button } from "@/components/ui/Button";
import { Dialog, DialogActions, DialogBody } from "@/components/ui/Dialog";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { InlineError } from "@/components/ui/InlineError";
import "./profile.css";

const idle: FormState = { status: "idle" };

// "Edit profile" and "Choose a handle" both open the one dialog through this event, as New project does.
export const OPEN_PROFILE_EDIT_EVENT = "loadout:open-profile-edit";
export const PROFILE_HEADING_ID = "profile-h1";

export function OpenProfileEditButton({ children, primary = false }: Readonly<{ children: React.ReactNode; primary?: boolean }>) {
  return (
    <Button variant={primary ? "primary" : "secondary"} onClick={() => window.dispatchEvent(new Event(OPEN_PROFILE_EDIT_EVENT))}>
      {children}
    </Button>
  );
}

type Saved = { handle: string | null; bio: string | null };

function ProfileForm({ saved, onSaved, onCancel }: { saved: Saved; onSaved: () => void; onCancel: () => void }) {
  const [state, action, pending] = useActionState(saveProfile, idle);
  // Both fields are controlled: React resets an uncontrolled form after a server action, which would wipe a rejected handle.
  const [handle, setHandle] = useState(saved.handle ?? "");
  const [bio, setBio] = useState(saved.bio ?? "");
  const form = useRef<HTMLFormElement>(null);

  const hError = state.status === "error" && state.field === "handle" ? state.message : undefined;
  const bError = state.status === "error" && state.field === "bio" ? state.message : undefined;

  useEffect(() => {
    if (state.status === "saved") onSaved();
  }, [state, onSaved]);

  // The first field with an error takes focus, so a keyboard user lands on what to fix.
  useEffect(() => {
    if (state.status !== "error") return;
    const target = state.field === "bio" ? "bio" : "handle";
    form.current?.querySelector<HTMLElement>(`[name="${target}"]`)?.focus();
  }, [state]);

  return (
    <form ref={form} action={action} className="pf-pr-form" noValidate>
      <DialogBody>
        <Field
          label="Handle"
          error={hError}
          hint={
            <>
              3 to 24 characters. Use a to z, 0 to 9, _ and -. Start with a letter. Use a handle, not your real name. Do not add your school or where you live.
              {saved.handle ? " Changing your handle changes your profile address." : ""}
            </>
          }
        >
          <Input name="handle" type="text" value={handle} onChange={(event) => setHandle(event.target.value)} maxLength={HANDLE_MAX} autoComplete="off" autoCapitalize="none" spellCheck={false} />
        </Field>
        <Field
          label="Bio (optional)"
          error={bError}
          hint={
            <>
              Up to {BIO_MAX} characters. Everyone signed in can read it. <span className="pf-prof-count">{bio.length} of {BIO_MAX}</span>
            </>
          }
        >
          <Textarea name="bio" value={bio} onChange={(event) => setBio(event.target.value)} maxLength={BIO_MAX} />
        </Field>
        <InlineError>{state.status === "error" && !state.field ? "Could not save. Try again." : undefined}</InlineError>
      </DialogBody>
      <DialogActions>
        <Button onClick={onCancel}>Cancel</Button>
        <Button type="submit" variant="primary" loading={pending} loadingLabel="Saving">
          Save changes
        </Button>
      </DialogActions>
    </form>
  );
}

// The profile dialog (handle and bio) and the "Profile saved." line. It stays mounted while the page refreshes, so the line
// and the focus move survive the save. The form is remounted each time the dialog closes, so it opens on the saved values.
export function ProfileEditDialog({ handle, bio }: Readonly<{ handle: string | null; bio: string | null }>) {
  const [isOpen, setIsOpen] = useState(false);
  const [openCount, setOpenCount] = useState(0);
  const [saved, setSaved] = useState(false);

  const open = useCallback(() => {
    setSaved(false);
    setIsOpen(true);
  }, []);
  const close = useCallback(() => setIsOpen(false), []);

  useEffect(() => {
    window.addEventListener(OPEN_PROFILE_EDIT_EVENT, open);
    return () => window.removeEventListener(OPEN_PROFILE_EDIT_EVENT, open);
  }, [open]);

  // After a save the button that opened the dialog may be gone (the choose-a-handle block), so focus goes to the page h1.
  const onSaved = useCallback(() => {
    setSaved(true);
    setIsOpen(false);
    window.setTimeout(() => document.getElementById(PROFILE_HEADING_ID)?.focus(), 60);
  }, []);

  return (
    <>
      <p className="pf-saved pf-prof-saved" role="status">{saved ? "Profile saved." : ""}</p>
      <Dialog
        open={isOpen}
        onClose={() => {
          setIsOpen(false);
          setOpenCount((count) => count + 1);
        }}
        title={handle ? "Edit profile" : "Choose a handle"}
        initialFocus='input[name="handle"]'
      >
        <ProfileForm key={openCount} saved={{ handle, bio }} onSaved={onSaved} onCancel={close} />
      </Dialog>
    </>
  );
}
