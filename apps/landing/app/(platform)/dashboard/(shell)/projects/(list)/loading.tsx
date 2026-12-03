import { Skeleton } from "@/components/ui/Skeleton";
import "@/app/_components/platform/projects-list.css";

export default function Loading() {
  return (
    <div aria-busy="true">
      <Skeleton shape="row" count={2} label="Loading projects" />
      <ul className="pf-sg-grid">
        {Array.from({ length: 6 }, (_, index) => (
          <li key={index}>
            <Skeleton shape="card" />
          </li>
        ))}
      </ul>
    </div>
  );
}
