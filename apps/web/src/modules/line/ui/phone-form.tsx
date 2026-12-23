"use client";
import { useState } from "react";
import { normalizeThaiPhone } from "@rm/restaurant";
import { Button, Field, Input } from "@/components/ui";

/** Staff find members by phone, so points and coupons need one. */
export function PhoneForm({ label, busy, onSave }: { label: string; busy: boolean; onSave: (phone: string) => void }) {
  const [phone, setPhone] = useState("");
  const [tried, setTried] = useState(false);
  const clean = normalizeThaiPhone(phone);
  return (
    <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setTried(true); if (clean) onSave(clean); }}>
      <Field label="เบอร์โทร" hint="แจ้งเบอร์นี้กับพนักงานเพื่อใช้คูปองและสะสมแต้ม" error={tried && !clean ? "เบอร์โทรไม่ถูกต้อง" : null}>
        <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="08x-xxx-xxxx" value={phone} onChange={(e) => setPhone(e.target.value)} />
      </Field>
      <Button type="submit" size="lg" variant="themed" className="w-full" loading={busy}>{label}</Button>
    </form>
  );
}
