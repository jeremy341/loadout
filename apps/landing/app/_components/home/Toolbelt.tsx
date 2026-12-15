// Toolbelt: use other builders' finished LOADOUT projects in your own work. The numbers are working numbers. It sits on the same paper
// sheet as Levels and rewards (the lv- classes in home.css; .ulpi/design/homepage-toolbelt-like-levels.md).
const STEPS = [
  { label: "STEP 01", title: "Build and ship", text: "Get an open-source project accepted." },
  { label: "STEP 02", title: "Equip it", text: "Another builder uses your tool in their own project." },
  { label: "STEP 03", title: "Prove the use", text: "It needs 25 approved hours, and a reviewer confirms the tool does real work." },
  { label: "STEP 04", title: "Both get rewarded", text: "Both builders earn Ore." },
] as const;

const REWARDS = [
  { term: "Builder who equips", text: "Ore planned, once per tool. Nothing is paid yet." },
  { term: "Maker of the tool", text: "Ore planned for each verified user. Nothing is paid yet." },
] as const;

export function Toolbelt() {
  return (
    <>
      <div className="pit">
        <b>
          −150 M
        </b>
        <span>
          Toolbelt
          <br />
          Use each other&apos;s tools
        </span>
      </div>
      <div className="sect" id="toolbelt">
        <h2 className="h2">
          Toolbelt
        </h2>
        <p className="lead">
          Use other builders&apos; finished projects in your own, and both of you are credited. Ore rewards are planned, and nothing is paid yet.
        </p>
        <div className="lv-sheet">
          <div className="lv-box">
            <div className="row r2 tb-slots">
              {STEPS.map((step) => (
                <div className="card lv-slot tb-slot" key={step.label} role="group" aria-label={`${step.label} ${step.title}`}>
                  <span className="tb-tag">
                    {step.label}
                  </span>
                  <h3 className="tb-title">
                    {step.title}
                  </h3>
                  <p className="tb-text">
                    {step.text}
                  </p>
                </div>
              ))}
            </div>
          </div>
          <div className="lv-box">
            <div className="tb-head">
              <span className="lv-slot tb-gem" aria-hidden="true">
                <i className="ic tb-ore"></i>
              </span>
              <h3 className="lv-heading">
                Rewards
              </h3>
            </div>
            <dl className="facts">
              {REWARDS.map((row) => (
                <div key={row.term}>
                  <dt>{row.term}</dt>
                  <dd>{row.text}</dd>
                </div>
              ))}
            </dl>
            <p className="tb-hint">
              Working numbers. Nothing is paid yet.
            </p>
          </div>
        </div>
      </div>
    </>
  );
}
