// The script the root layout runs in <head>, before the first paint. It does two things:
// 1. Sets the motion flag from the system setting and the stored Reduce motion choice, so the hero entrance runs once
//    instead of restarting when the client takes over. The server keeps rendering "true" for no-JS visitors.
// 2. Decides whether the Marker pass plays (.ulpi/design/mine-marker-pass.md): one depth-marker band sweeping down the
//    homepage on the first load in a tab. It sets html[data-entering="1"] only when shouldEnter() allows it, and writes the
//    session key at that moment so a fast reload cannot replay it. The attribute comes off when the sweep ends
//    (MineEntrance, on animationend) or at the latest after ENTRANCE_FAILSAFE_MS, a timer started here so it never waits
//    for hydration (a Reduce motion switch mid-sweep stops the animation, so animationend never comes).

export const ENTRANCE_KEY = "loadout-mine-entered";
export const ENTRANCE_FAILSAFE_MS = 900;

export type EntranceEnv = {
  /** Device reduced motion or the stored Reduce motion choice. */
  paused: boolean;
  /** prefers-contrast: more, forced colours, or the stored Strong contrast choice. */
  contrast: boolean;
  /** The stored Hide extra markings choice: the band is a marking. */
  markingsHidden: boolean;
  path: string;
  hash: string;
  /** PerformanceNavigationTiming.type; undefined where the browser does not report it. */
  navigation: string | undefined;
  /** The session key is present, or session storage could not be read. */
  seen: boolean;
};

// Pure, and self-contained on purpose: the pre-paint script inlines this function's source, so it may not call anything
// outside its own body.
export function shouldEnter(env: EntranceEnv): boolean {
  return !env.paused && !env.contrast && !env.markingsHidden
    && env.path === "/" && env.hash === "" && env.navigation === "navigate" && !env.seen;
}

export const PRE_PAINT_SCRIPT = [
  "try{",
  "var d=document.documentElement,q=function(m){return matchMedia(m).matches},s=localStorage;",
  "var p=q('(prefers-reduced-motion: reduce)')||s.getItem('loadout-reduce-motion')==='true';",
  "d.dataset.motionPaused=String(p);",
  "var seen=true;try{seen=sessionStorage.getItem('" + ENTRANCE_KEY + "')!==null}catch(e){}",
  "var n=performance.getEntriesByType?performance.getEntriesByType('navigation')[0]:undefined;",
  "var env={paused:p,",
  "contrast:q('(prefers-contrast: more)')||q('(forced-colors: active)')||s.getItem('loadout-strong-contrast')==='true',",
  "markingsHidden:s.getItem('loadout-hide-markings')==='true',",
  "path:location.pathname,hash:location.hash,navigation:n?n.type:undefined,seen:seen};",
  "if((" + shouldEnter.toString() + ")(env)){sessionStorage.setItem('" + ENTRANCE_KEY + "','1');d.dataset.entering='1';",
  "setTimeout(function(){delete d.dataset.entering}," + ENTRANCE_FAILSAFE_MS + ")}",
  "}catch(e){}",
].join("");
