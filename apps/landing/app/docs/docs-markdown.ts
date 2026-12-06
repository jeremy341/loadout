import GithubSlugger from 'github-slugger';
import { toString } from 'mdast-util-to-string';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import type { Root, Heading } from 'mdast';
import type { DocsHeading } from './docs-data';

function explicitHeadingId(node: Heading): string | undefined {
  const explicit = toString(node).match(/\s+\{#([a-z][a-z0-9-]*)\}$/);
  if (!explicit) return undefined;
  const last = node.children.at(-1);
  if (last?.type === 'text') last.value = last.value.replace(/\s+\{#[a-z][a-z0-9-]*\}$/, '');
  return explicit[1];
}
function describeHeading(node: Heading, slugger: GithubSlugger): DocsHeading {
  if (![2, 3].includes(node.depth)) throw new Error('Docs use H2/H3 headings beneath the page title');
  const explicit = explicitHeadingId(node);
  const text = toString(node).trim();
  const id = explicit ?? slugger.slug(text);
  node.data = { ...node.data, hProperties: { ...node.data?.hProperties, id } };
  return { id, text, depth: node.depth as 2 | 3 };
}
function assignHeadings(tree: Root): DocsHeading[] {
  const slugger = new GithubSlugger();
  const headings = tree.children.filter((node): node is Heading => node.type === 'heading').map((node) => describeHeading(node, slugger));
  const ids = new Set<string>();
  for (const { id } of headings) {
    if (!id || ids.has(id)) throw new Error(`Duplicate or empty heading id: ${id}`);
    ids.add(id);
  }
  return headings;
}
export function remarkDocsHeadings() {
  return (tree: Root) => { assignHeadings(tree); };
}
// Phone layout: each body cell carries its column header as data-label, so narrow screens can show a labelled block per row
// instead of crushing three columns. The roles keep the table readable as a table when the rows stop displaying as table parts.
type TableNode = { type: string; children?: TableNode[]; data?: { hName?: string; hProperties?: Record<string, unknown> } };
function labelTables(node: TableNode) {
  if (node.type === 'table' && node.children?.length) {
    const labels = node.children[0].children?.map((cell) => toString(cell as never).trim()) ?? [];
    node.data = { ...node.data, hProperties: { ...node.data?.hProperties, role: 'table' } };
    node.children.forEach((row, rowIndex) => {
      row.data = { ...row.data, hProperties: { ...row.data?.hProperties, role: 'row' } };
      row.children?.forEach((cell, index) => {
        const props = rowIndex === 0 ? { role: 'columnheader' } : { role: 'cell', 'data-label': labels[index] ?? '' };
        cell.data = { ...cell.data, hProperties: { ...cell.data?.hProperties, ...props } };
      });
    });
  }
  node.children?.forEach(labelTables);
}
export function remarkDocsTables() {
  return (tree: Root) => { labelTables(tree as unknown as TableNode); };
}
// One sheet of paper per H2 section: the H2 and everything up to the next H2 are wrapped in a <section>. Text before the first
// H2 stays outside, directly in the article. Run after remarkDocsHeadings, which only reads top-level headings.
export function remarkDocsSections() {
  return (tree: Root) => {
    const grouped: TableNode[] = [];
    let section: TableNode | undefined;
    for (const node of tree.children as unknown as TableNode[]) {
      if (node.type === 'heading' && (node as TableNode & { depth: number }).depth === 2) {
        section = { type: 'docsSection', data: { hName: 'section', hProperties: { className: ['doc-sheet'] } }, children: [] };
        grouped.push(section);
      }
      if (section) section.children!.push(node);
      else grouped.push(node);
    }
    tree.children = grouped as unknown as Root['children'];
  };
}
// Plain text of a block for search and result excerpts. List items and table cells are separate words, so they are joined with
// a space; inline text is not.
const separatedBlocks = new Set(['list', 'listItem', 'table', 'tableRow', 'blockquote']);
function blockText(node: TableNode): string {
  if (!separatedBlocks.has(node.type)) return toString(node as never);
  return (node.children ?? []).map(blockText).join(' ');
}
// What a search result quotes: the section's first prose, or a table's rows without its column headings.
function excerptText(nodes: TableNode[]): string {
  const prose = nodes.find((node) => ['paragraph', 'list', 'blockquote'].includes(node.type));
  if (prose) return blockText(prose);
  const table = nodes.find((node) => node.type === 'table');
  return table?.children?.slice(1).map(blockText).join(' ') ?? '';
}
export function parseDocsMarkdown(body: string) {
  const tree = unified().use(remarkParse).use(remarkGfm).parse(body);
  const headings = assignHeadings(tree);
  const sections: { id: string; heading: string; text: string; nodes: TableNode[] }[] = [{ id: '', heading: '', text: '', nodes: [] }];
  for (const node of tree.children) {
    if (node.type === 'html') continue;
    if (node.type === 'heading') {
      sections.push({ id: String(node.data?.hProperties?.id), heading: toString(node), text: '', nodes: [] });
    } else {
      sections.at(-1)!.text += `${blockText(node as unknown as TableNode)} `;
      sections.at(-1)!.nodes.push(node as unknown as TableNode);
    }
  }
  return { tree, headings, sections: sections.map(({ nodes, ...section }) => ({ ...section, excerpt: excerptText(nodes) })) };
}
