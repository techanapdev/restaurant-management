"use client";
import { useState } from "react";

/** Submit state of a small "create" form in a dialog. */
export function useCreate() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(run: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await run();
    } catch (err) {
      setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ ลองอีกครั้ง");
      setBusy(false);
    }
  }
  return { busy, error, submit };
}
