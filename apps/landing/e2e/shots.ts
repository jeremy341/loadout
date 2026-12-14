import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

// Where the review screenshots go: LOADOUT_SHOT_DIR when set, otherwise a loadout-shots folder in the system temp directory.
// The captures are for a person looking at the pages; no test reads them back.
export const SHOTS = process.env.LOADOUT_SHOT_DIR ?? process.env.LOADOUT_SHOTS ?? join(tmpdir(), "loadout-shots");
mkdirSync(SHOTS, { recursive: true });
