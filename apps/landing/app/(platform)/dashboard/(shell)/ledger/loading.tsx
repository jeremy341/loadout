import { PageSkeleton } from "@/app/_components/platform/PageSkeleton";

export default function LedgerLoading() {
  return <PageSkeleton label="Loading the Ledger" blocks={2} />;
}
