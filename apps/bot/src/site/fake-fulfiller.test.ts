import { describe, expect, test } from "bun:test";
import { SiteError } from "../types";
import { createFakeSite } from "./fake";

const PERSON = "U0000000004";
const OUTSIDER = "U0000000009";

describe("the in-memory site: fulfiller order alerts", () => {
  test("a fulfiller's setting is stored and read back; the answer names the role", async () => {
    const site = createFakeSite({ fulfillers: [PERSON] });
    expect(await site.fulfillerAlert(PERSON)).toEqual({ fulfiller: true, on: false });
    expect(await site.setFulfillerAlert(PERSON, true)).toEqual({ on: true });
    expect(await site.fulfillerAlert(PERSON)).toEqual({ fulfiller: true, on: true });
    expect(await site.setFulfillerAlert(PERSON, false)).toEqual({ on: false });
    expect(await site.fulfillerAlert(PERSON)).toEqual({ fulfiller: true, on: false });
  });

  test("a person without the role reads as not a fulfiller, and a change is refused with not_fulfiller", async () => {
    const site = createFakeSite({ fulfillers: [PERSON] });
    expect(await site.fulfillerAlert(OUTSIDER)).toEqual({ fulfiller: false, on: false });
    const err = await site.setFulfillerAlert(OUTSIDER, true).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(SiteError);
    expect((err as SiteError).code).toBe("not_fulfiller");
    expect(await site.fulfillerAlert(OUTSIDER)).toEqual({ fulfiller: false, on: false });
  });
});
