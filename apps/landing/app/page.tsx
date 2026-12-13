import { AccessibilityTab } from "./_components/Accessibility";
import { NoiseGrain } from "./_components/NoiseGrain";
import { DocsTab } from "./_components/home/DocsTab";
import { ICON_SPRITE } from "./_components/home/art";
import { ScrambleHeadings } from "./_components/home/ScrambleHeadings";
import { DepthGlow } from "./_components/home/DepthGlow";
import { ViewportAnimations } from "./_components/home/ViewportAnimations";
import { SiteNav } from "./_components/home/SiteNav";
import { Hero } from "./_components/home/Hero";
import Reveal from "./_components/home/Reveal";
import { Tracks } from "./_components/home/Tracks";
import { HowItWorks } from "./_components/home/HowItWorks";
import { LevelsAndRewards } from "./_components/home/LevelsAndRewards";
import { Toolbelt } from "./_components/home/Toolbelt";
import { PlannedPrizes } from "./_components/home/PlannedPrizes";
import { Eras } from "./_components/home/Eras";
import { Faq } from "./_components/home/Faq";
import { HackClub } from "./_components/home/HackClub";
import { SiteFooter } from "./_components/home/SiteFooter";
import { Mole } from "./_components/mole/Mole";
import { MineEntrance } from "./_components/home/MineEntrance";
import { ShiftStamp } from "./_components/home/ShiftStamp";
import { ConsoleGreeting } from "./_components/home/ConsoleGreeting";

export default function Home() {
  return (
    <div className="home" id="top">
      <a className="skip-link" href="#main">Skip to content</a>
      <AccessibilityTab />
      <ScrambleHeadings selector=".home .h1" duration={1800} />
      <DepthGlow />
      <ViewportAnimations />
      <div style={{ display: "contents" }} aria-hidden="true" dangerouslySetInnerHTML={{ __html: ICON_SPRITE }} />
      <NoiseGrain />
      <div className="depth-dark" aria-hidden="true" />
      <div className="in">
        <SiteNav />
        <main id="main">
          <Hero />
          <Reveal stagger><Tracks /></Reveal>
          <Reveal><HowItWorks /></Reveal>
          <Reveal stagger><Toolbelt /></Reveal>
          <Reveal stagger><PlannedPrizes /></Reveal>
          <Reveal><LevelsAndRewards /></Reveal>
          <Reveal stagger><Eras /></Reveal>
          <Reveal><Faq /></Reveal>
          <HackClub />
        </main>
      </div>
      <SiteFooter />
      <DocsTab />
      <Mole />
      <ShiftStamp />
      <MineEntrance />
      <ConsoleGreeting />
    </div>
  );
}
