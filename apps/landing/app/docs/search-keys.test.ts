import { describe, expect, test } from 'bun:test';
import { nextResultIndex } from './search-keys';

describe('search result keys', () => {
  test('Down reaches every result and stops at the last', () => {
    const visited = [0];
    for (let step = 0; step < 10; step++) visited.push(nextResultIndex('ArrowDown', visited.at(-1)!, 8)!);
    expect([...new Set(visited)]).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(visited.at(-1)).toBe(7);
  });
  test('Up goes back one and from the first result to the field', () => {
    expect(nextResultIndex('ArrowUp', 3, 8)).toBe(2);
    expect(nextResultIndex('ArrowUp', 0, 8)).toBe(-1);
  });
  test('Home and End jump to the ends; other keys keep their behaviour', () => {
    expect(nextResultIndex('Home', 5, 8)).toBe(0);
    expect(nextResultIndex('End', 0, 8)).toBe(7);
    for (const key of ['Enter', 'Tab', 'a', ' ']) expect(nextResultIndex(key, 2, 8)).toBeNull();
  });
});
