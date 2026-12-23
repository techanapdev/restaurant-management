"use client";
import { Button, Field, Select } from "@/components/ui";
import type { GrantSupportBody, SupportOptions } from "../schema";
import { readSupportTerms, SupportTerms } from "./support-terms";

/** The owner picks a person, a role and how long. Resolves true when it went through. */
export function GrantSupportForm({ people, busy, onGrant }: {
  people: SupportOptions["people"];
  busy: boolean;
  onGrant: (body: GrantSupportBody) => Promise<boolean>;
}) {
  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const f = new FormData(form);
    if (await onGrant({ userId: String(f.get("userId")), ...readSupportTerms(f) })) form.reset();
  }
  return (
    <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
      <Field label="ให้ใคร" className="sm:col-span-2"><Select name="userId" options={people.map((p) => ({ value: p.userId, label: p.name }))} /></Field>
      <SupportTerms reasonHint="ถ้าคนนี้มีสิทธิ์อยู่แล้ว สิทธิ์ใหม่จะใช้แทนของเดิม" />
      <div className="sm:col-span-2"><Button type="submit" loading={busy}>ให้สิทธิ์เข้าร้าน</Button></div>
    </form>
  );
}
