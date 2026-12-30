import { describe, expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import DocsSlugPage from './[slug]/page';

// The browser tests build with a database, so they never see what a database-less build does. See the note in layout.tsx.
describe('public Docs rendering', () => {
  test('the pages are never prebuilt, because their layout reads the session', () => {
    const layout = readFileSync(resolve(import.meta.dir, 'layout.tsx'), 'utf8');
    expect(layout).toContain('export const dynamic = "force-dynamic";');
  });

  test('a name every object inherits is not an old address', async () => {
    const answer = DocsSlugPage({ params: Promise.resolve({ slug: 'constructor' }) });
    await expect(answer).rejects.toMatchObject({ digest: expect.stringContaining('404') });
  });
});
