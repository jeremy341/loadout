import { expect, test } from "bun:test";
import { nextOpenTicket } from "./nextTicket";

const list = [
  { msg_ts: "1", status: "open" },
  { msg_ts: "2", status: "open" },
  { msg_ts: "3", status: "closed" },
  { msg_ts: "4", status: "open" },
];

test("takes the next open ticket, wraps to one above, and stops when there is none", () => {
  expect(nextOpenTicket(list, "2")?.msg_ts).toBe("4");
  expect(nextOpenTicket(list, "4")?.msg_ts).toBe("1");
  expect(nextOpenTicket(list.slice(0, 1), "1")).toBeNull();
  expect(nextOpenTicket([], "1")).toBeNull();
});
