import { requirePage } from "@/reviewer-dash/lib/guard";
import { NotifyForm } from "@/reviewer-dash/app/_components/NotifyForm";
import { PageHeader } from "@/reviewer-dash/app/_ui/ui";

export const dynamic = "force-dynamic";

export default async function NotifyPage() {
  await requirePage("owner");

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Notify"
        description="Draft a notification and preview it for everyone or one builder. Nothing is sent yet."
      />

      <NotifyForm />
    </div>
  );
}
