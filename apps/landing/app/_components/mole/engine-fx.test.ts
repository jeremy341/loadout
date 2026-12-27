import { expect, test } from "bun:test";
import { MoleEngine } from "./engine";

type Use = { el: { style: Record<string, string> }; live: () => boolean; done: () => void };
type Fx = { fxElement: (name: string) => Use; hideFx: (el: Use["el"]) => void };

function engine() {
  const added: number[] = [];
  const fake = Object.create(MoleEngine.prototype) as Record<string, unknown>;
  Object.assign(fake, { fxIdle: [], fxShown: new Map(), fxUses: 0, scale: 2, layer: { append: (...els: unknown[]) => added.push(els.length) } });
  return { fx: fake as unknown as Fx, shown: fake.fxShown as Map<unknown, number>, added };
}

function withDocument(run: () => void) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "document");
  Object.defineProperty(globalThis, "document", { configurable: true, value: { createElement: () => ({ style: {}, className: "" }) } });
  try { run(); } finally {
    if (previous) Object.defineProperty(globalThis, "document", previous);
    else Reflect.deleteProperty(globalThis, "document");
  }
}

test("effects reuse hidden elements instead of adding one to the page each time", () => withDocument(() => {
  const { fx, shown, added } = engine();
  for (let i = 0; i < 50; i++) {
    const use = fx.fxElement("dirt1");
    expect(use.el.style.display).toBe("");
    use.done();
    expect(use.el.style.display).toBe("none");
  }
  expect(added).toEqual([8]);
  expect(shown.size).toBe(0);
}));

test("a late end of an earlier use leaves the effect that is shown now alone", () => withDocument(() => {
  const { fx, shown } = engine();
  const first = fx.fxElement("dust1");
  fx.hideFx(first.el);
  const second = fx.fxElement("heartSmall");
  expect(second.el).toBe(first.el);
  first.done();
  expect(first.live()).toBe(false);
  expect(second.live()).toBe(true);
  expect(second.el.style.display).toBe("");
  expect(shown.size).toBe(1);
}));
