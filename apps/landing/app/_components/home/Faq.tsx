import Link from "next/link";
import { LOADOUT_HELP_URL } from "../../site-config";
import { FaqAccordion } from "./FaqAccordion";
import { faqItems } from "./faq-items";
import { ART } from "./art";
import { AsciiField } from "./AsciiField";

// The six questions a first-time visitor asks (.ulpi/design/homepage-redesign.md). The other answers stay in faq-items.ts,
// where copy-truth.test.ts checks them, and the Docs FAQ answers all of them in full.
const HOMEPAGE_QUESTIONS = [
  "Who can join?",
  "Is it open yet?",
  "What counts as a project?",
  "Can I use AI?",
  "Is this a real Hack Club program?",
  "Where do I ask something else?",
] as const;

export const homepageFaq = HOMEPAGE_QUESTIONS.map((question) => {
  const item = faqItems.find((entry) => entry.question === question);
  if (!item) throw new Error(`Missing FAQ answer: ${question}`);
  return item;
});

export function Faq() {
  return (
    <section className="zsec" id="faq" aria-labelledby="faq-title">
      <AsciiField html={ART["people"]} side="right" top="70px" solid={{ shape: "builder", cols: 36, rows: 18 }} />
      <h2 className="zh2" id="faq-title">Questions</h2>
      <div className="zfaq">
        <FaqAccordion items={homepageFaq} helpUrl={LOADOUT_HELP_URL} />
      </div>
      <p className="znote">
        Time tracking, teams, cheating and more: <Link href="/docs/faq">read the full FAQ</Link>.
      </p>
    </section>
  );
}
