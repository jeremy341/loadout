import { describe, expect, it } from "bun:test";
import { optionLines } from "@/components/ui/optionLines";

describe("optionLines", () => {
  it("gives one line per option, through lists, fragments and option groups", () => {
    const lines = optionLines([
      <option key="all" value="">All tracks</option>,
      <>
        {["Tools", "Hardware"].map((name) => <option key={name}>{name}</option>)}
      </>,
      <optgroup key="size" label="Sizes">
        <option value="10">{10} per page</option>
      </optgroup>,
      false,
    ]);
    expect(lines).toBe("All tracks\nTools\nHardware\n10 per page");
  });
  it("is empty without options", () => {
    expect(optionLines(null)).toBe("");
  });
});
