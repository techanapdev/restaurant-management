"use client";
import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { PLAN_FEATURES } from "@rm/platform/billing";
import { Badge, Button, Card, Dialog, EmptyState, useToast } from "@/components/ui";
import { useActionRunner } from "@/hooks/use-action-runner";
import { num } from "@/lib/format";
import * as plansApi from "./api-client";
import { branchText, priceText } from "./format";
import type { AdminPlan, PlanBody } from "./schema";
import { PlanForm } from "./ui/plan-form";

const missing = (p: AdminPlan) => PLAN_FEATURES.filter((f) => !f.addon && !p.features[f.key]).map((f) => f.label).join(", ");
const addons = (p: AdminPlan) => PLAN_FEATURES.filter((f) => f.addon && p.features[f.key]).map((f) => f.label).join(", ");

/** Every plan, on sale or hidden; create and edit in a dialog. */
export function PlansScreen({ plans }: { plans: AdminPlan[] }) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState<AdminPlan | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refresh = useCallback(() => router.refresh(), [router]);
  const { busy, run } = useActionRunner(setError, refresh);
  const close = useCallback(() => { setEditing(null); setError(null); }, []);
  const plan = editing === "new" ? null : editing;

  async function save(body: PlanBody) {
    const saved = await run(() => (plan ? plansApi.updatePlan(plan.key, body) : plansApi.createPlan(body)));
    if (!saved) return;
    toast.success(plan ? "บันทึกแล้ว" : "สร้างแพ็กเกจแล้ว", saved.told > 0 ? `แจ้งเจ้าของร้านที่ได้รับผล ${num(saved.told)} ร้านแล้ว` : undefined);
    close();
  }

  const add = <Button onClick={() => setEditing("new")}>เพิ่มแพ็กเกจ</Button>;
  return (
    <div className="space-y-4">
      {plans.length === 0 ? <Card><EmptyState icon="receipt" title="ยังไม่มีแพ็กเกจ" action={add}>หน้าราคาจะชวนให้ติดต่อทีมงานแทน</EmptyState></Card> : (
        <>
          <div className="flex justify-end">{add}</div>
          <Card>
            <ul className="divide-y divide-stone-100">
              {plans.map((p) => (
                <li key={p.key} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-4">
                  <div className="min-w-0 flex-1 basis-64">
                    <p className="flex flex-wrap items-center gap-2 font-medium text-stone-900">
                      {p.name}<Badge tone={p.published ? "success" : "neutral"}>{p.published ? "แสดงในหน้าราคา" : "ซ่อนอยู่"}</Badge>
                    </p>
                    <p className="mt-0.5 text-sm text-stone-600">{branchText(p.branches)} · {missing(p) ? `ไม่มี ${missing(p)}` : "ครบทุกฟีเจอร์"}{` · ${addons(p) ? `รวมส่วนเสริม ${addons(p)}` : "ไม่รวมส่วนเสริม"}`}</p>
                  </div>
                  <p className="text-sm tabular-nums text-stone-900">{priceText(p)}</p>
                  <p className="w-20 text-right text-sm tabular-nums text-stone-600">{num(p.shops)} ร้าน</p>
                  <Button variant="secondary" aria-label={`แก้ไข ${p.name}`} onClick={() => setEditing(p)}>แก้ไข</Button>
                </li>
              ))}
            </ul>
          </Card>
        </>
      )}
      <Dialog open={editing !== null} title={plan ? `แก้ไข ${plan.name}` : "เพิ่มแพ็กเกจ"} onClose={close}>
        {editing && <PlanForm key={plan?.key ?? "new"} plan={plan} busy={busy} error={error} onSave={(b) => void save(b)} />}
      </Dialog>
    </div>
  );
}
