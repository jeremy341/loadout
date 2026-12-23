import { doubleDipLines, doubleDipView } from "@/reviewer-dash/lib/doubleDip";
import { Icon } from "@/reviewer-dash/app/_ui/ui";

// The banner for a project that matches another YSWS. It is an alert with its own tone and a bold title, so a reviewer
// sees it before crediting; the text stays at body size.
export function DoubleDipBanner({ systemNote }: { systemNote: string | null | undefined }) {
  const view = doubleDipView(systemNote ?? "");
  if (!view) return null;
  const { lead, matches } = doubleDipLines(view.text);
  return (
    <div className="hc-callout flex items-start gap-3" data-tone={view.tone} role="alert">
      <Icon glyph="important" size={22} className="shrink-0" />
      <div className="min-w-0 break-words">
        <p>
          <strong>{view.title}</strong>
        </p>
        {lead && <p className="mt-1 whitespace-pre-wrap">{lead}</p>}
        {matches.length > 0 && (
          <ul className="mt-1 list-disc pl-5">
            {matches.map((match, index) => (
              <li key={index}>{match}</li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
