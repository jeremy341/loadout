import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const read = (path: string) => readFileSync(resolve(import.meta.dir, path), 'utf8').replace(/\r\n/g, '\n');
// The value of a custom property inside the first rule that starts with `selector {` and declares it.
function valueIn(css: string, selector: string, name: string) {
  const blocks = css.split('}').filter((block) => block.trim().replace(/\/\*[\s\S]*?\*\//g, '').trim().startsWith(`${selector} {`));
  for (const block of blocks) {
    const found = block.match(new RegExp(`${name}: ([^\\n]+);\\n`));
    if (found) return found[1];
  }
  return undefined;
}

// The public Docs repeat the platform's paper and field-edge values because they only reach .pf. This keeps the copy honest.
describe('public Docs paper stock', () => {
  const platform = read('../../styles/platform/tokens.css');
  const docs = read('../docs.css');
  const shared = ['--pf-paper', '--pf-paper-sunk', '--pf-paper-title', '--pf-paper-shadow', '--pf-page-top', '--pf-page-mid', '--pf-page-end', '--pf-page-glow', '--pf-page-line'];
  test('dark values and edge shapes match the platform tokens', () => {
    for (const name of [...shared, '--pf-paper-top', '--pf-paper-bottom', '--pf-paper-left', '--pf-paper-right']) {
      const value = valueIn(platform, '.pf', name);
      expect(value, name).toBeDefined();
      expect(valueIn(docs, '.docs', name), name).toBe(value!);
    }
  });
  test('light values match the platform tokens', () => {
    for (const name of shared) {
      const value = valueIn(platform, 'html[data-display-theme="light"] .pf', name);
      expect(value, name).toBeDefined();
      expect(valueIn(docs, '.docs:has(#theme:checked)', name), name).toBe(value!);
    }
  });
  test('the search field edge matches the platform field edge in both themes', () => {
    const base = read('../_components/platform/platform.css');
    expect(valueIn(base, '.pf', '--pf-field-bd')).toBeDefined();
    expect(valueIn(docs, '.docs', '--pf-field-bd')).toBe(valueIn(base, '.pf', '--pf-field-bd')!);
    expect(valueIn(docs, '.docs:has(#theme:checked)', '--pf-field-bd')).toBe(valueIn(base, 'html[data-display-theme="light"] .pf', '--pf-field-bd')!);
  });
});
