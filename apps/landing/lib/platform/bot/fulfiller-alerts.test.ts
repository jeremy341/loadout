import { describe, expect, test } from "bun:test";
import { parseAlertPut, parseAlertQuery } from "./fulfiller-alerts";

const url = (query: string) => new URL(`http://localhost/api/internal/bot/fulfiller-alerts${query}`);

describe("parseAlertQuery", () => {
  test("reads one person's Slack id", () => {
    expect(parseAlertQuery(url("?slackId=U12345678"))).toEqual({ ok: true, value: { slackId: "U12345678" } });
  });

  test("refuses a missing id, a channel id and any other parameter", () => {
    expect(parseAlertQuery(url("")).ok).toBe(false);
    expect(parseAlertQuery(url("?slackId=C12345678")).ok).toBe(false);
    expect(parseAlertQuery(url("?slackId=U12345678&extra=1")).ok).toBe(false);
  });
});

describe("parseAlertPut", () => {
  test("reads the id and the switch", () => {
    expect(parseAlertPut({ slackId: "U12345678", on: true })).toEqual({ ok: true, value: { slackId: "U12345678", on: true } });
    expect(parseAlertPut({ slackId: "W12345678", on: false })).toEqual({ ok: true, value: { slackId: "W12345678", on: false } });
  });

  test("refuses an unknown field, a non-boolean switch, a channel id and a body that is not an object", () => {
    expect(parseAlertPut({ slackId: "U12345678", on: true, extra: 1 }).ok).toBe(false);
    expect(parseAlertPut({ slackId: "U12345678", on: "yes" }).ok).toBe(false);
    expect(parseAlertPut({ slackId: "C12345678", on: true }).ok).toBe(false);
    expect(parseAlertPut({ slackId: "U12345678" }).ok).toBe(false);
    expect(parseAlertPut(["U12345678"]).ok).toBe(false);
    expect(parseAlertPut(null).ok).toBe(false);
  });
});
