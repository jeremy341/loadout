import { describe, expect, test } from "bun:test";
import { dataScopeFor, visibleNote } from "./dataScope";

describe("dataScopeFor", () => {
  test("Operations says it is saved, not sample", () => {
    const scope = dataScopeFor("/operations");
    expect(scope?.kind).toBe("saved");
    expect(scope?.text).toContain("audit history");
  });

  test("a saved page draws no note", () => {
    for (const path of ["/operations", "/review/age-exceptions", "/fulfillers", "/news", "/shop"]) expect(visibleNote(path, true), path).toBeNull();
  });

  test("pages that can list invented rows are labelled when this server has samples, and not otherwise", () => {
    for (const path of ["/review", "/projects", "/bans", "/reports", "/events", "/forms", "/tickets", "/players", "/no-such-page"]) {
      expect(visibleNote(path, true)?.label, path).toBe("Sample data");
      expect(visibleNote(path, false), path).toBeNull();
    }
  });

  test("the Budget read-only warning about invented figures always shows", () => {
    for (const samples of [true, false]) expect(visibleNote("/budget", samples)?.text).toContain("invented");
  });

  test("ship pages are mixed: real reviews and sample ships", () => {
    for (const path of ["/review", "/review/2041", "/review/stats", "/review/spot-check", "/projects", "/projects/2041"]) {
      expect(dataScopeFor(path)?.kind).toBe("mixed");
    }
  });

  test("pay and erasure draw their own preview note, and built-in macros are not sample rows", () => {
    for (const path of ["/review/pay", "/review/macros", "/review/erasure"]) expect(dataScopeFor(path), path).toBeNull();
  });

  test("age exceptions identify their database writes and audit trail", () => {
    const scope = dataScopeFor("/review/age-exceptions");
    expect(scope?.kind).toBe("saved");
    expect(scope?.text).toContain("database");
    expect(scope?.text).toContain("audit");
  });

  test("tickets and news are saved, and the Overview leaves its note to the figures", () => {
    expect(dataScopeFor("/tickets")?.text).toContain("sample tickets");
    expect(dataScopeFor("/news")?.kind).toBe("saved");
    expect(dataScopeFor("/")).toBeNull();
  });

  test("Community Goals says its participant-facing rows are saved", () => {
    expect(dataScopeFor("/community-goals")?.kind).toBe("saved");
    expect(dataScopeFor("/community-goals")?.text).toContain("participant Community page");
  });

  test("pages that carry their own notice get none", () => {
    expect(dataScopeFor("/notify")).toBeNull();
    expect(dataScopeFor("/review/guidelines")).toBeNull();
    for (const path of ["/admins", "/reviewers", "/reviewers/lintel", "/ideas"]) expect(dataScopeFor(path), path).toBeNull();
  });

  test("the fulfilment desk and roster say their data is in the database", () => {
    for (const path of ["/fulfillment", "/fulfilment", "/fulfillment/lo-1101", "/fulfillers"]) {
      expect(dataScopeFor(path)?.kind, path).toBe("saved");
    }
  });

  test("an unknown page defaults to the sample warning, a trailing slash is ignored, and the staff shop is saved", () => {
    expect(dataScopeFor("/shop/")?.kind).toBe("saved");
    expect(dataScopeFor("/shop-detail")?.kind).toBe("saved");
    expect(dataScopeFor("/no-such-page")?.text).toContain("memory");
    expect(dataScopeFor("/operations/")?.kind).toBe("saved");
  });
});
