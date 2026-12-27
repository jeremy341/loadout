// A page of the verdict history without reading all of it: the real rows come from the database a page at a time, and the sample
// rows (development only) are merged over the top. The same order and matching as listReviewAudits.
import type { ReviewAuditRow } from "./db";
import { pageAudits, sampleShipsOn } from "./real";
import { isReviewVerdict } from "./reviewStats";
import { AUDITS } from "./sample/index";
import { store } from "./sample/store";

export async function pageReviewAudits(opts: {
  /** Only this reviewer's rows: their Person id, and the staff id the labels carry. */
  reviewer?: { personId: string; slackId: string };
  reviewsOnly?: boolean;
  range: (total: number) => { skip: number; take: number };
}): Promise<{ rows: ReviewAuditRow[]; total: number }> {
  const { reviewer, reviewsOnly } = opts;
  const sample = (sampleShipsOn() ? [...store.audits, ...AUDITS] : []).filter(
    (row) => (!reviewer || row.reviewer.includes(`(${reviewer.slackId})`)) && (!reviewsOnly || isReviewVerdict(row.verdict)),
  );
  let window = { skip: 0, take: 0 };
  const real = await pageAudits({
    actorIds: reviewer ? [...new Set([reviewer.personId, reviewer.slackId].filter(Boolean))] : undefined,
    reviewsOnly,
    range: (realTotal) => {
      window = opts.range(realTotal + sample.length);
      // Sample rows can sit anywhere among the real ones, so with them every real row up to the end of the page is read.
      return sample.length > 0 ? { skip: 0, take: window.skip + window.take } : window;
    },
  });
  const merged = [...real.audits, ...sample].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const skip = sample.length > 0 ? window.skip : 0;
  return { rows: merged.slice(skip, skip + window.take), total: real.total + sample.length };
}
