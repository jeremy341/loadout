"use client";

import type { FormState } from "@/lib/platform/actions";

export function FormStatus({ state }: { state: FormState }) {
  if (state.status === "error") return <p className="pf-error" role="alert">{state.message}</p>;
  if (state.status === "saved") return <p className="pf-saved" role="status">{state.message}</p>;
  return null;
}
