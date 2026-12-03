import type { StatusKey } from "@/components/ui/statuses";
import type { MissionStatus } from "@/lib/platform/expeditions";

const KEYS: Record<MissionStatus, StatusKey> = { "in-progress": "in-progress", available: "ready", locked: "locked", done: "done" };

// The Status key for an expedition: Equipped while it is on one of the builder's projects and not yet finished, otherwise the
// state the data layer works out (In progress, Ready, Locked, Done).
export function missionStatusKey(status: MissionStatus, equipped: boolean): StatusKey {
  return equipped && status !== "done" ? "equipped" : KEYS[status];
}
