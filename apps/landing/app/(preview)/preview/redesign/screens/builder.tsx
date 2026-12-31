import { BuilderRelation } from "@/app/_components/platform/BuilderRelation";
import { ProfileLayout } from "@/app/_components/platform/ProfileLayout";
import type { ProfileProjectRow } from "@/lib/platform/profile-data";
import { trackProgress } from "@/lib/platform/progress";
import { PreviewShell } from "./shell";

const project = (id: string, title: string, description: string, track: "Tools" | "Systems" | "Compute" | "Hardware", status: string, approvedMinutes: number, pinned = false): ProfileProjectRow => ({
  id, title, description, track, status, approvedMinutes, pinned, repoUrl: "https://github.com/juniper/sample", demoUrl: null, createdAt: new Date("2026-12-10T12:00:00Z"), usedBy: 0,
});

const ROWS = [
  project("tape-deck", "Tape Deck", "Plays a folder of songs from a cassette shell with a reader in the window.", "Hardware", "approved", 1260, true),
  project("tiny-gpu", "tiny-gpu", "Draws flat triangles on an FPGA, one scan line at a time.", "Compute", "logging", 300),
  project("bus-board", "Bus Board", "The next three buses on a screen by the door.", "Tools", "approved", 540),
];

export default function BuilderScreen() {
  return (
    <PreviewShell current="/dashboard/explore">
      <ProfileLayout
        person={{ handle: "juniper", bio: "Old hardware, new insides. Ask me about cassette shells." }}
        own={false}
        tab="overview"
        balance={{ confirmed: 420, pending: 0, available: 420, shown: 420 }}
        counts={{ followers: 14, following: 9 }}
        progress={trackProgress(ROWS)}
        rows={ROWS}
        tools={[]}
        activity={null}
        relation={<BuilderRelation handle="juniper" following={false} blocked={false} />}
      />
    </PreviewShell>
  );
}
