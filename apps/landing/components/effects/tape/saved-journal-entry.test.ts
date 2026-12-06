import { expect, test } from "bun:test";
import { queueSavedJournalEntry, takeSavedJournalEntry } from "./saved-journal-entry";

test("only the saved entry's card takes the mark, and only once", () => {
  queueSavedJournalEntry("entry-one");

  expect(takeSavedJournalEntry("entry-two")).toBe(false);
  expect(takeSavedJournalEntry(undefined)).toBe(false);
  expect(takeSavedJournalEntry("entry-one")).toBe(true);
  expect(takeSavedJournalEntry("entry-one")).toBe(false);
});

test("saving the same entry again marks it again", () => {
  queueSavedJournalEntry("entry-one");
  expect(takeSavedJournalEntry("entry-one")).toBe(true);

  queueSavedJournalEntry("entry-one");
  expect(takeSavedJournalEntry("entry-one")).toBe(true);
});

test("a save without an entry ID marks nothing", () => {
  queueSavedJournalEntry(undefined);

  expect(takeSavedJournalEntry(undefined)).toBe(false);
});

test("a saved-entry marker nobody picks up within ten seconds is dropped", () => {
  queueSavedJournalEntry("entry-one", 5_000);
  expect(takeSavedJournalEntry("entry-one", 5_000 + 10_001)).toBe(false);

  queueSavedJournalEntry("entry-one", 5_000);
  expect(takeSavedJournalEntry("entry-one", 5_000 + 9_999)).toBe(true);
});
