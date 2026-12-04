import Image from "next/image";

// The pixel art for each track, the same four drawings as the owner's sponsor zine. Decoration only: the track name is always beside it.
export const TRACK_SPRITES: Record<string, string> = { tools: "track-tools", systems: "track-systems", compute: "track-compute", hardware: "track-hardware" };

export function TrackIcon({ track, large = false }: Readonly<{ track: string; large?: boolean }>) {
  const name = TRACK_SPRITES[track.toLowerCase()];
  if (!name) return null;
  return <Image className="pf-z-icon" data-size={large ? "lg" : undefined} src={`/loadout/sprites/${name}.png`} alt="" width={32} height={32} unoptimized />;
}
