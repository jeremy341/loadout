"use client";

import { useActionState } from "react";
import { setDisplayName } from "@/app/(platform)/dashboard/(shell)/settings/actions";
import { Button } from "@/components/ui/Button";
import { Field, Input } from "@/components/ui/Field";
import { NAME_MAX, NAME_MIN } from "@/lib/platform/name-limits";

export function NameForm({ name }: Readonly<{ name: string }>) {
  const [result, action, pending] = useActionState(setDisplayName, null);
  return (
    <form action={action} className="pf-form">
      <Field id="display-name" label="Name" error={result && !result.ok ? result.message : null}>
        <Input name="name" defaultValue={name} required minLength={NAME_MIN} maxLength={NAME_MAX} autoComplete="nickname" />
      </Field>
      <Button type="submit" loading={pending} loadingLabel="Saving">Save name</Button>
      <p className="sa-hint" role="status">{result?.ok ? "Name saved." : ""}</p>
    </form>
  );
}
