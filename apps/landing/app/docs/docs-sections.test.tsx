import { describe, expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { parseDocsMarkdown, remarkDocsHeadings, remarkDocsSections, remarkDocsTables } from './docs-markdown';
import { getDocs } from './docs-source';

const render = (body: string) => renderToStaticMarkup(
  <ReactMarkdown remarkPlugins={[remarkGfm, remarkDocsHeadings, remarkDocsTables, remarkDocsSections]} skipHtml>{body}</ReactMarkdown>,
).replace(/\n/g, '');

describe('one section per H2 inside the guide sheet', () => {
  test('keeps the introduction outside and each H2 with its H3s inside one sheet', () => {
    const html = render('Intro.\n\n## One {#first}\n\nA\n\n### Detail\n\nB\n\n## Two\n\nC');
    expect(html).toBe('<p>Intro.</p><section class="doc-sheet"><h2 id="first">One</h2><p>A</p><h3 id="detail">Detail</h3><p>B</p></section><section class="doc-sheet"><h2 id="two">Two</h2><p>C</p></section>');
  });
  test('every guide keeps its heading ids and has one sheet for each H2', () => {
    for (const page of getDocs()) {
      const html = render(page.body);
      expect([...html.matchAll(/<h[23] id="([^"]+)"/g)].map((match) => match[1]), page.slug).toEqual(page.headings.map((heading) => heading.id));
      expect(html.match(/<section class="doc-sheet">/g)?.length ?? 0, page.slug).toBe(page.headings.filter((heading) => heading.depth === 2).length);
    }
  });
  test('a result excerpt quotes prose first, and table rows without their column headings', () => {
    const { sections } = parseDocsMarkdown('## One\n\n| A | B |\n| - | - |\n| c | d |\n\nAfter.\n\n## Two\n\n| Head | Other |\n| - | - |\n| row | cell |');
    expect([sections[1].excerpt, sections[2].excerpt]).toEqual(['After.', 'row cell']);
  });
  test('search text keeps list items and table cells as separate words', () => {
    const { sections } = parseDocsMarkdown('## Cells\n\n| Track | Example |\n| --- | --- |\n| Tools | A CLI |\n\n- one\n- two with **bo**ld');
    expect(sections[1].text.replace(/\s+/g, ' ').trim()).toBe('Track Example Tools A CLI one two with bold');
  });
});
