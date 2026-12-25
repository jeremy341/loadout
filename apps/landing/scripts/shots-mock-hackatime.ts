// Throwaway: a made-up Hackatime for the screenshot job. Every value is invented.
import { readFileSync } from "node:fs";
type Data = { spans: Record<string, { start_time: number; end_time: number }[]> };
const data = JSON.parse(readFileSync("/tmp/mock-spans.json", "utf8")) as Data;
const row = (name: string, hours: number) => ({ name, total_seconds: Math.round(hours * 3600), percent: 0 });
const files = [["src/desk/queue.ts", 9], ["src/desk/review.tsx", 7], ["src/lib/hours.ts", 5], ["README.md", 2], ["src/styles/desk.css", 3], ["docs/plan.md", 1]] as const;
Bun.serve({
  port: 4999,
  fetch(request) {
    const url = new URL(request.url);
    const only = url.searchParams.get("filter_by_project");
    if (url.pathname.endsWith("/heartbeats/spans")) return Response.json({ spans: data.spans[only ?? ""] ?? [] });
    if (url.pathname.endsWith("/trust_factor")) return Response.json({ trust_level: "yellow", trust_value: 1 });
    if (url.pathname.endsWith("/my/heartbeats")) {
      const day = Date.parse(url.searchParams.get("start_time") ?? "") / 1000;
      const beats = [];
      let at = day + 36_000;
      for (const [path, weight] of files) for (let i = 0; i < weight * 4; i++) beats.push({ time: (at += 100), project: "review-desk", entity: `/home/sample/review-desk/${path}` });
      for (let i = 0; i < 14; i++) beats.push({ time: (at += 100), project: "review-desk", entity: "/home/sample/notes/terminal" });
      return Response.json({ heartbeats: beats });
    }
    return Response.json({
      data: only
        ? { languages: [row("TypeScript", 21), row("CSS", 6.2), row("SQL", 3.1), row("Markdown", 2.4), row("Shell", 1.1), row("JSON", 0.8), row("YAML", 0.4), row("Docker", 0.2)] }
        : { languages: [row("TypeScript", 60), row("Python", 22), row("CSS", 9)], editors: [row("VS Code", 71), row("Neovim", 20)], operating_systems: [row("Linux", 80), row("macOS", 11)], machines: [row("desktop", 80), row("laptop", 11)] },
    });
  },
});
console.log("mock Hackatime on 4999");
