import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { FraudNoteCard } from "@/reviewer-dash/app/_components/FraudNote";

const row = (status: string, score: number, detail: object) => ({ id: "c", projectId: "p", kind: "robert", status, score, summary: "", detail, checkedAt: new Date() }) as never;

describe("FraudNoteCard", () => {
  test("shows the score and the note as plain text", () => {
    const html = renderToStaticMarkup(<FraudNoteCard row={row("flagged", 3, { note: "Deflate 2h <b>now</b>" })} />);
    expect(html).toContain("Fraud review · 3/10");
    expect(html).toContain("Deflate 2h &lt;b&gt;now&lt;/b&gt;");
  });

  test("says when there is no note", () => {
    expect(renderToStaticMarkup(<FraudNoteCard row={row("cleared", 8, {})} />)).toContain("No note was left.");
  });
});
