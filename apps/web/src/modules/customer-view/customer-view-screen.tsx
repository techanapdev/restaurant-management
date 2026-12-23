"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { EmptyState, Field, LinkButton, PageHeader, Select, Tabs } from "@/components/ui";
import { BrandingPanel } from "@/modules/branding/branding-panel";
import type { Branding } from "@/modules/branding/schema";
import type { CustomerPage, PreviewTable } from "./schema";

const PAGES: Array<{ value: CustomerPage; label: string }> = [
  { value: "menu", label: "สั่งอาหารที่โต๊ะ" },
  { value: "member", label: "สมาชิกและโปรโมชัน" },
  { value: "booking", label: "จองโต๊ะ" },
];

/** The customer pages of a branch in a phone-sized window. The pages are the real ones, read only. */
export function CustomerViewScreen({ tenantId, branchId, tables, lineReady, samplePoints, branches, branding }: {
  tenantId: string;
  branchId: string;
  tables: PreviewTable[];
  /** The shop's LINE is connected, so the member page exists. */
  lineReady: boolean;
  samplePoints: number;
  /** From the shop's menu: the branches to choose from. */
  branches?: Array<{ id: string; name: string }>;
  branding?: Branding | null;
}) {
  const router = useRouter();
  const [page, setPage] = useState<CustomerPage>("menu");
  const [tableId, setTableId] = useState((tables.find((t) => t.seated) ?? tables[0])?.id ?? "");
  /** Counts picture changes, so the page in the frame loads again. */
  const [version, setVersion] = useState(0);
  const table = tables.find((t) => t.id === tableId);
  const base = `/t/${tenantId}/b/${branchId}`;
  const src = `${base}/customer-view/${page}${page === "menu" ? `?tableId=${tableId}` : ""}`;
  const missing = page === "menu" && !table
    ? <EmptyState icon="grid" title="สาขานี้ยังไม่มีโต๊ะ" action={<LinkButton href={`${base}/floor/layout`}>จัดผังร้าน</LinkButton>}>เพิ่มโต๊ะก่อน ลูกค้าจึงจะสแกน QR สั่งอาหารได้</EmptyState>
    : page === "member" && !lineReady
      ? <EmptyState icon="users" title="ร้านยังไม่ได้เชื่อม LINE">ลูกค้ายังเปิดหน้าสมาชิกไม่ได้ จนกว่าเจ้าของร้านจะเชื่อม LINE</EmptyState>
      : null;

  return (
    <div className="space-y-5">
      <PageHeader title="มุมมองลูกค้า" description="หน้าจริงที่ลูกค้าเห็น กดลองได้ทุกปุ่ม แต่ไม่มีอะไรถูกส่งหรือบันทึก" />
      {branding && <BrandingPanel tenantId={tenantId} branding={branding} onSaved={() => setVersion((v) => v + 1)} />}
      <Tabs label="หน้าของลูกค้า" options={PAGES} value={page} onChange={setPage} />
      <div className="grid gap-6 lg:grid-cols-[260px_minmax(0,1fr)]">
        <div className="space-y-4 text-sm text-stone-600">
          {branches && branches.length > 1 && (
            <Field label="สาขา" className="max-w-xs">
              <Select value={branchId} onChange={(e) => router.replace(`/t/${tenantId}/customer-view?branch=${e.target.value}`)}
                options={branches.map((b) => ({ value: b.id, label: b.name }))} />
            </Field>
          )}
          {page === "menu" && table && (
            <>
              <Field label="โต๊ะ" className="max-w-xs">
                <Select value={tableId} onChange={(e) => setTableId(e.target.value)}
                  options={tables.map((t) => ({ value: t.id, label: `${t.label}${t.seated ? " (มีลูกค้า)" : ""}` }))} />
              </Field>
              <p>{table.seated ? "โต๊ะนี้มีลูกค้านั่งอยู่ รายการที่สั่งและยอดเป็นของจริง" : "โต๊ะนี้ยังไม่เปิด ลูกค้าดูเมนูได้แต่ยังสั่งไม่ได้"}</p>
            </>
          )}
          {page === "member" && lineReady && <p>แสดงเป็นสมาชิกใหม่ตัวอย่างที่มี {samplePoints} แต้ม ของรางวัล โปรโมชัน และข่าวเป็นของร้านจริง</p>}
          {page === "booking" && <p>วันและเวลาว่างเป็นของจริง ณ ตอนนี้</p>}
        </div>
        {missing ?? (
          // Below sm the page is phone-sized already: use its full width.
          <iframe key={`${src}#${version}`} src={src} title={`หน้าลูกค้า: ${PAGES.find((p) => p.value === page)!.label}`}
            className="h-[min(780px,calc(100dvh-9rem))] w-full rounded-lg border border-stone-300 bg-white sm:w-[392px]" />
        )}
      </div>
    </div>
  );
}
