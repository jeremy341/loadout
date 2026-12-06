import { notFound } from "next/navigation";

// An address under /dashboard that no page owns. Next.js only uses a nested not-found page for a page that calls notFound(), so
// without this the public 404 would answer and the sidebar would be gone. Every real route is more specific and wins.
export default function MissingPage(): never {
  notFound();
}
