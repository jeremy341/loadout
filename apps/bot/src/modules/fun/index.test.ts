import { describe, expect, test } from "bun:test";
import { createFakeFilter, createFakeModelGate } from "../../contracts/fakes";
import { CHANNEL, HELP_CHANNEL, HELPER_ID, MEMBER_ID, fakeApp, fakeCtx } from "../_testkit";
import { createCatalog } from "../commands/catalog";
import { createFunModule } from "./index";
import { ROAST_REMOVE_ACTION } from "./rules";

const OTHER = "U0000000OTH";

type Sent = { text: string; response_type?: string };

function jsonFetch(byHost: Record<string, unknown>): typeof fetch & { urls: string[] } {
  const urls: string[] = [];
  const fetcher = (async (input: string | URL) => {
    const url = String(input);
    urls.push(url);
    const host = new URL(url).hostname;
    return byHost[host] === undefined ? new Response("no", { status: 500 }) : new Response(JSON.stringify(byHost[host]), { status: 200 });
  }) as unknown as typeof fetch & { urls: string[] };
  fetcher.urls = urls;
  return fetcher;
}

async function setup(opts: { reply?: string; enabled?: boolean; fetch?: ReturnType<typeof jsonFetch>; block?: boolean } = {}) {
  const app = fakeApp();
  const ai = createFakeModelGate({ reply: opts.reply ?? "You have 40 tabs open and call it research.", enabled: opts.enabled ?? true });
  const ctx = fakeCtx({ ai });
  const fetcher = opts.fetch ?? jsonFetch({});
  await createFunModule({ catalog: createCatalog(), fetch: fetcher, filter: createFakeFilter(() => (opts.block ? "money" : null)) }).register(app, ctx);
  const run = async (name: string, text: string, channel = CHANNEL, user = MEMBER_ID): Promise<Sent[]> => {
    const sent: Sent[] = [];
    await app.commands.get(name)?.({ ack: async () => undefined, command: { text, user_id: user, channel_id: channel }, respond: async (m: Sent) => { sent.push(m); } });
    return sent;
  };
  return { app, ctx, ai, fetcher, run };
}

describe("/loadout-joke", () => {
  test("posts a safe joke in the channel, and privately in the help channel", async () => {
    const fetcher = jsonFetch({ "v2.jokeapi.dev": { error: false, safe: true, type: "single", joke: "Bugs are features." } });
    const t = await setup({ fetch: fetcher });
    expect(await t.run("/loadout-joke", "")).toEqual([{ text: "Bugs are features.", response_type: "in_channel" }]);
    expect((await t.run("/loadout-joke", "", HELP_CHANNEL))[0]?.response_type).toBe("ephemeral");
    expect(fetcher.urls[0]).toContain("safe-mode");
  });

  test("no answer, or a joke the filter refuses, gives a private fixed line", async () => {
    expect((await (await setup()).run("/loadout-joke", ""))[0]).toEqual({ text: "No joke right now. Try again in a moment.", response_type: "ephemeral" });
    const blocked = await setup({ block: true, fetch: jsonFetch({ "v2.jokeapi.dev": { error: false, safe: true, type: "single", joke: "x" } }) });
    expect((await blocked.run("/loadout-joke", ""))[0]?.response_type).toBe("ephemeral");
  });
});

describe("/loadout-roast", () => {
  test("posts a roast of the asker with a Remove button, and sends the model no name or id", async () => {
    const t = await setup();
    expect(await t.run("/loadout-roast", "")).toEqual([]);
    expect(t.app.posts).toHaveLength(1);
    expect(t.app.posts[0]?.text).toBe(`<@${MEMBER_ID}> asked for a roast: You have 40 tabs open and call it research.`);
    expect(t.ai.calls[0]?.lane).toBe("roast");
    expect(`${t.ai.calls[0]?.system} ${t.ai.calls[0]?.prompt}`).not.toContain(MEMBER_ID.slice(1));
  });

  test("roasts a mentioned member, and they, the asker or a helper can remove it, but nobody else", async () => {
    const t = await setup();
    await t.run("/loadout-roast", `<@${OTHER}>`);
    expect(t.app.posts[0]?.text).toContain(`<@${MEMBER_ID}> asked me to roast <@${OTHER}>:`);
    const press = (user: string) => t.app.actions.get(ROAST_REMOVE_ACTION)?.({
      ack: async () => undefined,
      body: { user: { id: user }, channel: { id: CHANNEL }, message: { ts: "1700000000.000001" } },
      action: { value: `${MEMBER_ID}:${OTHER}` },
    });
    await press("U0000000NOB");
    expect(t.app.deleted).toEqual([]);
    expect(t.app.ephemerals.at(-1)?.text).toContain("Only the person who asked");
    for (const user of [OTHER, MEMBER_ID, HELPER_ID]) await press(user);
    expect(t.app.deleted).toHaveLength(3);
    // The Slack helper paces calls to one channel about a second apart, so this test runs for several seconds.
  }, 20_000);

  test("not in the help channel, not without a model, not twice a minute, and a typed name gets the usage line", async () => {
    const t = await setup();
    expect((await t.run("/loadout-roast", "", HELP_CHANNEL))[0]?.text).toBe("That is not on in this channel.");
    expect((await t.run("/loadout-roast", "@ada"))[0]?.text).toContain("Use: /loadout-roast");
    await t.run("/loadout-roast", "");
    expect((await t.run("/loadout-roast", ""))[0]?.text).toContain("Too many commands");
    expect(t.app.posts).toHaveLength(1);
    const off = await setup({ enabled: false });
    expect((await off.run("/loadout-roast", ""))[0]?.text).toBe("Roasts need the model, which is not set up here.");
  });

  test("a roast the filter refuses is not posted", async () => {
    const t = await setup({ block: true });
    expect((await t.run("/loadout-roast", ""))[0]?.text).toBe("No roast right now. Try again in a moment.");
    expect(t.app.posts).toEqual([]);
  });
});

describe("/loadout-urban", () => {
  const dictionary = { "api.urbandictionary.com": { list: [{ definition: "[honestly], for real", thumbs_up: 9 }] } };

  test("explains a word privately from the dictionary, cleaned up by the model", async () => {
    const t = await setup({ reply: "It means honestly, no lie.", fetch: jsonFetch(dictionary) });
    const sent = await t.run("/loadout-urban", "no cap");
    expect(sent).toEqual([{ text: "no cap: It means honestly, no lie.", response_type: "ephemeral" }]);
    expect(t.ai.calls[0]?.lane).toBe("slang");
    expect(t.ai.calls[0]?.prompt).toContain("honestly, for real");
  });

  test("NONE from the model, no definitions, a bad word or a word the filter refuses gives the fixed line", async () => {
    const none = await setup({ reply: "NONE", fetch: jsonFetch(dictionary) });
    expect((await none.run("/loadout-urban", "no cap"))[0]?.text).toBe("I could not find a clean meaning for that.");
    const empty = await setup();
    expect((await empty.run("/loadout-urban", "no cap"))[0]?.text).toBe("I could not find a clean meaning for that.");
    const bad = await setup({ fetch: jsonFetch(dictionary) });
    expect((await bad.run("/loadout-urban", "<@U1>"))[0]?.text).toContain("Use: /loadout-urban");
    const blocked = await setup({ block: true, fetch: jsonFetch(dictionary) });
    expect((await blocked.run("/loadout-urban", "no cap"))[0]?.text).toBe("I could not find a clean meaning for that.");
    expect(blocked.fetcher.urls).toEqual([]);
  });
});
