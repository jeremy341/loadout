import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { hardwareChecklist, softwareChecklist } from "@/lib/platform/build-checklist";
import { EMPTY_DRAFT } from "@/lib/platform/wizard";
import { BuildChecklist } from "./BuildChecklist";
import { CodingHoursRow } from "./CodingHoursRow";

const text = (markup: string) => markup.replace(/<[^>]*>/g, " ");

describe("build checklist", () => {
  test("hardware items say Not yet in words and draw no tick", () => {
    const markup = renderToStaticMarkup(<BuildChecklist items={hardwareChecklist()} label="Build files" />);
    expect(markup.match(/Not yet/g)).toHaveLength(4);
    expect(markup).toContain("Bill of materials");
    expect(markup).toContain("CAD source, or an Onshape link");
    expect(markup).not.toContain("check.png");
    expect(markup.toLowerCase()).not.toContain("lapse");
  });

  test("a met item gets the tick sprite and also says Done", () => {
    const items = softwareChecklist({ ...EMPTY_DRAFT, track: "Tools" });
    const markup = renderToStaticMarkup(<BuildChecklist items={items} label="What the build check looks at" />);
    expect(markup.match(/check\.png/g)).toHaveLength(1);
    expect(markup).toContain("Done");
    expect(markup).toContain("Waiting");
    expect(markup).not.toContain("Optional");
  });
});

describe("coding hours row", () => {
  test("waits without a number, a list or a block", () => {
    const markup = renderToStaticMarkup(<CodingHoursRow />);
    expect(markup).toContain("Coding hours");
    expect(markup).toContain("Waiting to connect.");
    expect(markup).not.toContain("Try again");
    expect(text(markup)).not.toMatch(/\d/);
    expect(markup).not.toContain("<ul");
  });

  test("a failed lookup shows the same row with a Try again link", () => {
    const markup = renderToStaticMarkup(<CodingHoursRow lastCheckFailed />);
    expect(markup).toContain("Waiting to connect.");
    expect(markup).toContain("The last check did not get an answer.");
    expect(markup).toContain("Try again");
    expect(text(markup)).not.toMatch(/\d/);
  });
});
