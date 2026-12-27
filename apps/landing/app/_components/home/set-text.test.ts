import { expect, test } from "bun:test";
import { setText } from "./set-text";

function element(...children: { nodeType: number; nodeValue: string | null }[]) {
  const swaps: string[] = [];
  const fake = {
    children,
    get firstChild() { return this.children[0] ?? null; },
    get lastChild() { return this.children[this.children.length - 1] ?? null; },
    set textContent(text: string) { swaps.push(text); this.children = [{ nodeType: 3, nodeValue: text }]; },
  };
  return { fake: fake as unknown as HTMLElement, swaps };
}

test("a lone text node is kept and changed in place, also when the text becomes empty", () => {
  const node = { nodeType: 3, nodeValue: "one" };
  const { fake, swaps } = element(node);
  setText(fake, "two");
  expect(node.nodeValue).toBe("two");
  setText(fake, "");
  expect(node.nodeValue).toBe("");
  expect(fake.firstChild as unknown).toBe(node);
  expect(swaps).toEqual([]);
});

test("markup or an empty element is replaced once, and later writes keep that text node", () => {
  for (const { fake, swaps } of [element(), element({ nodeType: 1, nodeValue: null }), element({ nodeType: 3, nodeValue: "a" }, { nodeType: 1, nodeValue: null })]) {
    setText(fake, "first");
    setText(fake, "second");
    expect(swaps).toEqual(["first"]);
    expect(fake.firstChild?.nodeValue).toBe("second");
  }
});
