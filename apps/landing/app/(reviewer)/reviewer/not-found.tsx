import { ButtonLink } from "@/reviewer-dash/app/_ui/ui";

// A missing ship, builder, order or address on the review host, for signed-in staff: it stays inside the desk. The layout throws its
// own not-found for everyone else, and that one is caught above this file, so they still get the public 404 and learn nothing.
export default function DeskNotFound() {
  return (
    <div className="flex flex-col items-start gap-4">
      <div className="hc-page-head-text">
        <h1 className="hc-title">Page not found</h1>
        <p className="hc-page-desc">There is nothing at this address, or your role cannot open it.</p>
      </div>
      <ButtonLink href="/review">Go to the review queue</ButtonLink>
    </div>
  );
}
