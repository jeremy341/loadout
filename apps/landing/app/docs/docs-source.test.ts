import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

describe('public Markdown source', () => {
  test('all thirty-three public draft pages have one flat canonical source', () => {
    const directory = resolve(import.meta.dir, '../../../../content/docs');
    expect(existsSync(directory)).toBe(true);
    expect(readdirSync(directory).filter((file) => file.endsWith('.md'))).toHaveLength(33);
  });

  test('no public page carries a note meant for the owner or a contributor', () => {
    const directory = resolve(import.meta.dir, '../../../../content/docs');
    const flagged = readdirSync(directory)
      .filter((file) => file.endsWith('.md'))
      .flatMap((file) => readFileSync(resolve(directory, file), 'utf8')
        .split('\n')
        .flatMap((line, index) => (/\[owner\b|\bTODO\b|\bFIXME\b/i.test(line) ? [`${file}:${index + 1}`] : [])));
    expect(flagged).toEqual([]);
  });
});
