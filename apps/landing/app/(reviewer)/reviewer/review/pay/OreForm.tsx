import { DeskForm } from "../../fulfillment/DeskForm";
import { Field, Input, NativeSelect, Textarea } from "@/reviewer-dash/app/_ui/ui";
import { ORE_GRANT_MAX, ORE_REASON_MAX } from "@/lib/platform/ore-grant";
import { grantOre } from "./actions";
import "../../fulfillment/desk.css";

// Give or take back Ore. With a person fixed (their own page) the handle box is left out.
export function OreForm({ who }: { who?: string }) {
  return (
    <DeskForm action={grantOre} submit="Save Ore change" pending="Saving..." variant="outline" confirm="Change this balance now?">
      {who ? <input type="hidden" name="who" value={who} /> : null}
      <div className="flex flex-wrap gap-x-4 gap-y-3">
        {!who && (
          <div className="w-56">
            <Field label="Handle">
              <Input name="who" required maxLength={40} placeholder="@handle" />
            </Field>
          </div>
        )}
        <div className="w-40">
          <Field label="Give or take back">
            <NativeSelect name="direction" defaultValue="give">
              <option value="give">Give</option>
              <option value="deduct">Take back</option>
            </NativeSelect>
          </Field>
        </div>
        <div className="w-28">
          <Field label="Ore">
            <Input name="amount" type="number" min={1} max={ORE_GRANT_MAX} step={1} required />
          </Field>
        </div>
      </div>
      <div className="max-w-xl">
      <Field label="Reason" hint="The person sees this.">
        <Textarea name="reason" required rows={2} maxLength={ORE_REASON_MAX} />
      </Field>
      </div>
    </DeskForm>
  );
}
