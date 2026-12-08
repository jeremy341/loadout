import { expect, test } from "bun:test";
import { createFakeDocs } from "../../contracts/fakes";
import { readTracks } from "./tracks";
import { classifyIdea, ideaTooThin } from "./classify";

const docs = createFakeDocs({ "/docs/tracks": {
  title: "Tracks", sections: [], tables: [{ header: ["Track", "You might build", "What helps us understand it"], rows: [
    ["Tools", "CLIs, editors and libraries", "README and usage"],
    ["Systems", "Servers, databases and kernels", "Architecture and failure handling"],
    ["Compute", "Renderers, solvers and ML pipelines", "Reproducible benchmarks"],
    ["Hardware", "Boards, enclosures and firmware", "Design files and bill of materials"],
  ] }],
} });

test("classifies representative technical work against the published descriptions", async () => {
  const tracks = await readTracks(docs);
  expect(classifyIdea("I am building a CLI that parses CI logs", tracks)?.track).toBe("tools");
  expect(classifyIdea("I am building a system for server recovery", tracks)?.matched).toContain("system");
  expect(classifyIdea("I am building a server with a database and failure recovery", tracks)?.track).toBe("systems");
  expect(classifyIdea("I will benchmark a renderer under fixed loads", tracks)?.track).toBe("compute");
  expect(classifyIdea("I will build a custom PCB and firmware", tracks)?.track).toBe("hardware");
});

test("flags vague and non-technical ideas for more detail", () => {
  expect(ideaTooThin("a notes app").tooThin).toBe(true);
  expect(ideaTooThin("   ").tooThin).toBe(true);
  expect(ideaTooThin("I will make something cool").tooThin).toBe(true);
  expect(ideaTooThin("I am building a CLI that parses CI logs").tooThin).toBe(false);
});
