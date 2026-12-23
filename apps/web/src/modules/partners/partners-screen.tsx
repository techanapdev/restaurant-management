"use client";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Dialog, ErrorNotice, Field, Input } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import * as partnersApi from "./api-client";
import type { PartnerSummary } from "./schema";
import { PartnerList } from "./ui/partner-list";

const noop = () => undefined;

/** Every partner, and adding one; a new partner opens on its own page, where its team is set up. */
export function PartnersScreen({ partners }: { partners: PartnerSummary[] }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { busy, run } = useActionRunner(setError, noop);
  const close = useCallback(() => { setAdding(false); setError(null); }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const name = String(new FormData(e.currentTarget).get("name")).trim();
    const made = await run(() => partnersApi.createPartner({ name }));
    if (made) router.push(`/admin/partners/${made.id}`);
  }

  const add = <Button onClick={() => setAdding(true)}>เพิ่มพาร์ตเนอร์</Button>;
  return (
    <div className="space-y-4">
      {partners.length > 0 && <div className="flex justify-end">{add}</div>}
      <PartnerList partners={partners} action={add} />
      <Dialog open={adding} title="เพิ่มพาร์ตเนอร์" description="ทีมขายที่เปิดร้านและตั้งค่าให้ลูกค้า" size="sm" onClose={close}>
        <form onSubmit={submit} className="space-y-4">
          <Field label="ชื่อพาร์ตเนอร์" hint="ร้านที่พาร์ตเนอร์ดูแลเห็นชื่อนี้"><Input name="name" required maxLength={120} autoComplete="off" /></Field>
          {error && <ErrorNotice message={error} />}
          <Button type="submit" loading={busy} className="w-full">เพิ่มพาร์ตเนอร์</Button>
        </form>
      </Dialog>
    </div>
  );
}
