import { ProjectsWelcomeArt } from "@/components/brand/ProjectsWelcomeArt";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { NEW_PROJECT_HREF } from "./NewProjectLink";

// The first empty Projects state: one calm sentence, one action, one small static drawing (hidden by "Hide ASCII drawings").
export function ProjectsEmpty() {
  return (
    <div className="pf-pl-empty pf-paper">
      <ProjectsWelcomeArt />
      <EmptyState
        title="No projects yet"
        action={
          <Button variant="primary" href={NEW_PROJECT_HREF} data-testid="new-project">
            Start a project
          </Button>
        }
      >
        Pick a track and say what it is. Your first project shows up here.
      </EmptyState>
    </div>
  );
}
