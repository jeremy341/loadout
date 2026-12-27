import { describe, expect, test } from "bun:test";
import { summarizeHealth, type HealthTicket } from "./ticketHealth";

const NOW = new Date("2046-03-20T12:00:00Z");
const ago = (hours: number) => new Date(NOW.getTime() - hours * 3_600_000);
// Opened `opened` hours ago; replied and closed so many hours after that.
const ticket = (opened: number, reply: number | null, close: number | null): HealthTicket => ({
  createdAt: ago(opened),
  firstReplyAt: reply === null ? null : ago(opened - reply),
  closedAt: close === null ? null : ago(opened - close),
  status: close === null ? "open" : "closed",
});

describe("help desk health", () => {
  test("medians, outcomes, waiting ages and busiest hours", () => {
    const recent = [ticket(48, 1, 4), ticket(48, 3, 10), ticket(24, 8, null), ticket(72, null, 2), ticket(2, null, null)];
    const health = summarizeHealth(recent, [{ createdAt: ago(2) }, { createdAt: ago(4) }, { createdAt: ago(500) }], NOW);
    expect(health).toMatchObject({ opened: 5, replyHours: 3, closeHours: 4, outcome: { replied: 3, closedUnanswered: 1, waiting: 1 } });
    expect(health.unanswered.map((row) => row.count)).toEqual([1, 1, 0, 1]);
    // Four tickets at 12:00 UTC, one at 10:00.
    expect(health.busiest).toEqual([{ hour: 12, count: 4 }, { hour: 10, count: 1 }]);
  });

  test("no median from fewer than three tickets, and an empty desk is all zeros", () => {
    expect(summarizeHealth([ticket(48, 1, 4), ticket(48, 3, 10)], [], NOW)).toMatchObject({ replyHours: null, closeHours: null });
    expect(summarizeHealth([], [], NOW)).toMatchObject({ opened: 0, busiest: [], outcome: { replied: 0, closedUnanswered: 0, waiting: 0 } });
  });
});
