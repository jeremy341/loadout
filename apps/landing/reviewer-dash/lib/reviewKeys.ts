// Enter in a one-line field makes the browser press the form's first submit button, which on the review form is Approve. A verdict
// is sent only by its own button or by Ctrl/Cmd+Enter (ReviewShortcuts), so a plain Enter in a field does nothing.
export function implicitSubmitKey(e: { key: string; ctrlKey: boolean; metaKey: boolean }, tagName: string): boolean {
  return e.key === "Enter" && !e.ctrlKey && !e.metaKey && tagName === "INPUT";
}
