import { notFound } from "next/navigation";
import { requireAccess } from "@/lib/platform/session";
import { requirePage } from "@/reviewer-dash/lib/guard";
import { ActionButton, Card, CardHeader, DescriptionList, Field, Flash, Input, Mono, PageHeader } from "@/reviewer-dash/app/_ui/ui";
import { grantSuperadmin } from "./actions";
import { bootstrapSecret, mayBootstrap } from "./bootstrap";

export const dynamic = "force-dynamic";

export const metadata = { title: "Superadmin" };

// Stasis's /superadmin (references/stasis @ 7a230ced9ad793f0ad4cda30a7d71c02a58da6b6, app/superadmin/page.tsx): one button that
// grants the signed-in person the admin marker. Stasis shows the page to anyone and lets the API say no; here the page itself is
// a 404 until LOADOUT_SUPERADMIN_BOOTSTRAP_SECRET is set (nothing to find while the switch is off), and the page shows who is
// signed in so the person can see which account the grant lands on. The grant is for existing staff: the reviewer site answers
// 404 to a person with no role before this page is reached.
//
// The gates, in order (the route matrix says this page needs the "reviewer" role, like every other page on the desk):
//   1. impersonation is off or the secret is unset or weak: 404, so nothing answers while the switch is off;
//   2. requirePage("reviewer"): the desk's own gate, the same as every page. No role is a 404, a role that is not enough goes to its
//      own landing page, and a reviewer removed on the Team page loses the page at once (the desk lays that change over the grants);
//   3. mayBootstrap: only an owner or someone already holding the admin marker. This is who may use the page, and it is unchanged.
export default async function SuperadminPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  if (!bootstrapSecret()) notFound();
  await requirePage("reviewer");
  const viewer = await requireAccess("reviewer");
  // The shared secret alone is not enough: only an owner or someone who already holds the admin marker may open the page.
  if (!mayBootstrap({ isOwner: viewer.access.isOwner, roles: viewer.roles })) notFound();
  const { ok, error } = await searchParams;
  const isAdmin = viewer.roles.includes("admin");

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6">
      <PageHeader title="Superadmin" description="Grant yourself the admin marker, which opens impersonation. It adds no other access." />
      <Flash error={error} ok={ok} />
      <Card>
        <CardHeader title="Signed in as" icon="person-card" />
        <DescriptionList
          items={[
            ["Name", viewer.displayName],
            ["Email", <Mono key="email">{viewer.email}</Mono>],
            ["Admin marker", isAdmin ? "Granted" : "Not granted"],
          ]}
        />
      </Card>
      <Card>
        <CardHeader title="Grant admin access" icon="admin-badge" />
        <form action={grantSuperadmin} className="flex flex-col gap-3">
          <Field label="Bootstrap secret" hint="Held by whoever runs the deployment. Every attempt is recorded.">
            <Input name="secret" type="password" required autoComplete="off" />
          </Field>
          <div>
            <ActionButton icon="admin-badge" pendingLabel="Granting...">
              Grant admin access
            </ActionButton>
          </div>
        </form>
      </Card>
    </div>
  );
}
