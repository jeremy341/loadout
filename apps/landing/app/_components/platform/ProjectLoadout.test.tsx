import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { ProjectLoadout, type ProjectLoadoutProps } from "./ProjectLoadout";

const EMPTY: ProjectLoadoutProps = { base: "/dashboard/projects/p1", repoUrl: null, demoUrl: null, equipped: [], slotsClosed: false, collaborators: [], hardware: false, open: true };
// Each group's words as a screen reader gets them, without the hidden slots.
const groups = (props: Partial<ProjectLoadoutProps>) =>
  [...renderToStaticMarkup(<ProjectLoadout {...EMPTY} {...props} />).matchAll(/<li>(.*?)<\/li>/g)].map(([, html = ""]) => ({
    html,
    words: html.replace(/<span[^>]*aria-hidden="true"[^>]*>[^<]*<\/span>/g, "").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim(),
  }));

describe("ProjectLoadout", () => {
  test("an empty project shows free slots that lead to where they are filled", () => {
    const [source, belt, people, ...rest] = groups({});
    expect(rest).toEqual([]);
    expect(source!.words).toBe("Source Add the source link");
    expect(source!.html).toContain('href="/dashboard/projects/p1?tab=settings"');
    expect(belt!.words).toBe("Toolbelt 2 free slots");
    expect(belt!.html).toContain('href="/dashboard/projects/p1?tab=toolbelt"');
    expect(people!.words).toBe("Invite a collaborator");
  });

  test("filled slots say what is in them, and one still waiting stays dashed", () => {
    const [source, demo, belt, hardware] = groups({
      repoUrl: "https://github.com/acme/tool",
      demoUrl: "https://tool.example/",
      equipped: [{ id: "u1", title: "shaftfs", status: "confirmed" }, { id: "u2", title: "gridlock", status: "pending" }],
      hardware: true,
    });
    expect(source!.words).toBe("Source tool github.com/acme");
    expect(source!.html).toContain('href="https://github.com/acme/tool"');
    expect(demo!.words).toBe("Demo tool.example");
    expect(belt!.words).toBe("Toolbelt shaftfs gridlock pending");
    expect(belt!.html.match(/data-filled="true"/g)).toHaveLength(1);
    expect(hardware!.html).toContain('href="/dashboard/projects/p1?tab=hardware"');
  });

  test("a locked project offers nothing to fill", () => {
    const [source, belt] = groups({ open: false, slotsClosed: true });
    expect(source!.words).toBe("Source No source link");
    expect(source!.html).not.toContain("<a ");
    expect(belt!.words).toBe("Toolbelt Nothing equipped");
    expect(belt!.html).not.toContain(">+<");
  });

  test("collaborators are named, and a full project has no slot to invite into", () => {
    const people = (count: number) => groups({ collaborators: ["ada", "bo", "cy", "di"].slice(0, count).map((handle, index) => ({ handle, status: index === 1 ? "invited" : "accepted" })) }).at(-1)!;
    expect(people(2).html).toContain("With ada, bo (invited)");
    expect(people(2).html).toContain("Manage collaborators");
    expect(people(2).html).toContain(">+<");
    expect(people(4).html).not.toContain(">+<");
  });
});
