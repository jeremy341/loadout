// What kind of demo a project needs (Pixl routes/projects.ts, adopted). Pure: it only reads the address, so the ship gate and
// the page can both call it. Whether the address works is link-check.ts's job.
//   - software: the demo is something to try, so a GitHub page that is not under /releases is refused
//   - a hardware CAD design: a design viewer (KiCanvas, Printables, Onshape) or a video
//   - a finished hardware build: a video
//
// API:
//   checkDemoRules({ demoUrl, isHardware, isDesign?, finishedBuild? }) -> { code, message } | null
//   isDesignViewerUrl(url), isVideoUrl(url)

export type DemoRuleCode = "demo_is_repo" | "design_demo_invalid" | "build_demo_video_required";
export type DemoRuleBlocker = { code: DemoRuleCode; message: string };

const DESIGN_VIEWER_HOSTS = new Set(["kicanvas.org", "printables.com", "cad.onshape.com", "onshape.com"]);
const VIDEO_HOSTS = new Set(["youtube.com", "youtu.be", "vimeo.com", "loom.com", "streamable.com", "drive.google.com"]);

// The host without "www.", or null when the address is not https.
function hostOf(url: string): { host: string; path: string } | null {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "https:" ? { host: parsed.hostname.replace(/^www\./, ""), path: parsed.pathname } : null;
  } catch {
    return null;
  }
}

export function isDesignViewerUrl(url: string): boolean {
  const parsed = hostOf(url);
  return parsed !== null && DESIGN_VIEWER_HOSTS.has(parsed.host);
}

export function isVideoUrl(url: string): boolean {
  const parsed = hostOf(url);
  return parsed !== null && VIDEO_HOSTS.has(parsed.host);
}

export function checkDemoRules(input: {
  demoUrl: string | null | undefined;
  isHardware: boolean;
  // A CAD design that is not built. Unset counts as no.
  isDesign?: boolean;
  // The builder says the thing is built. Unset counts as no.
  finishedBuild?: boolean;
}): DemoRuleBlocker | null {
  const demoUrl = (input.demoUrl ?? "").trim();
  // A missing address is the gate's own "demo_required".
  if (demoUrl === "") return null;

  if (!input.isHardware) {
    const parsed = hostOf(demoUrl);
    return parsed?.host === "github.com" && !/\/releases(\/|$)/.test(parsed.path)
      ? { code: "demo_is_repo", message: "The demo has to be something to try, not the source. Link a live page, or your GitHub releases page." }
      : null;
  }
  if (input.isDesign === true) {
    return isDesignViewerUrl(demoUrl) || isVideoUrl(demoUrl)
      ? null
      : { code: "design_demo_invalid", message: "A CAD design needs a demo on KiCanvas, Printables or Onshape, or a video." };
  }
  if (input.finishedBuild === true && !isVideoUrl(demoUrl)) {
    return { code: "build_demo_video_required", message: "A finished build needs a video demo that shows it working." };
  }
  return null;
}
