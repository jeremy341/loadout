import Link from "next/link";
import { utcDay } from "@/app/_components/platform/community/dates";
import { COMMUNITY_HOME } from "@/lib/platform/community";
import type { NewsRow } from "@/lib/platform/community-data";

// Programme notes on the News page, one ruled row each: the day, the title (a link to the note) over its author, then the start of the
// note. The rows are a plate and the three parts stand side by side on a wide screen.
export function NewsList({ items }: Readonly<{ items: readonly NewsRow[] }>) {
  return (
    <ol className="cm-news pf-plate">
      {items.map((item) => (
        <li key={item.id}>
          <span className="cm-news-kind">
            <time dateTime={item.publishedAt.toISOString()}>{utcDay(item.publishedAt)}</time>
          </span>
          <div>
            <h2 className="pf-z-heading">
              <Link href={`${COMMUNITY_HOME}/news/${item.id}`}>{item.title}</Link>
            </h2>
            <p className="cm-when">{item.authorHandle ? `By ${item.authorHandle}` : "Team note"}</p>
          </div>
          <p className="cm-news-body">{item.body}</p>
        </li>
      ))}
    </ol>
  );
}

// The same notes under This Era: only the title and the day.
export function NewsLines({ items }: Readonly<{ items: readonly NewsRow[] }>) {
  return (
    <ol className="cm-era-lines">
      {items.map((item) => (
        <li key={item.id}>
          <h3>
            <Link href={`${COMMUNITY_HOME}/news/${item.id}`}>{item.title}</Link>
          </h3>
          <time dateTime={item.publishedAt.toISOString()}>{utcDay(item.publishedAt)}</time>
        </li>
      ))}
    </ol>
  );
}
