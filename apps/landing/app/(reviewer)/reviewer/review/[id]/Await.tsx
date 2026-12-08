import type { ReactNode } from "react";

// Renders once an evidence read settles. Wrap it in <Suspense> so optional
// review details stream in after the main review data.
export async function Await<T>({
  promise,
  children,
}: {
  promise: Promise<T>;
  children: (value: T) => ReactNode;
}) {
  return children(await promise);
}
