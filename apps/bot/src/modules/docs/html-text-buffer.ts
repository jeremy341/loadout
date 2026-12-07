const entities = new Map([
  ["amp", "&"], ["lt", "<"], ["gt", ">"], ["quot", '"'], ["apos", "'"], ["nbsp", " "],
]);
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[\da-f]+|#\d+|[a-z][a-z\d]*);/gi, (original, entity: string) => {
    const name = entity.toLowerCase();
    if (!name.startsWith("#")) return entities.get(name) ?? original;
    const hex = name.startsWith("#x");
    const point = Number.parseInt(name.slice(hex ? 2 : 1), hex ? 16 : 10);
    return point <= 0x10ffff ? String.fromCodePoint(point) : "";
  });
}

export class TextBuffer {
  private parts: string[] = [];
  private gap = "";
  private last = "";
  length = 0;
  trimmedEnd = 0;
  private afterCarriageReturn = false;

  append(text: string): void {
    if (!text) return;
    if (this.afterCarriageReturn && text.startsWith("\n")) text = text.slice(1);
    this.afterCarriageReturn = text.endsWith("\r");
    for (const match of text.matchAll(/\r\n|[\r\n]|[ \t]+|[^ \t\r\n]+/g)) this.appendRun(match[0]);
  }

  private appendRun(part: string): void {
    if (/^[\r\n]/.test(part)) {
      this.gap = this.gap.startsWith("\n") ? "\n\n" : "\n";
    } else if (/^[ \t]/.test(part)) {
      this.gap ||= " ";
    } else {
      this.flush(part);
    }
  }

  private flush(part: string): void {
    const skipSpace = this.gap === " " && (/^[.,;:!?%)\]]/.test(part) || /[(\[]/.test(this.last));
    if (this.length && !skipSpace) {
      this.parts.push(this.gap);
      this.length += this.gap.length;
    }
    this.parts.push(part);
    const trimmed = part.trimEnd();
    if (trimmed) this.trimmedEnd = this.length + trimmed.length;
    this.length += part.length;
    this.last = part.slice(-1);
    this.gap = "";
  }

  finish(): string {
    return this.parts.join("");
  }
}

export function titleText(value: string): string {
  return decodeEntities(value).replace(/\s+/g, " ").trim();
}

export function normalizeText(text: string): string {
  const buffer = new TextBuffer();
  buffer.append(text);
  return buffer.finish().trim();
}
