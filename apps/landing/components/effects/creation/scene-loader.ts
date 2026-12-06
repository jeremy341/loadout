// The one place the 3D pencil, and three with it, is asked for. The host asks as soon as a project is created, beside the slip's
// own download, so the 3D part does not have to wait for the slip to arrive before it can start.
let loading: Promise<typeof import("./pencil-scene")> | null = null;

export function loadScene(): Promise<typeof import("./pencil-scene")> {
  loading ??= import("./pencil-scene").catch((error: unknown) => {
    // A failed download is tried again for the next project.
    loading = null;
    throw error;
  });
  return loading;
}
