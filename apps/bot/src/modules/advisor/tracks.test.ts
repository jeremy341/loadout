import { expect, test } from "bun:test";
import { createFakeDocs } from "../../contracts/fakes";
import { readTracks, TRACKS } from "./tracks";

test("reads the four published track descriptions and evidence from Docs tables", async () => {
  const docs = createFakeDocs({ "/docs/tracks": {
    title: "Tracks",
    sections: [],
    tables: [{
      header: ["Track", "You might build", "What helps us understand it"],
      rows: [
        ["Tools", "CLIs, editors and libraries", "A README showing the tool in use"],
        ["Systems", "Servers, databases and kernels", "Architecture notes and failure handling"],
        ["Compute", "Renderers, solvers and ML pipelines", "Benchmarks with the method"],
        ["Hardware", "Boards, enclosures and firmware", "Design files, bill of materials and photos"],
        ["Research Mode", "A modifier", "Not a track"],
      ],
    }],
  }});

  const tracks = await readTracks(docs);

  expect(Object.keys(tracks)).toEqual([...TRACKS]);
  expect(tracks.hardware.evidence).toContain("Design files");
  expect(Object.keys(tracks)).not.toContain("research");
});

test("does not invent evidence when the public track table is missing", async () => {
  const tracks = await readTracks(createFakeDocs());
  expect(tracks.tools.evidence).toBe("");
  expect(tracks.hardware.evidence).toBe("");
});
