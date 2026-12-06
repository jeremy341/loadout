import Icon from "@hackclub/icons";
import type { NavModel } from "./nav";
import { RailNav } from "./RailNav";
import type { Counts } from "./railModel";
import { wrapTab } from "./railFocus";
import { onLinkClick, onScrimClick, useModalDialog } from "./useRailDrawer";

interface DrawerProps extends Counts {
  nav: NavModel;
  onClose: () => void;
}

function DrawerBody({ nav, counts, countLabels, onClose }: DrawerProps) {
  return (
    <div className="rv-drawer-body" onClick={(e) => onLinkClick(e, onClose)}>
      <div className="rv-drawer-head">
        <span className="hc-heading">LOADOUT Review</span>
        <button type="button" className="hc-btn hc-btn-ghost hc-btn-sm hc-btn-icon" aria-label="Close menu" onClick={() => onClose()}>
          <Icon glyph="view-close" size={20} aria-hidden />
        </button>
      </div>
      <RailNav nav={nav} collapsed={false} label="Reviewer site, full menu" counts={counts} countLabels={countLabels} />
    </div>
  );
}

// A native modal dialog: focus is trapped, Escape closes it, and focus returns to the button that opened it. The body is only mounted
// while it is open.
export function RailDrawer({ open, ...props }: DrawerProps & { open: boolean }) {
  const dialog = useModalDialog(open);
  return (
    <dialog
      ref={dialog}
      id="rv-drawer"
      className="hc-dialog rv-drawer"
      aria-label="Reviewer site menu"
      onClose={() => props.onClose()}
      onKeyDown={wrapTab}
      onClick={(e) => onScrimClick(e, dialog.current, props.onClose)}
    >
      {open && <DrawerBody {...props} />}
    </dialog>
  );
}
