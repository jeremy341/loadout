import { PageHeader } from "@/components/ui/PageHeader";
import { Skeleton } from "@/components/ui/Skeleton";
import "@/app/_components/platform/ideas.css";

export default function IdeasLoading() {
  return (
    <div className="pf-id" aria-busy="true">
      <PageHeader title="Ideas" lead="Post what you want to build. Vote, or offer to help." />
      <div className="pf-id-wall-loading">
        <Skeleton shape="block" count={4} label="Loading ideas" />
      </div>
    </div>
  );
}
