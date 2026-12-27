import { utcDay } from "@/app/_components/platform/community/dates";
import type { NewsRow } from "@/lib/platform/community-data";

const OPEN_NOTES = 3;

// Programme notes, newest first, each in full: there is no page behind a note. The newest few are open and the rest are under
// "Earlier notes". A blank line in a note starts a new paragraph.
export function NewsList({ items }: Readonly<{ items: readonly NewsRow[] }>) {
  if (items.length === 0) return <p className="cm-empty">No news yet.</p>;

  const earlier = items.slice(OPEN_NOTES);
  return (
    <>
      <Notes items={items.slice(0, OPEN_NOTES)} />
      {earlier.length > 0 ? (
        <details className="cm-earlier">
          <summary>Earlier notes ({earlier.length})</summary>
          <Notes items={earlier} />
        </details>
      ) : null}
    </>
  );
}

function Notes({ items }: Readonly<{ items: readonly NewsRow[] }>) {
  return (
    <ol className="cm-news">
      {items.map((item) => (
        <li key={item.id} id={`news-${item.id}`}>
          <article>
            <h3 className="pf-z-heading">{item.title}</h3>
            <p className="cm-when">
              <time dateTime={item.publishedAt.toISOString()}>{utcDay(item.publishedAt)}</time> &middot; {item.authorHandle ? `By ${item.authorHandle}` : "Team note"}
            </p>
            {item.body
              .split(/\n\s*\n/)
              .filter((text) => text.trim() !== "")
              .map((text, index) => (
                <p key={index} className="cm-news-body">{text}</p>
              ))}
          </article>
        </li>
      ))}
    </ol>
  );
}
