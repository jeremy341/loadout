import { readEnv } from "./env.js";

// The parsed, validated environment — with no Slack client behind it.
//
// This used to be exported from `src/slack/app.ts`, which meant that any module wanting to know the
// help channel or the docs base URL had to import the Bolt `App`, and importing the App *throws*
// when the tokens are missing (SPEC §8.1, correctly). The result: the docs retriever, the fact
// extractor and the calculators could not be run, probed or tested without a production `.env`.
//
// Configuration and transport are different concerns. `env.ts` parses, this module holds the
// singleton, `slack/app.ts` builds the client. Fail-closed startup is unchanged: the App still
// refuses to exist without both tokens.
export const runtime = readEnv();
