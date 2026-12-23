"use client";
import { useState } from "react";
import { Button, Panel } from "@/components/ui";
import { num } from "@/lib/format";
import type { ShopDraft } from "../schema";
import { ShopDraftForm, type ShopFormOptions } from "./shop-draft-form";

/** Shops waiting to be opened, prepared from accepted requests. */
export function ShopDraftList({ drafts, ...options }: ShopFormOptions & { drafts: ShopDraft[] }) {
  const [openId, setOpenId] = useState<string | null>(null);
  return (
    <Panel title={`ร่างร้านจากคำขอ (${num(drafts.length)})`} description="เติมจากข้อมูลที่ลูกค้ากรอกไว้แล้ว ลูกค้ายังไม่ได้รับอะไร จนกว่าคุณจะสร้างร้านและส่งลิงก์เชิญ">
      <ul className="divide-y divide-stone-100">
        {drafts.map((d) => {
          const open = d.requestId === openId;
          const missing = [!d.businessType && "ประเภทร้าน", !d.slug && "ชื่อในลิงก์", !d.ownerEmail && "อีเมลเจ้าของ"].filter(Boolean);
          return (
            <li key={d.requestId} className="py-3">
              <div className="flex flex-wrap items-center gap-3">
                <div className="min-w-56 flex-1">
                  <p className="break-words font-medium text-stone-900">{d.name}</p>
                  <p className="text-sm text-stone-600">
                    {[d.branchCount && `${num(d.branchCount)} สาขา`, d.assignee && `รับเรื่องโดย ${d.assignee}`, missing.length ? `ยังขาด ${missing.join(", ")}` : "ข้อมูลครบแล้ว"].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <Button variant="secondary" aria-expanded={open} onClick={() => setOpenId(open ? null : d.requestId)}>{open ? "ย่อ" : "ตรวจและสร้างร้าน"}</Button>
              </div>
              {open && <div className="mt-4"><ShopDraftForm draft={d} {...options} /></div>}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
