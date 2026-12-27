// "Resolve and next": the open ticket below the one just resolved, else the first open one above it, else none.
export function nextOpenTicket<T extends { msg_ts: string; status: string }>(list: readonly T[], resolved: string): T | null {
  const at = list.findIndex((ticket) => ticket.msg_ts === resolved);
  return [...list.slice(at + 1), ...list.slice(0, Math.max(at, 0))].find((ticket) => ticket.status === "open") ?? null;
}
