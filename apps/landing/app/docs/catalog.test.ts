import { describe, expect, test } from 'bun:test';
import MiniSearch from 'minisearch';
import { docsAliases, docsGroupLabels } from './docs-data';
import { getDocs, getDocsGroups, getDocsSearchIndex, parsePublicDoc, validateDocsLinks } from './docs-source';
import { parseDocsMarkdown } from './docs-markdown';
import { docsSearchOptions } from './search-options';

describe('participant documentation scope', () => {
  const pages = getDocs();
  test('all public draft topics have a unique source and ordered directory', () => {
    expect(getDocsGroups().map((group) => group.label)).toEqual([...docsGroupLabels]);
    expect(pages).toHaveLength(33);
    expect(new Set(pages.map((page) => page.slug)).size).toBe(33);
    for (const slug of ['start','projects','shipping','review','progress','prizes','eras','faq','toolbelt','journal','teams','bans','orders','community','ideas','privacy','api']) expect(pages.some((page) => page.slug === slug)).toBe(true);
    expect(pages.every((page) => page.status === 'draft')).toBe(true);
  });
  test('preserves existing heading links and redirects', () => {
    expect(pages.find((page) => page.slug === 'start')?.headings.map((heading) => heading.id)).toContain('status');
    expect(pages.find((page) => page.slug === 'prizes')?.headings.map((heading) => heading.id)).toContain('custom-orders');
    for (const [alias, target] of Object.entries(docsAliases)) {
      expect(pages.some((page) => page.slug === alias)).toBe(false);
      expect(pages.some((page) => page.slug === target)).toBe(true);
    }
    expect(validateDocsLinks(pages)).toEqual([]);
  });
  test('searches public explanation text and points to matching heading anchors', () => {
    const search = MiniSearch.loadJSON(JSON.stringify(getDocsSearchIndex()), docsSearchOptions);
    const result = search.search('Requisition');
    expect(result.length).toBeGreaterThan(0);
    expect(result.every((item) => String(item.url).startsWith('/docs/'))).toBe(true);
    expect(result.some((item) => String(item.url).startsWith('/docs/requisitions#'))).toBe(true);
    for (const query of ['CodeScene','GitHub CLI','bootstrap prompt','branch protection']) expect(search.search(query)).toEqual([]);
  });
  test('excludes internal documents and unpublished economy calibration', () => {
    const text = pages.map((page) => page.body).join(' ');
    // Public on purpose: the planned 10% Era Ore bonus (approved 2026-10-14), and the rate of 10 Ore an hour, the level discount,
    // the 10% Field Requisition (so up to 30% off in total) and the planned prices (approved by the owner 2026-10-15).
    // Other calibration stays out.
    // "14 days" is the owner-decided account deletion window (lib/platform/privacy.ts default), so it may appear.
    expect(text).not.toMatch(/GitHub CLI|CodeScene|branch protection|promotion PR|bootstrap prompt|PLAN\//);
    expect(pages.find((page) => page.slug === 'eras')?.body).toMatch(/10% extra Ore/);
    for (const slug of ['contributing','architecture','references','operations','library','plans']) expect(pages.some((page) => page.slug === slug)).toBe(false);
    expect(text).toContain('Originality');
    expect(text).toContain('Technical Depth');
    expect(text).toContain('Execution');
    expect(text).toContain('Documentation');
  });
  test('does not state a fixed Era length', () => {
    const text = pages.map((page) => page.body).join(' ');
    expect(text).not.toMatch(/\bEras?\b[^.]*\btwo weeks\b/i);
  });
  test('keeps owner-decided wording: bans freeze Ore, no dollar rate, research is only a future idea', () => {
    const text = pages.map((page) => page.body).join(' ');
    expect(text).not.toMatch(/taken back|\$4\.35|4\.35 ?USD/i);
    expect(text).toMatch(/freezes your Ore/);
    expect(pages.find((page) => page.slug === 'bans')?.body).toMatch(/nothing is taken away/i);
    expect(pages.find((page) => page.slug === 'research')?.body).toMatch(/experimental idea for a later version/);
    expect(text).not.toMatch(/bonus Track XP/i);
  });
  test('rejects metadata that could accidentally expose a nonpublic document', () => {
    const source = '---\ntitle: Test\ndescription: Test page\ngroup: START HERE\norder: 1\nstatus: draft\n---\n## Overview\nBody';
    expect(parsePublicDoc('example', source).label).toBe('Test');
    expect(() => parsePublicDoc('../PLAN', source)).toThrow('slug');
    expect(() => parsePublicDoc('example', source.replace('status: draft', 'status: live'))).toThrow('draft');
    expect(() => parsePublicDoc('example', source.replace('START HERE', 'INTERNAL'))).toThrow('group');
    expect(() => parsePublicDoc('example', source.replace('order: 1', 'private: false\norder: 1'))).toThrow('keys');
  });
  test('assigns shared H2/H3 IDs and rejects conflicting explicit anchors', () => {
    const parsed = parseDocsMarkdown('## New wording {#old-id}\nBody\n### Evidence\nMore\n## Evidence');
    expect(parsed.headings).toEqual([{id:'old-id',text:'New wording',depth:2},{id:'evidence',text:'Evidence',depth:3},{id:'evidence-1',text:'Evidence',depth:2}]);
    expect(() => parseDocsMarkdown('## One {#same}\n## Two {#same}')).toThrow('Duplicate');
    expect(() => parseDocsMarkdown('# A second page title')).toThrow('H2/H3');
    expect(validateDocsLinks([parsePublicDoc('example', '---\ntitle: T\ndescription: D\ngroup: START HERE\norder: 1\nstatus: draft\n---\n## Overview\n[Missing](/docs/not-a-topic)')])).toEqual(['example: broken link /docs/not-a-topic']);
  });
});
