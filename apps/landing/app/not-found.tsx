import type { Metadata } from "next";
import Link from "next/link";
import { RockBottomLead } from "./_components/home/RequestedPath";
import { RockBottom } from "./_components/home/RockBottom";

export const metadata: Metadata = { title: "LOADOUT: Rock bottom (404)" };

// An unknown address, and an unknown docs page: both end here. A few names (/orry, /goose, /hannes ...) get a line of their own. Next.js sends the 404 status and the noindex tag.
export default function NotFound() {
  return (
    <RockBottom
      variant="lost"
      lead={<RockBottomLead />}
      actions={
        <>
          <Link className="btn pri hero-btn" href="/">BACK TO THE SURFACE ↑</Link>
          <Link className="btn hero-btn" href="/docs">READ THE GUIDES</Link>
        </>
      }
    />
  );
}
