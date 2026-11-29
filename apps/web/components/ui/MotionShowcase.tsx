"use client";

import { useState } from "react";
import { Dialog } from "@/components/ui/Dialog";
import { LiveRegion } from "@/components/ui/LiveRegion";

export function MotionShowcase() {
  const [open, setOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      <button type="button" className="btn btn-primary btn-sm" onClick={() => setOpen(true)}>Open dialog</button>
      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setAnnouncement("Settings saved at " + new Date().toLocaleTimeString("en-GB"))}>
        Announce status
      </button>
      <LiveRegion message={announcement} />
      <Dialog open={open} onClose={() => setOpen(false)} title="Accessible dialog"
        footer={<div className="flex justify-end gap-2"><button className="btn btn-secondary btn-sm" onClick={() => setOpen(false)}>Cancel</button><button className="btn btn-primary btn-sm" onClick={() => { setAnnouncement("Changes saved"); setOpen(false); }}>Save</button></div>}>
        Focus moves into the dialog, Tab is trapped, Escape closes it, background scrolling is locked, and focus returns to the trigger.
      </Dialog>
    </div>
  );
}
