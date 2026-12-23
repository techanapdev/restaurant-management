"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useConfirm, useToast } from "@/components/ui";
import * as membersApi from "../api-client";

/** Save JSON as a file in the browser (the export is never stored on our side). */
function download(fileName: string, data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const message = (err: unknown, fallback: string) => (err instanceof Error && err.message ? err.message : fallback);

/** A member's data requests: download a copy, or erase them after a confirm. */
export function useMemberRequests(member: { id: string; name: string }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const [busy, setBusy] = useState<"export" | "erase" | null>(null);

  async function exportData() {
    setBusy("export");
    try {
      const data = await membersApi.exportMember(member.id);
      download(`member-${member.id.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.json`, data);
      toast.success("ดาวน์โหลดข้อมูลแล้ว", "ส่งไฟล์ให้ลูกค้าเจ้าของข้อมูลเท่านั้น");
    } catch (err) {
      toast.error("ดาวน์โหลดไม่สำเร็จ", message(err, "ลองใหม่อีกครั้ง"));
    } finally {
      setBusy(null);
    }
  }

  async function erase() {
    const ok = await confirm({
      tone: "danger",
      title: `ลบข้อมูลของ ${member.name}?`,
      description:
        "ลบชื่อ เบอร์โทร วันเกิด เพศ อีเมล แต้ม และประวัติแต้มของสมาชิกนี้ถาวร ใบเสร็จยังเก็บไว้ตามกฎหมายภาษีแต่จะไม่ผูกกับลูกค้าคนนี้อีก ย้อนกลับไม่ได้",
      confirmLabel: "ลบข้อมูลถาวร",
    });
    if (!ok) return;
    setBusy("erase");
    try {
      await membersApi.eraseMember(member.id);
      toast.success("ลบข้อมูลสมาชิกแล้ว");
      router.refresh();
    } catch (err) {
      toast.error("ลบไม่สำเร็จ", message(err, "ลองใหม่อีกครั้ง"));
    } finally {
      setBusy(null);
    }
  }

  return { busy, exportData, erase };
}
