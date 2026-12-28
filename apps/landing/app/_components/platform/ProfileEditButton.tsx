"use client";

import { Button } from "@/components/ui/Button";

// "Edit profile" and "Choose a handle" both open the one dialog (ProfileEditDialog) through this event.
export const OPEN_PROFILE_EDIT_EVENT = "loadout:open-profile-edit";
export const PROFILE_HEADING_ID = "profile-h1";

export function OpenProfileEditButton({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <Button variant="primary" onClick={() => window.dispatchEvent(new Event(OPEN_PROFILE_EDIT_EVENT))}>
      {children}
    </Button>
  );
}
