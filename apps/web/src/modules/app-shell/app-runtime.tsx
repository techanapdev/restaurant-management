"use client";
import { Button } from "@/components/ui";
import { useNewVersion } from "./hooks/use-new-version";
import { useServiceWorker } from "./hooks/use-service-worker";
import "./lib/install-prompt"; // starts listening: browsers offer the install once, early

/** On every signed-in screen and the PIN screen: works offline, and says when a newer version is out. */
export function AppRuntime() {
  useServiceWorker();
  const { available, later } = useNewVersion();
  if (!available) return null;
  // At the top on phones: the bottom is where orders are sent.
  return (
    <div role="status" className="fixed inset-x-3 top-3 z-40 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl border border-stone-300 bg-white p-4 text-stone-900 shadow-modal sm:top-auto sm:right-auto sm:bottom-3 sm:max-w-md">
      <p className="min-w-0 flex-1 basis-56">
        <span className="block font-medium">มีเวอร์ชันใหม่</span>
        <span className="block text-sm text-stone-600">ถ้ามีรายการในตะกร้า ส่งออร์เดอร์ก่อนแล้วค่อยโหลดใหม่</span>
      </p>
      <div className="flex gap-2">
        <Button variant="secondary" onClick={later}>ไว้ก่อน</Button>
        <Button onClick={() => window.location.reload()}>โหลดใหม่</Button>
      </div>
    </div>
  );
}
