// Who made each pixel-art picture, for the delete control. It lives in memory only, is capped, and is dropped first-in, first-out, so
// it cannot grow without bound. A restart empties it, so after a restart only helpers can delete a picture.
// API: createRequesterMemory(limit) -> { remember(fileId, userId), requesterOf(fileId), forget(fileId) }.
export type RequesterMemory = {
  remember(fileId: string, userId: string): void;
  requesterOf(fileId: string): string | undefined;
  forget(fileId: string): void;
};

export function createRequesterMemory(limit: number): RequesterMemory {
  const made = new Map<string, string>();
  return {
    remember(fileId, userId) {
      made.set(fileId, userId);
      if (made.size <= limit) return;
      const oldest = made.keys().next().value;
      if (oldest !== undefined) made.delete(oldest);
    },
    requesterOf: (fileId) => made.get(fileId),
    forget(fileId) {
      made.delete(fileId);
    },
  };
}
