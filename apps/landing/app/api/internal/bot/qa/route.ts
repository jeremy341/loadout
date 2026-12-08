// Slack bot: the answered-questions cache.
// POST { question } answers { qa: QaHit | null } and counts a hit; stale is true after 30 days. The bot uses this one, so the question
// text never sits in a URL that a proxy or host could log.
// GET ?q= does the same lookup (kept so an older bot keeps working; it will be removed once the bot sends POST everywhere).
// PUT { question, answer, links } stores an answer (links are site paths) and answers { qa }.
// Both the lookup and the store scrub the question first (lib/platform/bot/scrub.ts) and never keep the raw text.
import { botGuard, botInvalid, botJson, checkText, queryText, readTextBody, type Check, type TextBody } from "@/lib/platform/bot/auth";
import { getQa, putQa } from "@/lib/platform/bot/qa-data";
import { checkLinks, QA_ANSWER_MAX, QA_QUESTION_MAX, qaQuestionKey } from "@/lib/platform/bot/qa";

export const dynamic = "force-dynamic";

const NO_WORDS = "question needs some words";

const readQuestion = (request: Request, others?: readonly string[]) => readTextBody(request, { field: "question", max: QA_QUESTION_MAX, others });

export async function GET(request: Request) {
  const { id: rid, denied } = await botGuard(request, "qa");
  if (denied) return denied;
  const question = queryText(new URL(request.url), "q", QA_QUESTION_MAX);
  if (!question.ok) return botInvalid(rid, question.message);
  return botJson(rid, { qa: await getQa(question.value) });
}

export async function POST(request: Request) {
  const { id: rid, denied } = await botGuard(request, "qa");
  if (denied) return denied;
  const body = await readQuestion(request);
  if (!body.ok) return botInvalid(rid, body.message);
  return botJson(rid, { qa: await getQa(body.value.text) });
}

// What PUT stores, checked in the order the errors are reported: the question's words, then the answer, then the links.
function parseStore({ text: question, fields }: TextBody): Check<{ question: string; answer: string; links: string[] }> {
  if (qaQuestionKey(question) === "") return { ok: false, message: NO_WORDS };
  const answer = checkText(fields.answer, "answer", QA_ANSWER_MAX, true);
  if (!answer.ok) return answer;
  const links = checkLinks(fields.links);
  if (!links.ok) return links;
  return { ok: true, value: { question, answer: answer.value, links: links.value } };
}

export async function PUT(request: Request) {
  const { id: rid, denied } = await botGuard(request, "qa");
  if (denied) return denied;
  const body = await readQuestion(request, ["answer", "links"]);
  if (!body.ok) return botInvalid(rid, body.message);
  const store = parseStore(body.value);
  if (!store.ok) return botInvalid(rid, store.message);

  const row = await putQa(store.value);
  if (!row) return botInvalid(rid, NO_WORDS);
  return botJson(rid, { qa: row });
}
