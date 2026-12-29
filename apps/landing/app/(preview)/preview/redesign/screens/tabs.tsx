import ProjectsScreen from "./projects";
import "../tab-looks.css";

function Look({ look }: Readonly<{ look: "1" | "2" | "3" }>) {
  return (
    <div className="tab-look" data-look={look}>
      <ProjectsScreen />
    </div>
  );
}

export default function TornTagScreen() {
  return <Look look="1" />;
}

export function SlotScreen() {
  return <Look look="2" />;
}

export function PriceTagScreen() {
  return <Look look="3" />;
}
