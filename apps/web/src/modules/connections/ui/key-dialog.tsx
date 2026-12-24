"use client";
import { useState } from "react";
import { Button, Dialog, ErrorNotice, Field, Input } from "@/components/ui";
import type { NewKeyBody } from "../schema";
import { BranchField } from "./branch-field";
import { useCreate } from "./use-create";

export function KeyDialog({ branches, onCreate, onClose }: { branches: Array<{ id: string; name: string }>; onCreate: (body: NewKeyBody) => Promise<void>; onClose: () => void }) {
  const [name, setName] = useState("");
  const [branchId, setBranchId] = useState<string | null>(null);
  const { busy, error, submit } = useCreate();
  return (
    <Dialog open title="สร้างคีย์ API" description="สร้างแยกหนึ่งคีย์ต่อหนึ่งระบบ จะได้เพิกถอนทีละรายได้" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(() => onCreate({ name, branchId })); }}>
        {error && <ErrorNotice message={error} />}
        <Field label="ใช้กับระบบไหน"><Input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="เช่น โปรแกรมบัญชี" /></Field>
        <BranchField branches={branches} value={branchId} onChange={setBranchId} />
        <Button type="submit" className="w-full" disabled={busy || !name.trim()}>{busy ? "กำลังสร้าง…" : "สร้างคีย์"}</Button>
      </form>
    </Dialog>
  );
}
