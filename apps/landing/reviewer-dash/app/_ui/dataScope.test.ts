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
    expect(dataScopeFor("/fulfillment/airbridge-preview")).toBeNull();
    expect(dataScopeFor("/notify")).toBeNull();
    expect(dataScopeFor("/review/guidelines")).toBeNull();
    for (const path of ["/admins", "/reviewers", "/reviewers/lintel"]) expect(dataScopeFor(path), path).toBeNull();
  });

  test("Fulfillment labels its sample fixtures in the page", () => {
    for (const path of ["/fulfillment", "/fulfilment", "/fulfillment/label/2001", "/fulfillers/deskcrate"]) {
      expect(dataScopeFor(path), path).toBeNull();
    }
  });

  test("an unknown page defaults to the sample warning, a trailing slash is ignored", () => {
    expect(dataScopeFor("/shop/")?.kind).toBe("sample");
    expect(dataScopeFor("/ideas")?.text).toContain("memory");
    expect(dataScopeFor("/operations/")?.kind).toBe("saved");
  });
});
