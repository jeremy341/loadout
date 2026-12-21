import { Fragment, type ReactNode } from "react";
import { ART } from "./art";
import { AsciiField } from "./AsciiField";

// How it works (.ulpi/design/homepage-redesign.md): the owner's flow chart, cut down on 20 Dec 2026. Two steps, what an
// accepted ship adds, the worked Ore example, then spending it, and a line back to the start. Journalling, the review rules and the profile are in the Docs.
type Step = { label?: string; icon: string; title: string; text: string; nudge?: boolean };

const STEPS: Step[] = [
  { label: "STEP 01", icon: "list", title: "Pick something to build", text: "Anything technical, in one of the four tracks. Track your time as you go." },
  { label: "STEP 02", icon: "document", title: "Ship it", text: "Share a working version and how to run it. The team checks it and your hours, then accepts it or sends it back with a reason." },
];

// What an accepted review adds, side by side.
const OUTCOMES: Step[] = [
  { icon: "ore", nudge: true, title: "Ore to spend", text: "10 Ore for every approved hour." },
  { icon: "xp-star", title: "Level up", text: "Each approved hour also levels up the track you built in. Higher levels make prizes in that track cheaper, and they never reset." },
];

const UPGRADE: Step = { label: "STEP 03", icon: "equipment-box", title: "Spend your Ore", text: "Buy gear for your next build. What you buy is your Physical Loadout." };
const UPGRADE_LINKS = [["#shop", "See the prizes"], ["#loop", "How levels help"]] as const;

function StepCard({ step, children }: { step: Step; children?: ReactNode }) {
  const titleId = `process-title-${step.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  const labelId = step.label ? `process-label-${step.label.toLowerCase().replace(/[^a-z0-9]+/g, "-")}` : undefined;

  return (
    <div className="card fn zsheet" role="group" aria-labelledby={labelId ? `${labelId} ${titleId}` : titleId}>
      <div className="ct">
        {step.label && <span id={labelId}>{step.label}</span>}
        <svg className={step.nudge ? "ic nudge" : "ic"} viewBox="0 0 32 32" aria-hidden="true">
          <use href={"#i-" + step.icon}></use>
        </svg>
      </div>
      <h3 className="cn" id={titleId}>{step.title}</h3>
      <div className="m dsc">{step.text}</div>
      {children}
    </div>
  );
}

export function HowItWorks() {
  return (
    <section className="zsec" id="process" aria-labelledby="process-title">
      <AsciiField html={ART["process"]} side="left" top="70px" solid={{ shape: "crate", cols: 36, rows: 17 }} />
      <h2 className="zh2" id="process-title">How it works</h2>
      <div className="fl">
        {STEPS.map((step) => (
          <Fragment key={step.label}>
            <StepCard step={step} />
            <i className="fc" aria-hidden="true"></i>
          </Fragment>
        ))}
        <div className="br2">
          {OUTCOMES.map((outcome) => <StepCard step={outcome} key={outcome.title} />)}
        </div>
        <i className="fc" aria-hidden="true"></i>
        <div className="we-calc" role="img" aria-label="Example: 49 approved hours at 10 Ore per hour earn 490 Ore, enough for a Raspberry Pi 5.">
          <span className="zsheet"><b>49 h</b>approved</span>
          <i>×</i>
          <span className="zsheet"><b>10 Ore</b>per hour</span>
          <i>=</i>
          <span className="zsheet"><b>490 Ore</b>earned</span>
          <i>→</i>
          <span className="zsheet"><b>Raspberry Pi 5</b>490 Ore</span>
        </div>
        <i className="fc" aria-hidden="true"></i>
        <StepCard step={UPGRADE}>
          <div className="lnks">
            {UPGRADE_LINKS.map(([href, text]) => <a href={href} key={href}>{text}</a>)}
          </div>
        </StepCard>
        {/* The line from spending back to step 1. The first and last children of .fl are those two cards, so the line's ends
            sit a fixed distance from the chart's top and bottom. */}
        <div className="floop"><span>↻ Then build again</span></div>
      </div>
    </section>
  );
}
