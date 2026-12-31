import Link from "next/link";
import { OrePrice, ShopPhoto, ShopTags } from "@/app/_components/platform/ShopCard";
import { Button } from "@/components/ui/Button";
import { Status } from "@/components/ui/Status";
import type { WishlistEntry } from "@/lib/platform/orders";
import { availabilityOf, hoursOfWork } from "@/lib/platform/shop";

// One saved item as a row in the plate: the picture, kind, name and tags, the price at your level (the same Ore price as everywhere in the
// Shop), and a Remove button that is off until ordering opens. `noteId` names the sentence that says why. When `remove` is given
// (ordering is on) Remove is a real action.
export function WishlistRow({ entry, noteId, remove }: Readonly<{ entry: WishlistEntry; noteId: string; remove?: (formData: FormData) => Promise<void> }>) {
  const { item, price, lock } = entry;
  const { soldOut, left } = availabilityOf(item);
  return (
    <li className="ex-row ex-wish">
      <div className="ex-wish-row">
        <span className="ex-thumb">
          <ShopPhoto item={item} />
        </span>
        <div className="ex-main">
          <span className="ex-label">{item.kind}</span>
          <h3 className="ex-name">
            {item.offShelf ? item.name : <Link href={`/dashboard/shop/${item.id}`}>{item.name}</Link>}
          </h3>
          <ShopTags item={item} />
          {item.offShelf ? <p className="ex-wish-lock">Not in the shop right now.</p> : soldOut ? <p className="ex-wish-lock"><Status status="sold-out" /></p> : left !== null ? <p className="ex-wish-lock">{left} left</p> : null}
          {lock ? (
            <p className="ex-wish-lock">
              <Status status="locked" /> Needs {lock.track} LV.{lock.level}. {lock.hoursToGo} more approved hours in {lock.track} to unlock it.
            </p>
          ) : null}
        </div>
        <p className="ex-wish-price">
          {item.offShelf ? null : (
            <>
              <OrePrice base={price.base} final={price.final} />
              <span className="ex-label">{hoursOfWork(price.final)} H of work</span>
            </>
          )}
        </p>
        <div className="ex-wish-action">
          {remove ? (
            <form action={remove}>
              <input type="hidden" name="itemId" value={item.id} />
              <Button type="submit" variant="ghost" aria-label={`Remove ${item.name} from your wishlist`}>
                Remove
              </Button>
            </form>
          ) : (
            <Button disabled aria-label={`Remove ${item.name} from your wishlist`} aria-describedby={noteId}>
              Remove
            </Button>
          )}
        </div>
      </div>
    </li>
  );
}
