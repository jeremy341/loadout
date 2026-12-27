import { describe, expect, test } from "bun:test";
import { serverIsNewer } from "./draftChoice";

describe("which unsent notes to open", () => {
  test("the copy written last", () => {
    expect(serverIsNewer({ savedAt: 1 }, { savedAt: 2 })).toBe(true);
    expect(serverIsNewer({ savedAt: 2 }, { savedAt: 1 })).toBe(false);
    expect(serverIsNewer({ savedAt: 2 }, { savedAt: 2 })).toBe(false);
  });
  test("a browser copy from before times were kept gives way; a server copy without one does not", () => {
    expect(serverIsNewer({}, { savedAt: 1 })).toBe(true);
    expect(serverIsNewer({}, {})).toBe(false);
    expect(serverIsNewer({ savedAt: 1 }, null)).toBe(false);
  });
});
