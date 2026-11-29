"use client";
import { useEffect, useState } from "react";
interface BeforeInstallPromptEvent extends Event { prompt: () => Promise<void>; }
export function PwaUi() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [offline, setOffline] = useState(false);
  useEffect(() => {
    const onPrompt = (event: Event) => { event.preventDefault(); setInstallEvent(event as BeforeInstallPromptEvent); };
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    update();
    return () => { window.removeEventListener("beforeinstallprompt", onPrompt); window.removeEventListener("online", update); window.removeEventListener("offline", update); };
  }, []);
  return (
    <>
      {offline ? <div role="status" className="px-4 py-1 text-center text-xs" style={{ background: "var(--color-warning)", color: "#111" }}>You are offline — showing cached pages where available.</div> : null}
      {installEvent ? <button type="button" className="btn btn-secondary btn-sm fixed bottom-4 right-4 z-40" onClick={async () => { await installEvent.prompt(); setInstallEvent(null); }}>Install app</button> : null}
    </>
  );
}
