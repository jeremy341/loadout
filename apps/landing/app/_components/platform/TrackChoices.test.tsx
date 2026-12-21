import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { TrackChoices } from "./TrackChoices";

// The Settings form holds the track in state, so a refused save cannot put the radios back to the saved track behind the builder.
const checkedTrack = (markup: string) => markup.match(/<input type="radio" name="track" checked="" value="([^"]*)"/)?.[1];

describe("track choices", () => {
  test("a held value is the checked track", () => {
    expect(checkedTrack(renderToStaticMarkup(<TrackChoices value="Systems" onChange={() => {}} />))).toBe("Systems");
    expect(checkedTrack(renderToStaticMarkup(<TrackChoices value="" onChange={() => {}} allowLater />))).toBe("");
  });

  test("a locked picker sends the held value", () => {
    expect(renderToStaticMarkup(<TrackChoices value="Compute" onChange={() => {}} locked />)).toContain('<input type="hidden" name="track" value="Compute"/>');
  });

  test("without a held value the default is checked", () => {
    expect(checkedTrack(renderToStaticMarkup(<TrackChoices defaultValue="Hardware" />))).toBe("Hardware");
  });
});
