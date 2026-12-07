// The messages collected for the next style run (W2.4). Memory only: nothing here is written to disk, and a restart empties it.
// A bounded list: past STYLE_BUFFER_MAX the oldest message is dropped first.
// API: createBuffer(max?) -> MessageBuffer; Collected is one message as the run needs it.
import { STYLE_BUFFER_MAX } from "./command";

export type Collected = { user: string; ts: string; text: string; at: number };

export type MessageBuffer = {
  add(message: Collected): void;
  // Drops every message by one of these people.
  forget(people: ReadonlySet<string>): void;
  // Drops messages that arrived before this time (in milliseconds).
  pruneBefore(ms: number): void;
  size(): number;
  // Returns the messages in arrival order and empties the buffer, so messages that arrive later go into the next run.
  take(): Collected[];
  clear(): void;
};

export function createBuffer(max: number = STYLE_BUFFER_MAX): MessageBuffer {
  let items: Collected[] = [];
  return {
    add(message) {
      items.push(message);
      if (items.length > max) items = items.slice(items.length - max);
    },
    forget(people) {
      items = items.filter((message) => !people.has(message.user));
    },
    pruneBefore(ms) {
      items = items.filter((message) => message.at >= ms);
    },
    size: () => items.length,
    take() {
      const taken = items;
      items = [];
      return taken;
    },
    clear() {
      items = [];
    },
  };
}
