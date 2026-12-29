import ProjectsScreen from "./projects";
import "../side-looks.css";

function Look({ look }: Readonly<{ look: "a" | "b" | "c" | "d" }>) {
  return (
    <div className="side-look" data-look={look}>
      <ProjectsScreen />
    </div>
  );
}

export default function SidebarFloatingScreen() {
  return <Look look="a" />;
}

export function SidebarEdgeScreen() {
  return <Look look="b" />;
}

export function SidebarOrbitScreen() {
  return <Look look="c" />;
}

export function SidebarOpenScreen() {
  return <Look look="d" />;
}
