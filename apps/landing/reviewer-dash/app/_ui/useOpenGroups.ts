import { useCallback, useEffect, useState } from "react";
import { initialOpen, toggled, withActive, withRemembered, type OpenGroups } from "./railModel";

// Which of the rail's groups are open, remembered per person. The remembered groups are read after the first paint, then the group
// holding the page opens on arrival.
export function useOpenGroups(activeGroup: string | null): { open: OpenGroups; toggle: (id: string) => void } {
  const [open, setOpen] = useState<OpenGroups>(() => initialOpen(activeGroup));

  useEffect(() => {
    setOpen(withRemembered);
  }, []);
  useEffect(() => {
    if (activeGroup) setOpen((current) => withActive(current, activeGroup));
  }, [activeGroup]);

  const toggle = useCallback((id: string) => setOpen((current) => toggled(current, id)), []);
  return { open, toggle };
}
