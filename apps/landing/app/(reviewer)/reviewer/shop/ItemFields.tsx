// The fields of a shop item, shared by the add form on Shop and the edit form on Item details.
import { TRACKS } from "@/lib/platform/progress";
import { ITEM_BLURB_MAX, ITEM_KIND_MAX, ITEM_NAME_MAX } from "@/lib/platform/shop-item-rules";
import { Checkbox, Field, Input, NativeSelect, Textarea } from "@/reviewer-dash/app/_ui/ui";

export type ItemValues = { name: string; kind: string; blurb: string; tracks: string[]; delivery: string; limited: boolean };

export function ItemFields({ values, kinds, listId }: { values?: ItemValues; kinds: string[]; listId: string }) {
  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Name">
          <Input name="name" required maxLength={ITEM_NAME_MAX} defaultValue={values?.name} />
        </Field>
        <Field label="Kind">
          <Input name="kind" required maxLength={ITEM_KIND_MAX} list={listId} defaultValue={values?.kind} />
        </Field>
        <datalist id={listId}>
          {kinds.map((kind) => (
            <option key={kind} value={kind} />
          ))}
        </datalist>
      </div>
      <Field label="Description">
        <Textarea name="blurb" rows={2} maxLength={ITEM_BLURB_MAX} defaultValue={values?.blurb} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <span className="hc-label">
            Tracks <span className="hc-label-hint">None ticked means General.</span>
          </span>
          <div className="hc-panel grid grid-cols-2 gap-x-4 gap-y-2">
            {TRACKS.map((track) => (
              <Checkbox key={track} name="tracks" value={track} label={track} defaultChecked={values?.tracks.includes(track)} />
            ))}
          </div>
        </div>
        <Field label="Delivery">
          <NativeSelect name="delivery" defaultValue={values?.delivery ?? "parcel"}>
            <option value="parcel">Posted as a parcel</option>
            <option value="digital">Sent as a link or code</option>
          </NativeSelect>
        </Field>
      </div>
      <Checkbox name="limited" value="1" defaultChecked={values?.limited} label="Limited: show how many are left" />
    </>
  );
}

export function SilentBox() {
  // The padding keeps the box a 24px target clear of whatever follows it.
  return <Checkbox name="silent" value="1" label="Save silently (no shop channel post)" className="py-1.5" />;
}
