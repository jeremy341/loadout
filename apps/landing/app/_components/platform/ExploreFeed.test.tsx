import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { FeedCard } from "@/lib/platform/explore-feed";
import { ExploreFeed } from "./ExploreFeed";

const card = (id: string, flagship: boolean): FeedCard => ({
  id, title: id, description: null, track: "Tools", ownerHandle: "juniper", openSource: true, status: "approved", usedBy: 0,
  saved: false, kudos: 0, kudosGiven: false, own: false, flagship, entries: 0, lastAt: null, cover: null,
});

const draw = (cards: FeedCard[]) => renderToStaticMarkup(
  <ExploreFeed initial={cards} next={null} total={cards.length} offset={0} filter={{ q: "", track: null, saved: false }} nextHref={null} prevHref={null} />,
);

describe("ExploreFeed", () => {
  test("draws the first card large when it is a Flagship", () => {
    const html = draw([card("tape-deck", true), card("lintern", false)]);
    expect(html).toContain('data-lead="true"');
    expect(html.match(/>Flagship</g)).toHaveLength(1);
  });

  test("has no large card when nothing is marked", () => {
    const html = draw([card("tape-deck", false), card("lintern", false)]);
    expect(html).not.toContain("data-lead");
    expect(html).not.toContain(">Flagship<");
  });
});
