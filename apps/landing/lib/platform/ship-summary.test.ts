import { expect, test } from "bun:test";
import { checkShip, SHIP_CODES } from "./ship-gate";
import { blockingItems, shipEstimate, shipFix, shipNewMinutes } from "./ship-summary";

const BASE = "/dashboard/projects/p1";
const entry = (hours: number, approved = false) => ({ hours, approved, body: "x".repeat(2000) });

test("new minutes leave out what an earlier review approved, as the gate's update minimum does", () => {
  const journals = [entry(10, true), entry(3), entry(1.5)];
  expect(shipNewMinutes(journals)).toBe(270);
  const project = { status: "draft", isUpdate: true, description: null, track: "Tools", repoUrl: null, demoUrl: null };
  const gate = checkShip(project, journals, new Date(), { priorApprovedMinutes: 600 }).items.find((item) => item.code === "update_minimum");
  expect(gate?.state).toBe("fail");
  expect(gate?.message).toContain("You have 4.5 hours so far.");
});

test("the Ore estimate pays only the new hours", () => {
  expect(shipEstimate(600, 270)).toEqual({ minutes: 270, ore: 45 });
  expect(shipEstimate(0, 0)).toEqual({ minutes: 0, ore: 0 });
});

test("the confirmation and the change note never count as checks to fix elsewhere", () => {
  const { items } = checkShip({ status: "draft", isUpdate: true, description: null, track: null, repoUrl: null, demoUrl: null }, [], new Date(), { eligibilityRefusal: null });
  const codes = blockingItems(items).map((item) => item.code);
  expect(codes).toContain("track_required");
  expect(codes).not.toContain("attestation_required");
  expect(codes).not.toContain("change_note_required");
});

test("each failing check links to the place it is fixed, and only to safe addresses", () => {
  expect(shipFix("update_minimum", BASE, null)?.href).toBe(`${BASE}/journal/new`);
  expect(shipFix("track_required", BASE, null)?.href).toBe(`${BASE}?tab=settings`);
  expect(shipFix("readme_missing", BASE, "https://github.com/drillbit/drill-bot")?.href).toContain("https://github.com/drillbit/drill-bot");
  expect(shipFix("readme_missing", BASE, "javascript:alert(1)")?.href).toBe(`${BASE}?tab=settings`);
  // Only these have no link: they wait, are done on the ship page itself, or say in words what to do.
  const without = SHIP_CODES.filter((code) => shipFix(code, BASE, null) === null);
  expect(without).toEqual(["status_locked", "cover_waiting", "images_waiting", "readme_waiting", "eligibility_blocked", "address_waiting", "attestation_required", "change_note_required", "hackatime_waiting"]);
});
