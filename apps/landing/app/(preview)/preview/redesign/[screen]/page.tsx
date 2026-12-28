import { notFound } from "next/navigation";
import { SCREENS } from "../screens";

// Screens of the redesign drawn with made-up data, so they can be looked at on a preview build that has no database.
// Never served in production. Remove this folder before the branch is merged.
export const dynamic = "force-dynamic";
export const metadata = { title: "Redesign preview", robots: { index: false, follow: false } };

const allowed = () => process.env.VERCEL_ENV === "preview" || process.env.NODE_ENV !== "production";

export default async function PreviewScreen({ params }: { params: Promise<{ screen: string }> }) {
  if (!allowed()) notFound();
  const { screen } = await params;
  const Screen = SCREENS[screen];
  if (!Screen) notFound();
  return <Screen />;
}
