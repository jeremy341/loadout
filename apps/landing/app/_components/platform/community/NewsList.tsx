import Link from "next/link";
import { utcDay } from "@/app/_components/platform/community/dates";
import { COMMUNITY_HOME } from "@/lib/platform/community";
import type { NewsRow } from "@/lib/platform/community-data";

// Programme notes, one ruled row each: the day, the title (a link to the note) over its author, then the start of the note. On the News
// page the rows are a plate and the three parts stand side by side on a wide screen.
// headingLevel is 2 on the News page (the title is the page's first heading) and 3 under This Era.
export function NewsList({ items, headingLevel }: Readonly<{ items: readonly NewsRow[]; headingLevel: 2 | 3 }>) {
  const Heading = headingLevel === 2 ? "h2" : "h3";
  return (
    <ol className={headingLevel === 2 ? "cm-news pf-plate" : "cm-news"}>
      {items.map((item) => (
        <li key={item.id}>
          <span className="cm-news-kind">
            <time dateTime={item.publishedAt.toISOString()}>{utcDay(item.publishedAt)}</time>
          </span>
          <div>
            <Heading className="pf-z-heading">
              <Link href={`${COMMUNITY_HOME}/news/${item.id}`}>{item.title}</Link>
            </Heading>
            <p className="cm-when">{item.authorHandle ? `By ${item.authorHandle}` : "Team note"}</p>
          </div>
          <p className="cm-news-body">{item.body}</p>
        </li>
      ))}
    </ol>
  );
}
