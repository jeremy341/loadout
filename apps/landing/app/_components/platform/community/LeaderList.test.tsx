import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { rankRows } from "@/lib/platform/community";
import { LeaderList } from "./LeaderList";

const ROWS = rankRows([
  { handle: "juniper", hours: 14 }, { handle: "moss", hours: 11.5 }, { handle: "drillbit", hours: 9 },
  { handle: "pika-pike", hours: 9 }, { handle: "tinwren", hours: 4.5 },
]);
const draw = (you: string | null) => renderToStaticMarkup(<LeaderList rows={ROWS} range="week" label="This week" you={you} />);

describe("LeaderList", () => {
  test("the first three are cards and the rest rows, each handle opening that builder's page", () => {
    const html = draw(null);
    expect(html.match(/cm-top pf-paper/g)).toHaveLength(3);
    expect(html.match(/cm-row/g)).toHaveLength(2);
    expect(html).toContain('href="/dashboard/builders/juniper"');
    expect(html).toContain('href="/dashboard/builders/tinwren"');
    expect(html).not.toContain("data-you");
    expect(html).not.toContain(" H<");
    expect(html).toContain("11.5 M");
  });

  test("marks only the viewer's entry, with the distance to the next rank up", () => {
    const html = draw("drillbit");
    expect(html.match(/data-you="true"/g)).toHaveLength(1);
    expect(html).toContain('<span class="cm-you">you</span>');
    expect(html).toContain("2.5 M behind moss");
  });

  test("a tie is not behind the builder it ties with, and the leader is behind nobody", () => {
    expect(draw("pika-pike")).toContain("2.5 M behind moss");
    expect(draw("juniper")).not.toContain("behind");
  });
});
