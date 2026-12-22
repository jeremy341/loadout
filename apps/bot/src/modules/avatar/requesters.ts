// Who made each pixel-art picture, and whose picture it shows, for the delete control. It lives in memory only, is capped, and is
// dropped first-in, first-out, so it cannot grow without bound. A restart empties it, so after a restart only helpers can delete.
// API: createRequesterMemory(limit) -> { remember(fileId, userId, subjectId?), requesterOf(fileId), subjectOf(fileId), forget(fileId) }.
export type RequesterMemory = {
  remember(fileId: string, userId: string, subjectId?: string): void;
  requesterOf(fileId: string): string | undefined;
  // The member whose picture it is, when the maker named someone else.
  subjectOf(fileId: string): string | undefined;
  forget(fileId: string): void;
};

export function createRequesterMemory(limit: number): RequesterMemory {
  const made = new Map<string, { maker: string; subject?: string }>();
  return {
    remember(fileId, userId, subjectId) {
      made.set(fileId, subjectId ? { maker: userId, subject: subjectId } : { maker: userId });
      if (made.size <= limit) return;
      const oldest = made.keys().next().value;
      if (oldest !== undefined) made.delete(oldest);
    },
    requesterOf: (fileId) => made.get(fileId)?.maker,
    subjectOf: (fileId) => made.get(fileId)?.subject,
    forget(fileId) {
      made.delete(fileId);
    },
  };
}
