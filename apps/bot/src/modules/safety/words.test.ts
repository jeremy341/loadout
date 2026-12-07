import { expect, it } from "bun:test";
import { hasBannedWord } from "./words";

it("detects harmful words after normalization without matching harmless substrings", () => {
  for (const text of ["fuck", "ｆｕｃｋ", "fück", "shіt", "sh\u00ADit", "kys"]) expect(hasBannedWord(text)).toBe(true);
  for (const text of ["class", "pass", "hello", "shell", "shiitake", "bi-directional"]) expect(hasBannedWord(text)).toBe(false);
});
