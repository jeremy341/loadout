import { describe, expect, test } from "bun:test";
import { keyErrorField } from "./api-key-form";

describe("keyErrorField", () => {
  test("the three server messages about the name belong to the name field", () => {
    for (const message of ["Give the key a name, for example Laptop script.", "Keep the name under 60 characters.", "The name has a control character in it."]) {
      expect(keyErrorField(message)).toBe("name");
    }
  });
  test("messages about permissions belong to the permission group", () => {
    for (const message of ["Choose at least one permission.", "A permission is not valid.", 'The permission "x" does not exist.']) {
      expect(keyErrorField(message)).toBe("scopes");
    }
  });
  test("the expiry message belongs to the expiry choice", () => {
    expect(keyErrorField("Choose when the key expires.")).toBe("expiry");
    expect(keyErrorField("Keys can last at most 365 days.")).toBe("expiry");
  });
  test("anything else is a form-level error", () => {
    for (const message of ["Something went wrong. Try again.", "You already have five active keys.", ""]) expect(keyErrorField(message)).toBe("form");
  });
});
