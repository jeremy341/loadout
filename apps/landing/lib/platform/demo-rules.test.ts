import { describe, expect, test } from "bun:test";

import { checkDemoRules, isDesignViewerUrl, isVideoUrl } from "./demo-rules";

const code = (input: Parameters<typeof checkDemoRules>[0]) => checkDemoRules(input)?.code ?? null;

describe("isDesignViewerUrl and isVideoUrl", () => {
  test("know their hosts, with or without www", () => {
    for (const url of ["https://kicanvas.org/?github=a", "https://www.printables.com/model/1", "https://cad.onshape.com/documents/x"]) {
      expect(isDesignViewerUrl(url)).toBe(true);
    }
    for (const url of ["https://youtu.be/x", "https://www.youtube.com/watch?v=x", "https://drive.google.com/file/d/x"]) {
      expect(isVideoUrl(url)).toBe(true);
    }
  });

  test("refuse lookalikes, http and garbage", () => {
    for (const url of ["https://kicanvas.org.example.com/", "http://kicanvas.org/", "https://example.com/?u=youtube.com", "nonsense"]) {
      expect(isDesignViewerUrl(url)).toBe(false);
      expect(isVideoUrl(url)).toBe(false);
    }
  });
});

describe("checkDemoRules", () => {
  test("an empty demo is left to demo_required", () => {
    expect(code({ demoUrl: null, isHardware: true, isDesign: true })).toBeNull();
    expect(code({ demoUrl: "  ", isHardware: false })).toBeNull();
  });

  test("software cannot point at its source, but may point at releases", () => {
    expect(code({ demoUrl: "https://github.com/a/b", isHardware: false })).toBe("demo_is_repo");
    expect(code({ demoUrl: "https://github.com/a/b/releases/tag/v1", isHardware: false })).toBeNull();
    expect(code({ demoUrl: "https://example.com/play", isHardware: false })).toBeNull();
  });

  test("hardware may point at its source until it is built or a design", () => {
    expect(code({ demoUrl: "https://github.com/a/b", isHardware: true })).toBeNull();
  });

  test("a CAD design needs a viewer or a video", () => {
    expect(code({ demoUrl: "https://example.com/board", isHardware: true, isDesign: true })).toBe("design_demo_invalid");
    expect(code({ demoUrl: "https://kicanvas.org/?github=a", isHardware: true, isDesign: true })).toBeNull();
    expect(code({ demoUrl: "https://youtu.be/x", isHardware: true, isDesign: true })).toBeNull();
    // A design was never built, so the build rule does not apply to it.
    expect(code({ demoUrl: "https://kicanvas.org/x", isHardware: true, isDesign: true, finishedBuild: true })).toBeNull();
  });

  test("a finished build needs a video", () => {
    expect(code({ demoUrl: "https://kicanvas.org/x", isHardware: true, finishedBuild: true })).toBe("build_demo_video_required");
    expect(code({ demoUrl: "https://vimeo.com/1", isHardware: true, finishedBuild: true })).toBeNull();
  });
});
