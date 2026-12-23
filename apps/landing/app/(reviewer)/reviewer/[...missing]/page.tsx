import { notFound } from "next/navigation";

export const metadata = { title: "Page not found" };

// Any address on the review host that no page owns. Without this it would fall through to the public 404, outside the desk.
export default function MissingDeskPage() {
  notFound();
}
