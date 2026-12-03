import Image from "next/image";
import type { ReactNode } from "react";
import type { Avatar } from "@/lib/platform/avatar";
import { formatOre, type Balances } from "@/lib/platform/ledger";
import { Callout } from "@/components/ui/Callout";
import { PROFILE_HEADING_ID, OpenProfileEditButton } from "./ProfileEditDialog";
import { ProfileShare } from "./ProfileShare";
import "./profile.css";

type Top = { track: string; level: number } | null;

// The top of a profile: the avatar (the builder's picture when one is stored, else a plate with the first letter), the handle as the
// h1, the bio, the follower counts, the Ore balance and the buttons. Everyone sees the balance. The balance is confirmed Ore and never
// negative; pending Ore sits under it for the owner only. The plate's foot takes the colour of the builder's top track.
export function ProfileIdentity({
  handle,
  bio,
  top,
  own,
  balance,
  avatar,
  counts,
  relation,
}: Readonly<{
  handle: string;
  bio: string | null;
  top: Top;
  own: boolean;
  balance: Balances | null;
  avatar: Avatar | null;
  // Numbers only, for everyone. Never a list of names here.
  counts?: { followers: number; following: number };
  // The visitor's follow and block controls (a visitor's view only).
  relation?: ReactNode;
}>) {
  const pending = own && balance ? Math.max(0, Math.round(balance.pending)) : 0;
  const track = top ? top.track.toLowerCase() : undefined;
  return (
    <header className="pf-sp-profile pf-paper">
      {avatar ? (
        <div className="pf-sp-plate pf-sp-photo" data-track={track}>
          {/* The handle is next to the picture, so the picture needs no text of its own. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={avatar.url} alt="" width={160} height={160} decoding="async" referrerPolicy="no-referrer" />
        </div>
      ) : (
        <div className="pf-sp-plate" data-track={track} aria-hidden="true">
          <span className="pf-sp-plate-letter">{handle.charAt(0).toUpperCase()}</span>
        </div>
      )}
      <div className="pf-sp-who">
        <h1 id={PROFILE_HEADING_ID} tabIndex={-1} className="pf-sp-name pf-z-title">{handle}</h1>
        {bio ? <p className="pf-sp-bio">{bio}</p> : null}
        {counts ? (
          <p className="pf-sp-counts">
            <span>{counts.followers.toLocaleString("en-US")} {counts.followers === 1 ? "follower" : "followers"}</span>
            <span>{counts.following.toLocaleString("en-US")} following</span>
          </p>
        ) : null}
        {balance ? (
          <div className="pf-sp-ore">
            <Image className="pf-z-icon pf-sp-ore-icon" src="/loadout/sprites/ore.png" alt="" width={32} height={32} unoptimized />
            <p className="pf-sp-ore-line">
              <span className="pf-sp-ore-figure pf-z-figure">{formatOre(Math.max(0, balance.confirmed)).replace(/ Ore$/, "")}</span>
              <span className="pf-sp-ore-label pf-z-label">Ore</span>
            </p>
            {pending > 0 ? <p className="pf-sp-pending">{pending.toLocaleString("en-US")} Ore pending review</p> : null}
          </div>
        ) : null}
        <div className="pf-sp-actions">
          {own ? <OpenProfileEditButton primary>Edit profile</OpenProfileEditButton> : null}
          <ProfileShare />
          {relation}
        </div>
      </div>
    </header>
  );
}

// Own profile, no handle yet: the h1 says "Your profile" and one callout asks for a handle.
export function ChooseHandle(): ReactNode {
  return (
    <>
      <h1 id={PROFILE_HEADING_ID} tabIndex={-1} className="pf-prof-h1 pf-prof-h1-solo pf-z-title">Your profile</h1>
      <section className="pf-pr-next pf-paper" aria-labelledby="choose-handle-heading">
        <Callout tone="info" title="Next up">
          <h2 id="choose-handle-heading" className="pf-pr-next-title">Choose a handle</h2>
          <p>Your handle is how other builders see you. Until you choose one, you have no public profile.</p>
          <p>
            <OpenProfileEditButton primary>Choose a handle</OpenProfileEditButton>
          </p>
        </Callout>
      </section>
    </>
  );
}
