// The thing each expedition is about, as one of the owner's sprites in public/loadout/sprites/. Decoration only: the name is
// always beside it. All are 32px files, so 96px and 192px keep every pixel square. An expedition without one shows its track's.
const MISSION_SPRITES: Record<string, string> = {
  "first-tool": "terminal",
  "profile-it": "gear",
  toolmaker: "parcel",
  "serve-it": "storage",
  "packet-pusher": "code",
  "bare-metal": "cardputer",
  benchmarked: "list",
  "local-brain": "cpu",
  "first-circuit": "probe",
  "first-pcb": "board",
};

export function missionSprite(id: string): string | undefined {
  return MISSION_SPRITES[id];
}
