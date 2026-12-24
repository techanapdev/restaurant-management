"use client";
import { useState } from "react";
import { Button } from "@/components/ui";
import { useInstall } from "./hooks/use-install";
import { InstallDialog } from "./install-dialog";

/** Installs the app, or shows how on browsers that leave it to the user. Hidden inside the installed app. */
export function InstallButton({ hint, className }: { hint?: string; className?: string }) {
  const { installed, install } = useInstall();
  const [guide, setGuide] = useState(false);
  if (installed) return null;
  return (
    <div className={className}>
      <Button variant="secondary" onClick={async () => { if (!(await install())) setGuide(true); }}>ติดตั้งแอปบนเครื่องนี้</Button>
      {hint && <span>{hint}</span>}
      {guide && <InstallDialog onClose={() => setGuide(false)} />}
    </div>
  );
}
