import { notFound, redirect } from "next/navigation";
import { requireGuidelinesAck, requirePage } from "@/reviewer-dash/lib/guard";
import { shipPageGate } from "@/reviewer-dash/lib/shipPageGate";
import { PASSED_ON_HREF } from "@/reviewer-dash/lib/shipVisibility";

// Sits above loading.tsx, so a missing ship is a real 404 and not a 200 that turns into "Page not found". The same gates as the
// page run first, in the same order.
export default async function ShipLayout({ children, params }: { children: React.ReactNode; params: Promise<{ id: string }> }) {
  const access = await requirePage("reviewer");
  await requireGuidelinesAck(access);
  const gate = await shipPageGate(access, Number((await params).id));
  if (gate === "missing") notFound();
  if (gate === "passed_on") redirect(PASSED_ON_HREF);
  return children;
}
