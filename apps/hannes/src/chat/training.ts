import { runtime } from "../runtime.js";
import { isSlackAdmin } from "../env.js";

// Style training ("hannes:train") rewrites the style notes injected into every
// single prompt, so it is restricted to admins (SLACK_ADMIN_USER_IDS) talking in
// the one configured training channel. Anywhere else, or from anyone else, the
// trigger phrases are just ordinary messages: nothing is swallowed and nothing is
// collected.
//
// Ported from `pixorpheus/src/chat/training.ts`. Two changes: the channel id comes
// from config instead of a hardcoded constant, and the trigger phrases changed —
// Pixl's English and French variants of "child labor training" are not acceptable
// phrasing for a program whose entire audience is minors.

export function isTrainingAllowed(
  slackUserId: string | null | undefined,
  channel: string | null | undefined,
  env: Record<string, string | undefined> = process.env,
): boolean {
  const configured = runtime.trainingChannel;
  return Boolean(configured) && channel === configured && isSlackAdmin(slackUserId, env);
}

/** The literal phrases that start and stop a training session. */
export const TRAIN_ON = "hannes:train";
export const TRAIN_OFF = "hannes:stoptrain";
export const TRAIN_STATUS = "hannes:train?";
