import "@/reviewer-dash/app/_ui/stacked-table.css";
import Link from "next/link";
import { ReviewSettingsHeader } from "../ReviewSettingsHeader";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { MAX_CUSTOM_MACRO_TEXT_LENGTH, REVIEW_MACROS } from "@/reviewer-dash/lib/reviewMacros";
import { listTeamMacros, type TeamMacro } from "@/lib/platform/team-macros-data";
import { databaseConfigured } from "@/lib/platform/db";
import { ActionButton, Card, CardHeader, Details, Field, Input, Mono, Table, Textarea } from "@/reviewer-dash/app/_ui/ui";
import { DeskForm } from "../../fulfillment/DeskForm";
import "../../fulfillment/desk.css";
import { deleteMacro, saveMacro } from "./actions";

export const metadata = { title: "Review macros" };
export const dynamic = "force-dynamic";

function MacroFields({ macro }: { macro?: TeamMacro }) {
  return (
    <>
      <input type="hidden" name="id" value={macro?.id ?? ""} />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Trigger" hint="Starts with /, such as /demo.">
          <Input name="trigger" required maxLength={32} defaultValue={macro?.trigger} />
        </Field>
        <Field label="Name">
          <Input name="label" required maxLength={60} defaultValue={macro?.label} />
        </Field>
      </div>
      <Field label="Text" hint="{track} becomes the ship's track.">
        <Textarea name="text" required rows={4} maxLength={MAX_CUSTOM_MACRO_TEXT_LENGTH} defaultValue={macro?.text} />
      </Field>
    </>
  );
}

// The built-in note shortcuts, owner only. A reviewer types a trigger such as /track and a space in the note to the builder and it
// becomes the text. Built-ins are set in code (reviewer-dash/lib/reviewMacros.ts); each reviewer's own macros live in Settings.
export default async function ReviewMacrosPage() {
  await requirePage("owner");
  const team = await listTeamMacros();
  return (
    <div className="flex flex-col gap-6">
      <ReviewSettingsHeader active="macros" description="Canned messages for the note to the builder. A reviewer types a trigger such as /track and a space, and it becomes the text."
      />
      {databaseConfigured() && (
        <>
          {team.length > 0 && (
            <Card>
              <CardHeader title="Team macros" icon="docs" count={team.length} />
              <div className="flex flex-col gap-2">
                {team.map((macro) => (
                  <Details key={macro.id} summary={`${macro.trigger}  ${macro.label}`}>
                    <DeskForm action={saveMacro} submit="Save macro" pending="Saving..." variant="outline">
                      <MacroFields macro={macro} />
                    </DeskForm>
                    <form action={deleteMacro} className="mt-3">
                      <input type="hidden" name="id" value={macro.id} />
                      <ActionButton variant="ghost" size="sm" pendingLabel="Deleting..." confirm={`Delete ${macro.trigger}?`}>
                        Delete
                      </ActionButton>
                    </form>
                  </Details>
                ))}
              </div>
            </Card>
          )}
          <Details summary="New macro">
            <DeskForm action={saveMacro} submit="Add macro" pending="Adding..." variant="outline">
              <MacroFields />
            </DeskForm>
          </Details>
        </>
      )}
      <Card padding="flush">
        <CardHeader title="Built-in macros" icon="docs" count={REVIEW_MACROS.length} />
        <div className="stk">
        <Table headers={["Trigger", "Name", "Text"]}>
          {REVIEW_MACROS.map((macro) => (
            <tr key={macro.trigger} className="align-top">
              <td className="whitespace-nowrap">
                <Mono>{macro.trigger}</Mono>
              </td>
              <td className="whitespace-nowrap font-bold">{macro.label}</td>
              <td className="max-w-xl whitespace-normal" data-wide>
                <span className="whitespace-pre-wrap break-words text-sm">{macro.text}</span>
              </td>
            </tr>
          ))}
        </Table>
        </div>
        <p className="hc-caption px-4 py-3 text-sm">
          <Mono>{"{track}"}</Mono> in a macro becomes the ship&apos;s one track. Reviewers add their own macros in{" "}
          <Link href="/settings#review" className="hc-link">
            Settings
          </Link>
          .
        </p>
      </Card>
    </div>
  );
}
