// The 404 that knows names (.ulpi/design/site-navigation-record.md). A few addresses get one line of their own in place of
// the 404's second sentence. Every statement comes from content/docs/characters.md or the design system: Orry turns up
// at the bottom of the homepage, Goose Lee is a duck despite his name, Hannes taught Orry to mark safe routes. Nothing
// here is about the Slack bots, the mine accident or anyone's real role.

export type RockBottomName = { line: string; link?: { href: string; label: string } };

const ORRY: RockBottomName = {
  line: "This tunnel is Orry’s, and he is not sharing it. He digs near the bottom of the homepage and turns up when he feels like it.",
  link: { href: "/docs/characters#orry", label: "Meet Orry" },
};
const GOOSE: RockBottomName = {
  line: "No goose down here. Goose Lee is a duck, and he isn’t down here either.",
  link: { href: "/docs/characters#goose-lee", label: "Meet Goose Lee" },
};

const NAMES: Record<string, RockBottomName> = {
  orry: ORRY,
  mole: ORRY,
  goose: GOOSE,
  duck: GOOSE,
  hannes: {
    line: "Hannes isn’t on this level. He taught Orry to mark safe routes, so take one back up.",
    link: { href: "/docs/characters#orry", label: "Read about Hannes" },
  },
  jerry: { line: "Jerry isn’t on this level. Whoever you’re after, the way back is up." },
  dig: { line: "You can stop digging. This is as deep as it goes." },
  shaft: { line: "Wrong shaft. This one only goes down." },
};

/** The name line for a requested path such as "/orry" (one segment, any case, an optional trailing slash), or null. */
export function rockBottomName(path: string): RockBottomName | null {
  const match = /^\/([a-z]+)\/?$/i.exec(path);
  if (!match) return null;
  const name = match[1].toLowerCase();
  return Object.hasOwn(NAMES, name) ? NAMES[name] : null;
}
