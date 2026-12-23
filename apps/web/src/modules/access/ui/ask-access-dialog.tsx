"use client";
import { useState } from "react";
import { Button, Dialog, ErrorNotice } from "@/components/ui";
import type { AskSupportBody, SetupShop } from "../schema";
import { readSupportTerms, SupportTerms } from "./support-terms";

/** Ask the owner to be let in; they see it in their notifications and decide. */
export function AskAccessDialog({ shop, onClose, onAsk }: {
  shop: SetupShop;
  onClose: () => void;
  onAsk: (body: AskSupportBody) => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = readSupportTerms(new FormData(e.currentTarget));
    setBusy(true);
    setError(null);
    try {
      await onAsk(body);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ส่งคำขอไม่สำเร็จ");
      setBusy(false);
    }
  }

  return (
    <Dialog open title={`ขอสิทธิ์เข้าร้าน ${shop.tenantName}`} description="เจ้าของร้านได้รับแจ้งและเป็นคนอนุญาต" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <SupportTerms reasonHint="เจ้าของร้านเห็นข้อความนี้" />
        {error && <div className="sm:col-span-2"><ErrorNotice message={error} /></div>}
        <Button type="submit" loading={busy} className="sm:col-span-2">ส่งคำขอ</Button>
      </form>
    </Dialog>
  );
}
