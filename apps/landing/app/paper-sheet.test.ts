import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (path: string) => readFileSync(resolve(import.meta.dir, path), 'utf8').replace(/\r\n/g, '\n');
// The value of a custom property inside the first rule that starts with `selector {` and declares it.
function valueIn(css: string, selector: string, name: string) {
  const blocks = css.split('}').filter((block) => block.trim().replace(/\/\*[\s\S]*?\*\//g, '').trim().startsWith(`${selector} {`));
  for (const block of blocks) {
    const found = block.match(new RegExp(`${name}: ([^\n]+);\n`));
    if (found) return found[1];
  }
  return undefined;
}

// The redesigned homepage (.ulpi/design/homepage-redesign.md) puts every section on one shared sheet in home-zine.css, which
// repeats the platform's paper values because those only reach .pf. This keeps the copy honest.
describe('homepage zine sheet stock', () => {
  const platform = read('../styles/platform/tokens.css');
  const zine = read('./home-zine.css');
  test('dark values and edge shapes match the platform tokens', () => {
    for (const name of ['--pf-paper', '--pf-paper-sunk', '--pf-paper-shadow', '--pf-paper-top', '--pf-paper-bottom', '--pf-paper-left', '--pf-paper-right']) {
      const value = valueIn(platform, '.pf', name);
      expect(value, name).toBeDefined();
      expect(valueIn(zine, '.home .zsheet', name), name).toBe(value!);
      expect(valueIn(zine, '.home.zine .nav', name), name).toBe(value!);
    }
  });
  test('light values match the platform tokens', () => {
    for (const name of ['--pf-paper', '--pf-paper-sunk', '--pf-paper-shadow']) {
      const value = valueIn(platform, 'html[data-display-theme="light"] .pf', name);
      expect(value, name).toBeDefined();
      expect(valueIn(zine, '.home:has(#theme:checked) .zsheet', name), name).toBe(value!);
      expect(valueIn(zine, '.home.zine:has(#theme:checked) .nav', name), name).toBe(value!);
    }
  });
});
