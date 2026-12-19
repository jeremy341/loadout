import Link from "next/link";
import { LOADOUT_HELP_URL, siteConfig } from "../../site-config";
import { AccessibilityLink } from "../Accessibility";
import { FooterWordmark } from "./FooterWordmark";
import { Logo } from "./Logo";

// Footer (.ulpi/design/homepage-redesign.md): a short note from the lead organiser, the draft status said once, and link
// columns that point at the Docs for everything that left the homepage. Sizes and spacing live in home-zine.css.
export function SiteFooter({ anchorBase = "" }: { anchorBase?: string }) {
  return (
    <footer className="ft" id="community">
      <div className="ft-inner">
        <div className="ft-intro">
          <a className="ft-brand" href={`${anchorBase}#top`}>
            <Logo />
          </a>
          <figure className="ft-note">
            <blockquote>
              <p>
                I kept wishing for a YSWS you could get invested in, not one where you submit a project and wait for a reward.
                In LOADOUT every build makes the next one easier, because your track levels up and its gear gets cheaper.
              </p>
            </blockquote>
            <figcaption>
              <Link href="/docs/team#jerry">Jerry</Link>, with <Link href="/docs/team#fazin">Fazin</Link>,{" "}
              <Link href="/docs/team#netic">Netic</Link> and <Link href="/docs/team#kernel">Kernel</Link>
            </figcaption>
          </figure>
          <p className="ft-status">LOADOUT is a proposal for a Hack Club You Ship, We Ship program. Hack Club has not accepted it yet.</p>
        </div>
        <div className="ft-links">
          <div className="ft-column">
            <h3>LOADOUT</h3>
            <a href={`${anchorBase}#tracks`}>Tracks</a>
            <a href={`${anchorBase}#process`}>How it works</a>
            <a href={`${anchorBase}#loop`}>Levels</a>
            <a href={`${anchorBase}#shop`}>Prizes</a>
            <a href={`${anchorBase}#faq`}>Questions</a>
          </div>
          <div className="ft-column">
            <h3>Community</h3>
            <Link href="/docs/team">Who’s behind LOADOUT?</Link>
            {siteConfig.communityUrl && <a href={siteConfig.communityUrl}>Join #loadout</a>}
            <a href={LOADOUT_HELP_URL}>#loadout-help</a>
          </div>
          <div className="ft-column">
            <h3>Docs</h3>
            <Link href="/docs">LOADOUT docs</Link>
            <Link href="/docs/projects">Project fit</Link>
            <Link href="/docs/pricing">Levels and prices</Link>
            <Link href="/docs/toolbelt">Toolbelt</Link>
            <Link href="/docs/eras">Community Eras</Link>
            <Link href="/docs/research">Research Mode</Link>
            <Link href="/docs/custom-orders">Custom Orders</Link>
            <a href="https://hackclub.com/conduct/">Code of Conduct</a>
          </div>
        </div>
        <dl className="ft-sheet">
          <div className="ft-sheet-wide">
            <dt>Project</dt>
            <dd>LOADOUT, Revier edition</dd>
          </div>
          <div>
            <dt>Sheet</dt>
            <dd>001 / 001</dd>
          </div>
          <div>
            <dt>Rev</dt>
            <dd>A</dd>
          </div>
          <div>
            <dt>Year</dt>
            <dd>{new Date().getFullYear()}</dd>
          </div>
          <div>
            <dt>Status</dt>
            <dd>In development</dd>
          </div>
        </dl>
        <FooterWordmark />
        <div className="stp s2" aria-hidden="true">
          <b>Geprüft</b>
          <small>★ Revier ★</small>
        </div>
      </div>
      <div className="ft-bottom">
        <span>
          Landing-page base adapted from{" "}
          <a href="https://github.com/hackclub/pixl" target="_blank" rel="noreferrer">Pixl</a> under the MIT License.
        </span>
        <span>
          Have an idea for the program?{" "}
          <a href={siteConfig.githubUrl}>Open an issue on GitHub</a>.
        </span>
        <span><AccessibilityLink /></span>
      </div>
    </footer>
  );
}
