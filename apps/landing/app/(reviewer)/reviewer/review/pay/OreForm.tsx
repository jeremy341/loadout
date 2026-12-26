import { DeskForm } from "../../fulfillment/DeskForm";
import { Field, Input, NativeSelect, Textarea } from "@/reviewer-dash/app/_ui/ui";
import { ORE_GRANT_MAX, ORE_REASON_MAX } from "@/lib/platform/ore-grant";
import { grantOre } from "./actions";
import "../../fulfillment/desk.css";

// Give or take back Ore. With a person fixed (their own page) the handle box is left out.
export function OreForm({ who }: { who?: string }) {
  return (
    <DeskForm action={grantOre} submit="Save Ore change" pending="Saving..." variant="outline" confirm="Change this balance now?">
      {who ? (
        <input type="hidden" name="who" value={who} />
      ) : (
        <Field label="Handle">
          <Input name="who" required maxLength={40} placeholder="@handle" />
        </Field>
      )}
      <Field label="Give or take back">
        <NativeSelect name="direction" defaultValue="give">
          <option value="give">Give</option>
          <option value="deduct">Take back</option>
        </NativeSelect>
      </Field>
      <Field label="Ore">
        <Input name="amount" type="number" min={1} max={ORE_GRANT_MAX} step={1} required />
      </Field>
      <Field label="Reason" hint="The person sees this.">
        <Textarea name="reason" required rows={2} maxLength={ORE_REASON_MAX} />
      </Field>
    </DeskForm>
  );
}
