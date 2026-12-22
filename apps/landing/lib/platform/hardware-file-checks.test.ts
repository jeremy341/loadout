import { describe, expect, it } from "bun:test";
import { checkBuildMedia, checkHardwareFiles, readmeHasImage } from "./hardware-file-checks";

describe("checkHardwareFiles", () => {
  it("waits when repository files and README text are unavailable", () => {
    expect(checkHardwareFiles(null, null)).toEqual({
      bomMissing: "waiting",
      stepMissing: "waiting",
      cadSourceMissing: "waiting",
      readmeNoImage: "waiting",
    });
  });

  it("recognizes BOM CSV, STEP and supported CAD source files without case sensitivity", () => {
    expect(checkHardwareFiles(["docs/parts.CSV", "models/case.StP", "cad/body.FCStd"], "![board](./board.png)")).toEqual({
      bomMissing: "pass",
      stepMissing: "pass",
      cadSourceMissing: "pass",
      readmeNoImage: "pass",
    });
  });

  it("accepts an Onshape URL when no CAD file is in the repository", () => {
    expect(checkHardwareFiles([], "Open the design at https://cad.onshape.com/documents/example").cadSourceMissing).toBe("pass");
  });

  it("waits for the README before failing the CAD alternative", () => {
    expect(checkHardwareFiles([], null).cadSourceMissing).toBe("waiting");
  });

  it("fails known missing files and a README without a real image", () => {
    expect(checkHardwareFiles([], "A README with no image.")).toEqual({
      bomMissing: "fail",
      stepMissing: "fail",
      cadSourceMissing: "fail",
      readmeNoImage: "fail",
    });
  });
});

describe("readmeHasImage", () => {
  it("recognizes inline, reference and HTML images", () => {
    expect(readmeHasImage("![board](./board.png)")).toBe(true);
    expect(readmeHasImage(["![board][board]", "", "[board]: ./board.png"].join(String.fromCharCode(10)))).toBe(true);
    expect(readmeHasImage('<img alt="board" src="./board.png">')).toBe(true);
  });

  it("does not count a status badge as the project image", () => {
    expect(readmeHasImage("[![build](https://img.shields.io/badge/build-passing-green)](https://example.test)")).toBe(false);
  });
});

describe("checkBuildMedia", () => {
  it("waits until a finished-build signal is known", () => {
    expect(checkBuildMedia(undefined, "", [])).toBe("waiting");
  });

  it("waits when the README is unavailable and there is no journal media", () => {
    expect(checkBuildMedia(true, null, [{ body: "No attachment count", photos: 0 }])).toBe("waiting");
  });

  it("fails a finished build only when readable evidence sources are known to have no photo or video", () => {
    expect(checkBuildMedia(true, "A README with no photo or video.", [{ body: "A text-only update.", photos: 0 }])).toBe("fail");
  });

  it("passes with a README image, journal photo or linked video", () => {
    expect(checkBuildMedia(true, "![build](./build.png)", [])).toBe("pass");
    expect(checkBuildMedia(true, null, [{ body: "Photo attached", photos: 1 }])).toBe("pass");
    expect(checkBuildMedia(true, "", [{ body: "Demo: https://youtu.be/example", photos: 0 }])).toBe("pass");
  });
});
