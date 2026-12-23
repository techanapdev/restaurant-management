"use client";
import { useCallback } from "react";
import { isUnsynced } from "@rm/restaurant";
import { signOut } from "@/app/login/actions";
import { useConfirm, useToast } from "@/components/ui";
import { forgetUser, offlineStore } from "@/modules/offline-cash/lib/offline-store";

/** Sign out, after warning about offline cash not sent yet. Table data stored for offline use is forgotten; that cash is not. */
export function useSafeSignOut() {
  const confirm = useConfirm();
  const toast = useToast();
  return useCallback(async () => {
    if (!navigator.onLine) {
      toast.error("ออฟไลน์อยู่ ออกจากระบบไม่ได้", "รอให้กลับมาออนไลน์ก่อน");
      return;
    }
    const unsent = (await offlineStore().all().catch(() => [])).filter(isUnsynced).length;
    if (unsent > 0) {
      const ok = await confirm({
        title: `ยังมีเงินสดออฟไลน์ ${unsent} รายการที่ยังไม่ส่ง`,
        description: "ควรรอให้ส่งครบก่อน ถ้าออกตอนนี้ รายการยังอยู่ในเครื่องนี้ และจะส่งเมื่อมีคนที่รับเงินได้เข้าระบบบนเครื่องนี้ อย่าล้างข้อมูลเบราว์เซอร์",
        confirmLabel: "ออกจากระบบ",
        cancelLabel: "อยู่ต่อ",
        tone: "danger",
      });
      if (!ok) return;
    }
    forgetUser();
    await signOut();
  }, [confirm, toast]);
}
