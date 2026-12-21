// The depth marker between sections, as on the old homepage (its styles are in home.css, its glow is DepthGlow). The
// metres only go up down the page, and the station names follow a mine shaft.
export function DepthMarker({ depth, station, name }: Readonly<{ depth: string; station: string; name: string }>) {
  return (
    <div className="pit">
      <b>−{depth} M</b>
      <span>
        <span lang="de">{station}</span>
        <br />
        {name}
      </span>
    </div>
  );
}
