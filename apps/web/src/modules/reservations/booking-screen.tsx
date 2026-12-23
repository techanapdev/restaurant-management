"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ShopBanner } from "@/components/shop-banner";
import { Button, EmptyState, ErrorNotice, Field, Icon, Input, Skeleton, Stepper, Textarea } from "@/components/ui";
import { ApiRequestError, NetworkError } from "@/lib/api/client";
import { cn } from "@/lib/cn";
import { returnToMember } from "@/lib/line/member-booking";
import { refuseInPreview } from "@/lib/preview";
import * as bookApi from "./api-client";
import { BOOKING_NOTICE, bkkDate, clock, longDate } from "./constants";
import type { Availability, BookingPlace } from "./schema";

type Load = { kind: "loading" } | { kind: "failed"; message: string } | { kind: "ready"; data: Availability };
type Phase = { kind: "editing" } | { kind: "sending" } | { kind: "done"; token: string | null; startsAt: string; party: number };
type Fields = "name" | "phone" | "note" | "consent" | "startsAt" | "party";

const day = (date: string) =>
  new Intl.DateTimeFormat("th-TH", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
const addDays = (date: string, n: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
const isoDow = (date: string) => ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

/** Public booking: day, party, zone and time, then name and phone with the privacy notice. */
export function BookingScreen({ branchId, place, memberOf, preview }: {
  branchId: string;
  place: BookingPlace;
  /** The shop whose member page they came from. */
  memberOf: string | null;
  /** Shown to staff as an example: everything works except booking. */
  preview?: boolean;
}) {
  const { branchName } = place;
  const [date, setDate] = useState(() => bkkDate(new Date()));
  const [party, setParty] = useState(2);
  const [areaId, setAreaId] = useState<string | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [load, setLoad] = useState<Load>({ kind: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [form, setForm] = useState({ name: "", phone: "", note: "", website: "" });
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Fields, string>>>({});
  const [phase, setPhase] = useState<Phase>({ kind: "editing" });
  const [failure, setFailure] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    bookApi.fetchAvailability(branchId, date, party, ctrl.signal)
      .then((data) => setLoad({ kind: "ready", data }))
      .catch((err: unknown) => {
        if (ctrl.signal.aborted) return;
        setLoad({ kind: "failed", message: err instanceof NetworkError ? "เชื่อมต่ออินเทอร์เน็ตไม่ได้" : err instanceof Error ? err.message : "โหลดเวลาว่างไม่สำเร็จ" });
      });
    return () => ctrl.abort();
  }, [branchId, date, party, attempt]);

  const reload = (change: () => void) => { change(); setSlot(null); setLoad({ kind: "loading" }); };

  async function submit() {
    if (phase.kind === "sending" || !slot) return;
    if (!consent) { setErrors({ consent: "ต้องยอมรับก่อนจอง" }); return; }
    setErrors({});
    setFailure(null);
    setPhase({ kind: "sending" });
    try {
      const done = await (preview ? refuseInPreview : bookApi.bookOnline)(branchId, {
        startsAt: slot, party, areaId, name: form.name, phone: form.phone, note: form.note || undefined,
        consent: true, website: form.website || undefined,
      });
      setPhase({ kind: "done", ...done });
      if (memberOf && done.token) returnToMember(memberOf, done.token);
    } catch (err) {
      setPhase({ kind: "editing" });
      if (err instanceof ApiRequestError && err.body.issues?.length) {
        const out: Partial<Record<Fields, string>> = {};
        for (const i of err.body.issues) out[i.path.replace(/^body\./, "").split(".")[0] as Fields] ??= i.message;
        setErrors(out);
      } else if (err instanceof ApiRequestError && err.status === 409) {
        setFailure(err.body.message);
        setAttempt((n) => n + 1); // the time may have just filled up: refresh the times
      } else {
        setFailure(err instanceof NetworkError ? "จองไม่สำเร็จ เพราะเชื่อมต่ออินเทอร์เน็ตไม่ได้ ข้อมูลที่กรอกยังอยู่ ลองอีกครั้ง"
          : err instanceof ApiRequestError ? err.body.message : "จองไม่สำเร็จ ลองอีกครั้ง");
      }
    }
  }

  if (phase.kind === "done") return <Booked branchName={branchName} {...phase} />;

  const data = load.kind === "ready" ? load.data : null;
  const today = data?.today ?? bkkDate(new Date());
  const days = data ? Array.from({ length: Math.min(14, data.settings.maxDaysAhead + 1) }, (_, i) => addDays(today, i)) : [];
  const slots = data?.slots.filter((s) => !areaId || s.areaIds.includes(areaId)) ?? [];
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setForm((f) => ({ ...f, [k]: e.target.value }));
    setErrors((x) => ({ ...x, [k]: undefined }));
  };

  return (
    <div className="mx-auto max-w-xl space-y-6 px-4 py-8">
      <header className="-mx-4 -mt-8">
        <ShopBanner name={place.shopName} note={`จองโต๊ะ · ${branchName}`} logoUrl={place.logoUrl} coverUrl={place.coverUrl} />
        {data?.settings.note && <p className="mt-3 px-4 text-sm text-stone-600">{data.settings.note}</p>}
      </header>

      {load.kind === "failed" && <ErrorNotice message={load.message} onRetry={() => reload(() => setAttempt((n) => n + 1))} />}
      {load.kind === "loading" && !data && (
        <div className="space-y-4" aria-busy="true"><Skeleton className="h-16" /><Skeleton className="h-40" /></div>
      )}
      {data && !data.enabled && (
        <EmptyState title="ร้านยังไม่เปิดรับจองออนไลน์" icon="clock">ติดต่อร้านโดยตรงเพื่อจองโต๊ะ</EmptyState>
      )}

      {data?.enabled && (
        <form className="space-y-6" noValidate onSubmit={(e) => { e.preventDefault(); void submit(); }} aria-busy={phase.kind === "sending"}>
          <section className="space-y-2 border-y border-stone-200 py-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="font-medium text-stone-900">จำนวนคน</h2>
              <Stepper label="จำนวนคน" value={party} min={1} max={data.settings.maxParty} onChange={(v) => reload(() => setParty(v))} />
            </div>
            <p className="text-xs text-stone-500">มากกว่า {data.settings.maxParty} คน กรุณาโทรจองกับร้าน</p>
          </section>

          <section className="space-y-3">
            <h2 className="font-medium text-stone-900">วันที่</h2>
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
              {days.map((d) => {
                const closed = !data.settings.days.includes(isoDow(d));
                return (
                  <button key={d} type="button" disabled={closed} aria-pressed={d === date}
                    onClick={() => reload(() => setDate(d))}
                    className={cn("shrink-0 rounded-xl px-3 py-2 text-sm ring-1 transition disabled:opacity-40",
                      d === date ? "bg-stone-900 text-white ring-stone-900" : "bg-white text-stone-700 ring-stone-200 hover:bg-stone-50")}>
                    {d === today ? "วันนี้" : day(d)}{closed && <span className="block text-xs">ปิดรับจอง</span>}
                  </button>
                );
              })}
            </div>
          </section>

          {data.areas.length > 1 && (
            <section className="space-y-3">
              <h2 className="font-medium text-stone-900">โซน</h2>
              <div className="flex flex-wrap gap-2">
                {[{ id: null, name: "ที่ไหนก็ได้" }, ...data.areas].map((a) => (
                  <button key={a.id ?? "any"} type="button" aria-pressed={areaId === a.id}
                    onClick={() => { setAreaId(a.id); setSlot(null); }}
                    className={cn("rounded-lg px-4 py-2.5 text-sm ring-1",
                      areaId === a.id ? "bg-stone-900 text-white ring-stone-900" : "bg-white text-stone-700 ring-stone-200 hover:bg-stone-50")}>
                    {a.name}
                  </button>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-3">
            <h2 className="font-medium text-stone-900">เวลา <span className="text-sm font-normal text-stone-500">· นั่งได้ประมาณ {data.settings.durationMinutes} นาที</span></h2>
            {load.kind === "loading" ? (
              <div className="grid grid-cols-4 gap-2" aria-busy="true">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-11" />)}</div>
            ) : slots.length === 0 ? (
              <p className="rounded-lg bg-stone-100 p-4 text-sm text-stone-600">
                ไม่มีเวลาว่างสำหรับ {party} คน{areaId ? "ในโซนนี้" : ""}ในวันนี้ ลองวัน{areaId ? " โซน" : ""} หรือจำนวนคนอื่น
              </p>
            ) : (
              <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                {slots.map((s) => (
                  <button key={s.startsAt} type="button" aria-pressed={slot === s.startsAt} onClick={() => setSlot(s.startsAt)}
                    className={cn("h-11 rounded-lg text-sm font-medium tabular-nums ring-1",
                      slot === s.startsAt ? "bg-brand-700 text-white ring-brand-700" : "bg-white text-stone-800 ring-stone-200 hover:bg-stone-50")}>
                    {s.time}
                  </button>
                ))}
              </div>
            )}
          </section>

          {slot && (
            <section className="space-y-4 border-t border-stone-200 pt-6">
              <p className="text-sm text-stone-700">
                <Icon name="clock" size={16} className="mr-1 inline" />
                {longDate(slot)} เวลา {clock(slot)} น. · {party} คน
              </p>
              <Field label="ชื่อผู้จอง" error={errors.name}>
                <Input autoComplete="name" value={form.name} onChange={set("name")} maxLength={100} required />
              </Field>
              <Field label="เบอร์โทร" hint="ร้านใช้ติดต่อเรื่องการจองนี้" error={errors.phone}>
                <Input type="tel" inputMode="tel" autoComplete="tel" value={form.phone} onChange={set("phone")} maxLength={15} required />
              </Field>
              <Field label="หมายเหตุ (ไม่บังคับ)" hint="เช่น มีเด็กเล็ก ขอเก้าอี้เด็ก" error={errors.note}>
                <Textarea rows={2} value={form.note} onChange={set("note")} maxLength={300} />
              </Field>
              <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <label>เว็บไซต์ <input tabIndex={-1} autoComplete="off" value={form.website} onChange={set("website")} /></label>
              </div>
              <div className="rounded-lg bg-stone-50 p-4 text-sm text-stone-600 ring-1 ring-stone-200">
                <ul className="list-disc space-y-1 pl-5">{BOOKING_NOTICE.map((l) => <li key={l}>{l}</li>)}</ul>
                <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-stone-800">
                  <input type="checkbox" checked={consent} className="mt-0.5 size-5 shrink-0 accent-brand-700"
                    aria-invalid={errors.consent ? true : undefined}
                    onChange={(e) => { setConsent(e.target.checked); setErrors((x) => ({ ...x, consent: undefined })); }} />
                  <span>ยอมรับให้ร้านเก็บชื่อและเบอร์โทรตามข้างต้น (<Link href="/privacy" target="_blank" className="underline">นโยบายความเป็นส่วนตัว</Link>)</span>
                </label>
                {errors.consent && <p className="mt-2 text-sm text-red-700" role="alert">{errors.consent}</p>}
              </div>
              {failure && <ErrorNotice message={failure} />}
              <Button type="submit" className="w-full" size="lg" loading={phase.kind === "sending"}>ยืนยันการจอง</Button>
            </section>
          )}
        </form>
      )}
    </div>
  );
}

function Booked({ branchName, token, startsAt, party }: { branchName: string; token: string | null; startsAt: string; party: number }) {
  const [copied, setCopied] = useState(false);
  const link = token ? `${window.location.origin}/book/r/${token}` : null;
  return (
    <div className="mx-auto max-w-xl px-4 py-12">
      <div role="status" className="flex flex-col items-start">
        <Icon name="check" size={28} className="mb-3 text-emerald-700" />
        <p className="text-lg font-semibold text-stone-900">จองโต๊ะแล้ว</p>
        <p className="mt-2 text-stone-700">{branchName}</p>
        <p className="text-stone-700">{longDate(startsAt)} เวลา {clock(startsAt)} น. · {party} คน</p>
        {link && (
          <>
            <p className="mt-6 text-sm text-stone-600">เก็บลิงก์นี้ไว้เพื่อดูหรือยกเลิกการจอง</p>
            <div className="mt-2 flex w-full gap-2">
              <Input readOnly value={link} aria-label="ลิงก์การจอง" onFocus={(e) => e.target.select()} />
              <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}>
                <Icon name={copied ? "check" : "copy"} size={16} />{copied ? "คัดลอกแล้ว" : "คัดลอก"}
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
