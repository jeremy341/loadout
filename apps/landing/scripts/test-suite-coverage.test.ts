import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, test } from "bun:test";

const scriptDirectory = path.dirname(fileURLToPath(import.meta.url));
const landingDirectory = path.dirname(scriptDirectory);
const repositoryDirectory = path.resolve(landingDirectory, "../..");
const packageJson = JSON.parse(readFileSync(path.join(landingDirectory, "package.json"), "utf8")) as {
  scripts: { test: string };
};

type TestInvocation = { paths: string[]; ignored: string[] };

function invocations(script: string): TestInvocation[] {
  return script.split(/\s*&&\s*/).flatMap((command) => {
    const tokens = command.match(/"[^"]*"|'[^']*'|\S+/g) ?? [];
    if (tokens[0] !== "bun" || tokens[1] !== "test") return [];

    const paths: string[] = [];
    const ignored = tokens.flatMap((token) => {
      const option = "--path-ignore-patterns=";
      if (!token.startsWith(option)) return [];
      return token.slice(option.length).replace(/^['"]|['"]$/g, "").split(",");
    });
    for (const token of tokens.slice(2)) {
      if (token.startsWith("--")) continue;
      paths.push(token.replace(/^['"]|['"]$/g, "").replace(/\\/g, "/"));
    }
    return [{ paths, ignored }];
  });
}

function globMatches(file: string, glob: string): boolean {
  const expression = glob
    .replace(/[.+^${}()|[\]\\]/g, "\\$&")
    .replace(/\*\*/g, "\u0000")
    .replace(/\*/g, "[^/]*")
    .replace(/\u0000/g, ".*");
  return new RegExp(`^${expression}$`).test(file);
}

function isCovered(file: string, calls: TestInvocation[]): boolean {
  return calls.some(({ paths, ignored }) => {
    const selected = paths.some((entry) => file === entry || file.startsWith(`${entry.replace(/\/$/, "")}/`));
    return selected && !ignored.some((glob) => globMatches(file, glob));
  });
}

describe("landing unit-test command", () => {
  test("includes every tracked or new unit test outside the browser suite", () => {
    const files = execFileSync(
      "git",
      ["ls-files", "--cached", "--others", "--exclude-standard", "--", "apps/landing"],
      { cwd: repositoryDirectory, encoding: "utf8" },
    )
      .split(/\r?\n/)
      .filter((file) => file.length > 0)
      .map((file) => file.slice("apps/landing/".length))
      .filter((file) => /(?:^|\/)[^/]+\.test\.[cm]?[jt]sx?$/.test(file));
    const calls = invocations(packageJson.scripts.test);
    const missing = files.filter((file) => !isCovered(file, calls));

    expect(missing).toEqual([]);
  });
});
