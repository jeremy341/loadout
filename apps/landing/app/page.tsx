import { AccessibilityTab } from "./_components/Accessibility";
import { NoiseGrain } from "./_components/NoiseGrain";
import { DocsTab } from "./_components/home/DocsTab";
import { ICON_SPRITE } from "./_components/home/art";
import { SiteNav } from "./_components/home/SiteNav";
import { Hero } from "./_components/home/Hero";
import { Tracks } from "./_components/home/Tracks";
import { HowItWorks } from "./_components/home/HowItWorks";
import { Loop } from "./_components/home/Loop";
import { PlannedPrizes } from "./_components/home/PlannedPrizes";
import { Faq } from "./_components/home/Faq";
import { SiteFooter } from "./_components/home/SiteFooter";
import { Mole } from "./_components/mole/Mole";
import { ShiftStamp } from "./_components/home/ShiftStamp";
import { ConsoleGreeting } from "./_components/home/ConsoleGreeting";
import { getDocs } from "./docs/docs-source";

// The homepage (.ulpi/design/homepage-redesign.md): six sections on the dashboard's paper, nothing hidden until scrolled,
// with the film grain, the page darkening as you scroll (Owner, 20 Dec 2026, back from the old homepage), and Orry the mole as the one moving thing. The shift stamp and the console greeting stay as hidden extras.
export default function Home() {
  return (
    <div className="home zine" id="top">
      <a className="skip-link" href="#main">Skip to content</a>
      <AccessibilityTab />
      <div style={{ display: "contents" }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICON_SPRITE }} />
      <NoiseGrain />
      <div className="depth-dark" aria-hidden="true" />
      <div className="in">
        <SiteNav />
        <main id="main">
          <Hero />
          <Tracks />
          <HowItWorks />
          <Loop />
          <PlannedPrizes />
          <Faq />
        </main>
      </div>
      <SiteFooter />
      <DocsTab count={getDocs().length} />
      <Mole />
      <ShiftStamp />
      <ConsoleGreeting />
    </div>
  );
}
