import { ExploreView } from "@/app/_components/platform/ExploreView";
import type { FeedCard } from "@/lib/platform/explore-feed";
import { PreviewShell } from "./shell";

const HOUR = 3_600_000;

const card = (hoursAgo: number | null, now: number, rest: Pick<FeedCard, "id" | "title" | "description" | "track" | "ownerHandle" | "status" | "entries" | "kudos"> & Partial<FeedCard>): FeedCard => ({
  openSource: true, usedBy: 0, saved: false, kudosGiven: false, own: false, flagship: false, cover: null, lastAt: hoursAgo === null ? null : new Date(now - hoursAgo * HOUR).toISOString(), ...rest,
});

const cards = (now: number): FeedCard[] => [
  card(5, now, { id: "tape-deck", title: "Tape Deck", description: "Plays a folder of songs from a cassette shell with a reader in the window, and keeps your place when you flip it.", track: "Hardware", ownerHandle: "juniper", status: "logging", entries: 6, kudos: 4, saved: true, flagship: true }),
  card(20, now, { id: "shaftfs", title: "shaftfs", description: "A small file system in Rust that stores each file as layers, so an old version is one step up.", track: "Systems", ownerHandle: "drillbit", status: "approved", entries: 9, kudos: 7, own: true }),
  card(30, now, { id: "orbit-sim", title: "Orbit Sim", description: "Drop planets into a window and watch them pull on each other.", track: "Compute", ownerHandle: "moss", status: "approved", entries: 4, kudos: 3, kudosGiven: true }),
  card(52, now, { id: "lintern", title: "Lintern", description: "Reads your commit messages before you push and points at the vague ones.", track: "Tools", ownerHandle: "pika-pike", status: "in-review", entries: 3, kudos: 1 }),
  card(75, now, { id: "lamp-bus", title: "Lamp Bus", description: "Four desk lamps on one wire, each with its own address.", track: "Hardware", ownerHandle: "fernwire", status: "logging", entries: 2, kudos: 0 }),
  card(120, now, { id: "tiny-gpu", title: "tiny-gpu", description: "Draws flat triangles on an FPGA, one scan line at a time.", track: "Compute", ownerHandle: "juniper", status: "logging", entries: 5, kudos: 2 }),
  card(null, now, { id: "gridlock", title: "Gridlock", description: null, track: "Systems", ownerHandle: "moss", status: "draft", entries: 0, kudos: 0 }),
];

export default function ExploreScreen() {
  const shown = cards(new Date().getTime());
  return (
    <PreviewShell current="/dashboard/explore">
      <ExploreView filter={{ q: "", track: null, saved: false }} savedCount={1} feed={{ cards: shown, next: null, total: shown.length }} offset={0} />
    </PreviewShell>
  );
}
