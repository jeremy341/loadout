import { requirePage } from "@/reviewer-dash/lib/guard";
import { NotifyForm } from "@/reviewer-dash/app/_components/NotifyForm";
import { Flash, PageHeader } from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

export default async function NotifyPage({ searchParams }: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await requirePage("owner");
  const { ok, error } = await searchParams;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Notify"
        description="Send a message to everyone or one builder."
      />

      <Flash error={error} ok={ok} />

      <NotifyForm />
    </div>
  );
}
