import { NewProjectWizard } from "@/app/_components/platform/NewProjectWizard";
import { FocusFrame } from "@/components/shell/FocusFrame";

// The New project screen at its first step, in the frame the focus layout draws. The wizard keeps its state in the browser, so this
// needs no account and no database; pressing Create project is refused by the server.
export default function NewProjectScreen() {
  return (
    <FocusFrame>
      <NewProjectWizard hackatime={{ state: "not-configured", hasStoredLink: false }} />
    </FocusFrame>
  );
}
