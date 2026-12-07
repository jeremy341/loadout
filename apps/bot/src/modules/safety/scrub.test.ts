import { expect, it } from "bun:test";
import { scrubPersonalData } from "./scrub";

it("removes email, phone, caller-provided names, and Slack identifiers", () => {
  expect(scrubPersonalData("Call Jane Doe at jane@example.com or +1 (555) 222-0199 <@U12345678> in <#C12345678|help>", { names: ["Jane Doe"] })).toBe("Call [name] at [email] or [phone] [slack-id] in [slack-id]");
});
