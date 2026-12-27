import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { AiCutLine } from "@/reviewer-dash/app/_components/TeamHours";

// 8h claimed, half of it AI: the cut leaves 5.3h.
const line = (credit: number, aiHours = 4) => renderToStaticMarkup(<AiCutLine claimed={8} aiHours={aiHours} available={4} credit={credit} most={8} onSet={() => {}} />);

describe("the auto-deflation note's button", () => {
  it("undoes the cut while the box holds it, and offers it again once the box holds the full hours", () => {
    expect(line(5.3)).toContain("Undo");
    expect(line(8, 0)).toContain("Deflate 2.7h");
  });
  it("offers nothing over a figure the reviewer set themselves", () => {
    for (const own of [3, 7]) {
      expect(line(own)).toContain("Hackatime reports 50");
      expect(line(own)).not.toContain("<button");
    }
  });
});
