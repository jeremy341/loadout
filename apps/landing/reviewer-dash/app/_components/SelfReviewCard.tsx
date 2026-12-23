import { listSelfReviewCandidates, listSelfReviewGrants, SELF_REVIEW_DEFAULT_DAYS, SELF_REVIEW_MAX_DAYS } from "@/lib/platform/self-review";
import { addSelfReviewException, endSelfReviewException } from "@/reviewer-dash/app/actions";
import { ActionsHeader } from "@/reviewer-dash/app/_components/ActionsHeader";
import { ActionButton, Card, CardHeader, EmptyRow, formatDateTime, Input, NativeSelect, Table } from "@/reviewer-dash/app/_ui/ui";

// Who may do the first pass on their own ship, and until when (Pixl's self-review exceptions). Owners only; off until someone is named.
export async function SelfReviewCard() {
  const [people, grants] = await Promise.all([listSelfReviewCandidates(), listSelfReviewGrants()]);
  return (
    <Card padding="flush">
      <CardHeader title="Self-review exceptions" icon="private" count={grants.length} />
      <form action={addSelfReviewException} className="flex flex-wrap items-end gap-2 p-4">
        <NativeSelect name="personId" required defaultValue="" aria-label="Reviewer">
          <option value="" disabled>
            Pick a reviewer
          </option>
          {people.map((person) => (
            <option key={person.id} value={person.id}>
              {person.displayName}
            </option>
          ))}
        </NativeSelect>
        <Input name="days" type="number" min={1} max={SELF_REVIEW_MAX_DAYS} defaultValue={SELF_REVIEW_DEFAULT_DAYS} aria-label="Days" className="max-w-20" />
        <Input name="reason" required placeholder="Reason" aria-label="Reason" className="min-w-0 flex-1" />
        <ActionButton pendingLabel="Allowing..." confirm="Let this person do the first pass on their own ships until the days run out?">
          Allow
        </ActionButton>
      </form>
      <p className="hc-caption px-4 pb-4 text-sm">
        Nobody reviews their own ship unless named here. It covers the first pass only, pays no reviewer Ore, and someone else still
        gives the final verdict.
      </p>
      <Table headers={["Reviewer", "Until", "Reason", <ActionsHeader key="a" />]}>
        {grants.map((grant) => (
          <tr key={grant.id}>
            <td className="font-bold">{grant.name}</td>
            <td className="whitespace-nowrap">{formatDateTime(grant.expiresAt.toISOString())}</td>
            <td className="break-words">
              {grant.reason} <span className="hc-caption">({grant.grantedBy})</span>
            </td>
            <td className="text-right">
              <form action={endSelfReviewException}>
                <input type="hidden" name="id" value={grant.id} />
                <ActionButton variant="ghost" size="sm" pendingLabel="Ending..." confirm={`End ${grant.name}'s self-review exception now?`}>
                  End now
                </ActionButton>
              </form>
            </td>
          </tr>
        ))}
        {grants.length === 0 && <EmptyRow colSpan={4} title="Nobody has an exception" icon="private" />}
      </Table>
    </Card>
  );
}
