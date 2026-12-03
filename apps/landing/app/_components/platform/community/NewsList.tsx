import Link from "next/link";
import { utcDay } from "@/app/_components/platform/community/dates";
import { COMMUNITY_HOME } from "@/lib/platform/community";
import type { NewsRow } from "@/lib/platform/community-data";

// Programme notes, one sheet each: the day beside the title, the title linking to the note, then the start of the note and its author.
// The full note is on its own page. headingLevel is 2 on the News page (the title is the page's first heading) and 3 under This Era.
export function NewsList({ items, headingLevel }: Readonly<{ items: readonly NewsRow[]; headingLevel: 2 | 3 }>) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <ol className="cm-news">
      {items.map((item) => (
        <li className="pf-paper" key={item.id}>
          <span className="cm-news-kind">
            <time dateTime={item.publishedAt.toISOString()}>{utcDay(item.publishedAt)}</time>
          </span>
          <div>
            <Heading className="pf-z-heading">
              <Link href={`${COMMUNITY_HOME}/news/${item.id}`}>{item.title}</Link>
            </Heading>
            <p className="cm-news-body">{item.body}</p>
            <p className="cm-when">{item.authorHandle ? `By ${item.authorHandle}` : "Team note"}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
