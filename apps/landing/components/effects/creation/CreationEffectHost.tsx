"use client";

import { Component, useEffect, useState, useSyncExternalStore, type ComponentType, type ReactNode } from "react";
import { useMotionPreference } from "@/app/_components/motion-preference";
import { clearCreation, readCreation, subscribeCreation, type Creation } from "./creation-store";
import { loadScene } from "./scene-loader";

type Slip = ComponentType<Readonly<{ creation: Creation }>>;

// The host sits in the root layout, so a failure inside a decoration must never reach the app's error screen.
class Quiet extends Component<Readonly<{ children: ReactNode }>, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

const nothing = () => null;

// Draws nothing, and loads nothing, until a project has just been created.
export function CreationEffectHost() {
  const creation = useSyncExternalStore(subscribeCreation, readCreation, nothing);
  const [Slip, setSlip] = useState<Slip | null>(null);
  const { paused } = useMotionPreference();

  useEffect(() => {
    if (!creation) return;
    let live = true;
    // A builder with motion off never downloads the 3D pencil. A failed download leaves the flat one, so it is not an error.
    if (!paused) loadScene().catch(() => undefined);
    import("./CreationSlip").then(
      (module) => {
        if (live) setSlip(() => module.CreationSlip);
      },
      () => clearCreation(creation.id),
    );
    return () => {
      live = false;
    };
  }, [creation, paused]);

  if (!creation || !Slip) return null;
  return (
    <Quiet key={creation.id}>
      <Slip creation={creation} />
    </Quiet>
  );
}
