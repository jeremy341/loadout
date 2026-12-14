// The header for a table column that holds only row buttons. The visible cell stays empty; the words are for screen readers.
// The wrapper is the containing block: a bare `sr-only` span is absolutely positioned against the page, so inside a
// horizontally scrolling table it escapes the scroller and makes the whole page scroll sideways on a phone.
export function ActionsHeader({ label = "Actions" }: { label?: string }) {
  return (
    <span className="relative block size-0 overflow-hidden">
      <span className="sr-only">{label}</span>
    </span>
  );
}
