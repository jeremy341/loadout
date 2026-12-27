import { redirect } from "next/navigation";

// There is no home page: Projects is the first page. Sign-in, the logo and "Go home" still point here. Signed out, the shell layout
// shows the sign-in prompt instead of this page.
export default function DashboardIndex() {
  redirect("/dashboard/projects");
}
