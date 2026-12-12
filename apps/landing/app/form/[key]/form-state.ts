export type FormActionState =
  | { status: "idle" }
  | { status: "saved" | "already-submitted" | "closed" }
  | { status: "invalid"; errors: Array<string | undefined>; message?: string }
  | { status: "error"; message: string };
