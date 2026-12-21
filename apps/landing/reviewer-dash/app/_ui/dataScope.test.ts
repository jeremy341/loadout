import { describe, expect, test } from "bun:test";
import { dataScopeFor } from "./dataScope";

describe("dataScopeFor", () => {
  test("Operations says it is saved, not sample", () => {
    const scope = dataScopeFor("/operations");
    expect(scope?.kind).toBe("saved");
    expect(scope?.text).toContain("audit history");
  });

  test("ship pages are mixed: reviews saved, sample ships in memory", () => {
    for (const path of ["/review", "/review/2041", "/review/stats", "/review/second-pass"]) {
      expect(dataScopeFor(path)?.kind).toBe("mixed");
    }
  });

  test("review sub-pages built from fixtures are read-only sample data", () => {
    for (const path of ["/review/pay", "/review/macros", "/review/erasure"]) {
      expect(dataScopeFor(path)?.kind).toBe("sample");
      expect(dataScopeFor(path)?.text).toContain("Read only");
    }
  });

  test("age exceptions identify their database writes and audit trail", () => {
    const scope = dataScopeFor("/review/age-exceptions");
    expect(scope?.kind).toBe("saved");
    expect(scope?.text).toContain("database");
    expect(scope?.text).toContain("audit");
  });

  test("tickets and news are saved, and the Overview never claims a write", () => {
    expect(dataScopeFor("/tickets")?.text).toContain("saved to the database");
    expect(dataScopeFor("/news")?.kind).toBe("saved");
    expect(dataScopeFor("/")?.label).toBe("Read only");
  });

  test("Community Goals says its participant-facing rows are saved", () => {
    expect(dataScopeFor("/community-goals")?.kind).toBe("saved");
    expect(dataScopeFor("/community-goals")?.text).toContain("participant Community page");
  });

  test("pages that carry their own notice get none", () => {
    expect(dataScopeFor("/notify")).toBeNull();
    expect(dataScopeFor("/review/guidelines")).toBeNull();
    for (const path of ["/admins", "/reviewers", "/reviewers/lintel"]) expect(dataScopeFor(path), path).toBeNull();
  });

  test("the fulfilment desk and roster say their data is in the database", () => {
    for (const path of ["/fulfillment", "/fulfilment", "/fulfillment/lo-1101", "/fulfillers"]) {
      expect(dataScopeFor(path)?.kind, path).toBe("saved");
    }
  });

  test("an unknown page defaults to the sample warning, a trailing slash is ignored, and the staff shop is saved", () => {
    expect(dataScopeFor("/shop/")?.kind).toBe("saved");
    expect(dataScopeFor("/shop-detail")?.kind).toBe("saved");
    expect(dataScopeFor("/ideas")?.text).toContain("memory");
    expect(dataScopeFor("/operations/")?.kind).toBe("saved");
  });
});
