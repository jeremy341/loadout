import Link from "next/link";

// Levels (.ulpi/design/homepage-redesign.md): the same approved hours level up the track, so its gear gets cheaper.
// The worked Ore example lives in the How it works flow chart above. Levels: up to 20% at LV.20, about 275 hours
// (homepage.md).
export function Loop() {
  return (
    <section className="zsec" id="loop" aria-labelledby="loop-title">
      <h2 className="zh2" id="loop-title">Your track levels up</h2>
      <div className="zsheet zloop">
        <div className="zlevels">
          <p>
            Every approved hour also earns Track XP. Levels never reset, and the higher your level in a track, the cheaper its
            gear gets: up to <b>20% off at LV.20</b>, about 275 approved hours in one track.
          </p>
          <div className="zbar" aria-hidden="true">
            <span className="zbar-end">LV.1</span>
            <span className="zbar-rail">
              {Array.from({ length: 20 }, (_, level) => <i key={level} data-top={level === 19 || undefined} />)}
            </span>
            <span className="zbar-end">LV.20 · 20% off</span>
          </div>
        </div>
      </div>
      <p className="znote">
        Coming later: <Link href="/docs/toolbelt">Toolbelt</Link>, <Link href="/docs/eras">Community Eras</Link> and{" "}
        <Link href="/docs/research">Research Mode</Link>. The Docs explain each one.
      </p>
    </section>
  );
}
