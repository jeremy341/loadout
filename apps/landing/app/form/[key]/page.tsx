import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Callout } from "@/components/ui/Callout";
import { PageHeader } from "@/components/ui/PageHeader";
import { ImpersonationBanner } from "@/app/_components/platform/ImpersonationBanner";
import { PlatformNotice } from "@/app/_components/platform/PlatformNotice";
import { FocusFrame } from "@/components/shell/FocusFrame";
import { databaseConfigured } from "@/lib/platform/db";
import { formAcceptsResponses, formQuestionsReady, formResponseRevision } from "@/lib/platform/participant-forms";
import { getParticipantForm } from "@/lib/platform/participant-forms-data";
import { readViewer } from "@/lib/platform/session";
import { ParticipantForm } from "./ParticipantForm";
import "./forms.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Form - LOADOUT",
  robots: { index: false, follow: false },
};

export default async function ParticipantFormPage({ params }: { params: Promise<{ key: string }> }) {
  if (!databaseConfigured()) {
    return <PlatformNotice title="Not connected">This environment has no database, so participant forms cannot load.</PlatformNotice>;
  }

  const viewer = await readViewer();
  if (!viewer) {
    return (
      <FocusFrame>
        <div className="pf-form-page">
          <PageHeader title="Sign in to continue" lead="The participant platform uses your Hack Club account." />
          <Button href="/dashboard/sign-in" variant="primary">Go to sign-in</Button>
        </div>
      </FocusFrame>
    );
  }

  const { key } = await params;
  const form = await getParticipantForm(key, viewer.id);
  if (!form) notFound();

  const now = new Date();
  const acceptsResponses = formAcceptsResponses({ open: form.open, closeAt: form.closeAt }, now);
  const ready = formQuestionsReady(form.config.questions);
  const closeAtTime = typeof form.closeAt === "string" ? Date.parse(form.closeAt) : Number.NaN;
  const closeTimePassed = Number.isFinite(closeAtTime) && closeAtTime <= now.getTime();

  return (
    <FocusFrame>
      <ImpersonationBanner />
      <div className="pf-form-page">
        <PageHeader title={form.config.title} />
        {form.config.description ? <p className="pf-form-description">{form.config.description}</p> : null}

        {form.submittedAt ? (
          <Callout title="Already submitted" live>A response from your account is already on file for this form.</Callout>
        ) : !acceptsResponses ? (
          <Callout tone="warning" title="Form closed" live>
            {closeTimePassed ? "The closing time has passed." : "The owner closed submissions for this form."}
          </Callout>
        ) : !ready ? (
          <Callout title="Form not ready" live>This form is not ready to accept responses yet.</Callout>
        ) : (
          <ParticipantForm formKey={key} formRevision={formResponseRevision(key, form.config)} questions={form.config.questions} />
        )}
      </div>
    </FocusFrame>
  );
}
