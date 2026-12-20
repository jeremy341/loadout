import { Fragment, type ReactNode } from "react";
import { ART } from "./art";
import { AsciiField } from "./AsciiField";

// How it works (.ulpi/design/homepage-redesign.md): the owner's flow chart, back on the homepage on 19 Dec 2026 at his
// request. Four steps, what an accepted ship adds, the worked Ore example, then spend and build again. The steps and the example sit on paper
// sheets like the rest of the page (Owner, 20 Dec 2026); the layout and the dashed connectors are unchanged.
type Step = { label?: string; icon: string; title: string; text: string; nudge?: boolean };

const STEPS: Step[] = [
  { label: "STEP 01", icon: "list", title: "Pick something to build", text: "Anything technical you want to make or fix. Choose the track it fits: Tools, Systems, Compute or Hardware." },
  { label: "STEP 02", icon: "code", title: "Build it and keep a journal", text: "Write down what you did, why you did it, and how you checked it. Your tracked hours come with it." },
  { label: "STEP 03", icon: "document", title: "Ship it", text: "Share a working version, a demo or other proof, and how to run it. Say what you built yourself, where AI helped, and what's still rough." },
  { label: "STEP 04", icon: "check", title: "The team accepts it", text: "The team checks LOADOUT fit and your hours, then accepts the ship or sends it back with a short written reason. Each approved hour earns 10 Ore." },
];

// What an accepted review adds, side by side. The Physical Loadout is not one of them:
// it is what spending Ore buys, so it belongs to the upgrade step below.
const OUTCOMES: Step[] = [
  { icon: "ore", nudge: true, title: "Ore to spend", text: "Approved hours times 10 Ore. Ten approved hours earn 100 Ore." },
  { icon: "xp-star", title: "Track XP to keep", text: "Your levels. They never reset, and they make prizes cheaper." },
  { icon: "document", title: "Digital Loadout", text: "Every accepted project goes on your profile." },
];

const UPGRADE: Step = { label: "STEP 05", icon: "equipment-box", title: "Spend your Ore", text: "Buy gear for your next build. What you buy is your Physical Loadout." };
const UPGRADE_LINKS = [["#shop", "See the prizes"], ["#loop", "How levels help"]] as const;
const AGAIN: Step = { label: "STEP 06", icon: "wrench", title: "Build again", text: "Keep going on the same project and ship it again, or start a new one. A new ship pays only for the new hours." };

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
      <AsciiField html={ART["process"]} side="left" top="70px" />
      <h2 className="zh2" id="process-title">How it works</h2>
      <div className="fl">
        {STEPS.map((step) => (
          <Fragment key={step.label}>
            <StepCard step={step} />
            <i className="fc" aria-hidden="true"></i>
          </Fragment>
        ))}
        <div className="br2 br3">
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
        <p className="we-cap">Every approved hour earns the same 10 Ore.</p>
        <i className="fc" aria-hidden="true"></i>
        <StepCard step={UPGRADE}>
          <div className="lnks">
            {UPGRADE_LINKS.map(([href, text]) => <a href={href} key={href}>{text}</a>)}
          </div>
        </StepCard>
        <i className="fc" aria-hidden="true"></i>
        <StepCard step={AGAIN}>
          <div className="loop">
            ↻ Back to step 01
          </div>
        </StepCard>
      </div>
    </section>
  );
}
