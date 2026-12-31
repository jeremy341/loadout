import { NoiseGrain } from "@/app/_components/NoiseGrain";
import { AmbientKoi } from "@/components/brand/AmbientKoi";
import { PlatformLamp } from "./PlatformLamp";
import "@/styles/platform/tokens.css";
import "@/styles/platform/paper.css";
import "@/styles/platform/plate.css";
import "@/styles/platform/zine.css";
import "@/styles/platform/base.css";
import "@/styles/platform/lamp.css";

// Every platform frame (shell, focus frame, sign-in, notices) mounts this, so it also carries the scale tokens and the one focus rule.
// The page-wide layer the platform keeps from the homepage: the shared film grain, which already follows the grain
// preference and reduced motion. It is decorative and never takes input. The homepage's scroll-driven darkening is not
// used here, so a platform page keeps the same colours from top to bottom. The koi are not part of it by default: they
// appear only when the "Ambient koi" display preference is on (AmbientKoi).
export function PlatformBackdrop({ sidebar = true }: { sidebar?: boolean }) {
  return (
    <>
      <PlatformLamp />
      <AmbientKoi sidebar={sidebar} />
      <NoiseGrain />
    </>
  );
}
