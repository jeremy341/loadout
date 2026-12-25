import { describe, expect, test } from "bun:test";
import { pollWhileVisible } from "./pollWhileVisible";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function fakePage(state: "visible" | "hidden") {
  const target = new EventTarget();
  const page = {
    visibilityState: state as DocumentVisibilityState,
    addEventListener: target.addEventListener.bind(target),
    removeEventListener: target.removeEventListener.bind(target),
    set(next: "visible" | "hidden") {
      page.visibilityState = next;
      target.dispatchEvent(new Event("visibilitychange"));
    },
  };
  return page;
}

describe("pollWhileVisible", () => {
  test("asks nothing while hidden, reads at once when shown again, and stops", async () => {
    let reads = 0;
    const page = fakePage("hidden");
    const stop = pollWhileVisible(async () => void reads++, 20, page);
    await wait(60);
    expect(reads).toBe(0);
    page.set("visible");
    expect(reads).toBe(1);
    await wait(70);
    expect(reads).toBeGreaterThan(1);
    page.set("hidden");
    const paused = reads;
    await wait(60);
    expect(reads).toBe(paused);
    stop();
    page.set("visible");
    await wait(60);
    expect(reads).toBe(paused);
  });

  test("a read still in flight when the tab comes back does not start a second timer", async () => {
    let reads = 0;
    const page = fakePage("visible");
    const stop = pollWhileVisible(async () => {
      reads++;
      await wait(50);
    }, 5, page);
    await wait(20);
    page.set("hidden");
    page.set("visible");
    page.set("visible");
    expect(reads).toBe(1);
    stop();
  });
});
