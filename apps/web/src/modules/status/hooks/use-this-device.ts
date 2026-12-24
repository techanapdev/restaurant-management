"use client";
import { useEffect, useState } from "react";
import { deviceId } from "@/lib/device-id";

/** What this device could do if the connection dropped now. */
export function useThisDevice(tenantId: string, branchId: string) {
  const [state, setState] = useState<{ id: string; posKept: boolean } | null>(null);
  useEffect(() => {
    let current = true;
    const pos = new URL(`/t/${tenantId}/b/${branchId}/pos`, window.location.origin).href;
    void (async () => {
      const posKept = "caches" in window && !!(await caches.match(pos, { ignoreVary: true }).catch(() => undefined));
      if (current) setState({ id: deviceId(), posKept });
    })();
    return () => {
      current = false;
    };
  }, [tenantId, branchId]);
  return state;
}
