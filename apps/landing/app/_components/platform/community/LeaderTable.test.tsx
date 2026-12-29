import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { rankRows } from "@/lib/platform/community";
import { LeaderTable } from "./LeaderTable";

const ROWS = rankRows([{ handle: "juniper", hours: 14 }, { handle: "drillbit", hours: 9 }]);
const draw = (you: string | null) => renderToStaticMarkup(<LeaderTable rows={ROWS} range="week" caption="This week" you={you} />);

describe("LeaderTable", () => {
  test("each handle opens that builder's page", () => {
    const html = draw(null);
    expect(html).toContain('href="/dashboard/builders/juniper"');
    expect(html).toContain('href="/dashboard/builders/drillbit"');
    expect(html).not.toContain("data-you");
  });

  test("marks only the viewer's row, in words too", () => {
    const html = draw("drillbit");
    expect(html.match(/data-you="true"/g)).toHaveLength(1);
    expect(html).toContain('<span class="cm-you"> you</span>');
  });
});
