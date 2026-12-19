import { TRACK_BUILDS } from "./tracks-data";

// Pick your track (.ulpi/design/homepage-redesign.md): four paper tiles, each with its sprite, its name and one real
// example. The track colour is a stripe only; the name is always written out.
export function Tracks() {
  return (
    <section className="zsec" id="tracks" aria-labelledby="tracks-title">
      <h2 className="zh2" id="tracks-title">Pick your track</h2>
      <ul className="ztracks">
        {TRACK_BUILDS.map((track) => (
          <li className="zsheet ztrack" data-track={track.name.toLowerCase()} key={track.name}>
            <svg className="ic l" viewBox="0 0 32 32" aria-hidden="true">
              <use href={"#i-" + track.icon}></use>
            </svg>
            <h3 className="zh3">{track.name}</h3>
            <p>{track.short}</p>
          </li>
        ))}
      </ul>
      <p className="znote">One track per project. All of its Track XP goes to that track.</p>
    </section>
  );
}
