"use client";
import { useState } from "react";
import { Button, ErrorNotice, Icon } from "@/components/ui";
import * as emailApi from "./api-client";

const TEXT = {
  confirm: {
    title: (shop: string) => `รับข่าวจาก ${shop} ทางอีเมล`,
    body: "กดยืนยันแล้วร้านจะส่งข่าวสารและโปรโมชันมาที่อีเมลนี้ เลิกรับได้ทุกเมื่อจากลิงก์ในอีเมล",
    button: "ยืนยันอีเมล",
    done: "ยืนยันอีเมลแล้ว",
    doneBody: (shop: string) => `ข่าวจาก ${shop} จะส่งมาที่อีเมลนี้ ปิดหน้านี้ได้เลย`,
  },
  stop: {
    title: (shop: string) => `เลิกรับข่าวจาก ${shop} ทางอีเมล?`,
    body: "ร้านจะไม่ส่งข่าวสารและโปรโมชันมาที่อีเมลนี้อีก แต้มและคูปองของคุณยังอยู่ครบ",
    button: "เลิกรับข่าวทางอีเมล",
    done: "เลิกรับแล้ว",
    doneBody: (shop: string) => `จะไม่มีข่าวจาก ${shop} มาที่อีเมลนี้อีก ปิดหน้านี้ได้เลย`,
  },
} as const;

/** Behind a link in an email. Nothing happens until the button: mail scanners open links by themselves. */
export function EmailLinkScreen({ kind, token, shop }: { kind: keyof typeof TEXT; token: string; shop: string }) {
  const t = TEXT[kind];
  const [state, setState] = useState<"ask" | "busy" | "done">("ask");
  const [error, setError] = useState<string | null>(null);

  async function go() {
    setState("busy");
    setError(null);
    try {
      await (kind === "confirm" ? emailApi.confirm(token) : emailApi.unsubscribe(token));
      setState("done");
    } catch (err) {
      setError(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ ลองอีกครั้ง");
      setState("ask");
    }
  }

  return (
    <article className="space-y-4 rounded-xl border border-stone-200 bg-white p-6" aria-live="polite">
      {state === "done" ? (
        <>
          <h1 className="flex items-center gap-2 text-xl font-semibold text-stone-900"><Icon name="check" size={22} className="shrink-0 text-brand-700" />{t.done}</h1>
          <p className="text-stone-600">{t.doneBody(shop)}</p>
        </>
      ) : (
        <>
          <h1 className="text-xl font-semibold text-stone-900">{t.title(shop)}</h1>
          <p className="text-stone-600">{t.body}</p>
          {error && <ErrorNotice message={error} />}
          <Button size="lg" className="w-full" loading={state === "busy"} onClick={() => void go()}>{t.button}</Button>
        </>
      )}
    </article>
  );
}
