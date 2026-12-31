import Link from "next/link";
import type { ToolUsedRow } from "@/lib/platform/profile-data";
import { handleLabel } from "@/lib/platform/profile-view";
import { EmptyState } from "@/components/ui/EmptyState";
import { SectionLine } from "./SectionLine";
import "./profile.css";

// The Toolbelt view of a profile: the tools this builder has equipped into their projects, as a list of rows. Only confirmed uses of
// public tools reach here (listToolsUsedBy), so a visitor sees what the owner sees. Each row names the tool (a link to its page), its
// maker, the project it is used in and the use note.
export function ProfileToolbelt({ tools, own }: Readonly<{ tools: ToolUsedRow[]; own: boolean }>) {
  return (
    <section className="pf-pr-section" aria-labelledby="toolbelt-heading">
      <SectionLine id="toolbelt-heading" title="Toolbelt" count={<>{tools.length}<span className="pf-sr"> in all</span></>} />
      {tools.length === 0 ? (
        <EmptyState title="No tools equipped yet" action={own ? <Link href="/dashboard/projects">Open a project to equip one</Link> : undefined}>
          {own ? "Tools you equip in a project, once a reviewer confirms the use, are listed here." : "No confirmed tools to show yet."}
        </EmptyState>
      ) : (
        <ul className="pf-pr-tools pf-plate" data-testid="profile-tools">
          {tools.map((row) => (
            <li key={row.id}>
              <p className="pf-prof-tool-title">
                <Link href={`/dashboard/explore/${row.tool.id}`}>{row.tool.title}</Link>
                <span className="pf-pr-tool-by"> by {handleLabel(row.tool.ownerHandle)}</span>
              </p>
              <p className="pf-prof-note-line">
                Used in {row.project.title}. {row.note}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
