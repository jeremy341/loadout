// A ship's unsent notes are kept in this browser and on the server. The one written last wins, so an old copy left in one browser
// never replaces what was written since on another device. A server copy with no time of writing (a sample ship's) never wins.
export function serverIsNewer(local: { savedAt?: unknown }, server: { savedAt?: unknown } | null | undefined): boolean {
  return typeof server?.savedAt === "number" && server.savedAt > (typeof local.savedAt === "number" ? local.savedAt : 0);
}
