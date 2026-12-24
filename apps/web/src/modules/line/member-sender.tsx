"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { describeSegment, isEveryone, monthNow, segmentFromParams, type Segment } from "@rm/platform/segment";
import { Button, ErrorNotice, useConfirm, useToast } from "@/components/ui";
import { num } from "@/lib/format";
import type { SendStatus, SendRound } from "./schema";
import { SegmentPicker } from "./ui/segment-picker";

/** Where it is sent, and what to say about that. */
export interface SendChannel {
  name: string;
  notConnected: (what: string) => string;
  /** By `SendRound.stopped`. */
  stopped: Record<string, string>;
}
const LINE: SendChannel = {
  name: "LINE",
  notConnected: (what) => `ส่ง${what}ทาง LINE ได้เมื่อเจ้าของร้านเชื่อม Messaging API ที่หน้า “เชื่อม LINE”`,
  stopped: {
    token: "LINE ไม่รับ token ของร้าน ใส่ token ใหม่ที่หน้าเชื่อม LINE แล้วกดส่งต่อ",
    quota: "โควตาข้อความของ LINE OA เดือนนี้หมดแล้ว เพิ่มแพ็กเกจหรือรอเดือนใหม่ แล้วกดส่งต่อ",
  },
};
export const EMAIL: SendChannel = {
  name: "อีเมล",
  notConnected: (what) => `ยังส่ง${what}ทางอีเมลไม่ได้ ผู้ดูแลระบบต้องตั้งค่าการส่งอีเมลก่อน`,
  stopped: {
    setup: "ผู้ให้บริการอีเมลไม่รับการตั้งค่าของระบบ แจ้งผู้ดูแลระบบ แก้แล้วกดส่งต่อ",
    quota: "โควตาอีเมลของระบบหมดแล้ว รอวันหรือเดือนใหม่ หรือแจ้งผู้ดูแลระบบ แล้วกดส่งต่อ",
    busy: "ผู้ให้บริการอีเมลไม่ตอบ รอ 2 นาทีแล้วกดส่งต่อ คนที่ได้แล้วจะไม่ได้ซ้ำ",
  },
};

export interface MemberSenderProps {
  /** LINE unless said otherwise. */
  channel?: SendChannel;
  /** Reloads when it changes. */
  id: string;
  /** "คูปอง", "ประกาศ". */
  what: string;
  usable: boolean;
  /** The shop's levels, to choose a group by. */
  tiers: ReadonlyArray<{ id: string; name: string }>;
  /** Said before sending to `count` people. */
  confirmation: (count: number) => { title: string; description: string };
  /** Why nobody can be sent to right now. */
  noneLeft: string;
  fetchStatus: (id: string, segment: Segment, signal: AbortSignal) => Promise<SendStatus>;
  queue: (id: string, segment: Segment) => Promise<{ queued: number }>;
  sendRound: (id: string, retryFailed: boolean) => Promise<Omit<SendRound, "stopped"> & { stopped: string | null }>;
  /** At most this many are queued at once. */
  maxQueued?: number;
  onSent?: () => void;
}

/**
 * Send something to the members who agreed to news on this channel, or to a group of them, in rounds,
 * with progress. A link may name the group (from the member list).
 */
export function MemberSender({ channel = LINE, id, what, usable, tiers, confirmation, noneLeft, fetchStatus, queue, sendRound, maxQueued = Infinity, onSent }: MemberSenderProps) {
  const confirm = useConfirm();
  const toast = useToast();
  const params = useSearchParams();
  const [segment, setSegment] = useState(() => segmentFromParams(params));
  const [choosing, setChoosing] = useState(!isEveryone(segment));
  /** `of` is the group it counts: an older answer never stands for a new choice. */
  const [loaded, setLoaded] = useState<{ of: Segment; status: SendStatus } | null>(null);
  const status = loaded?.status ?? null;
  const counting = loaded !== null && loaded.of !== segment;
  const [attempt, setAttempt] = useState(0);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  /** Why sending stopped; stays while the counts reload after it. */
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetchStatus(id, segment, ctrl.signal).then((s) => { setLoaded({ of: segment, status: s }); setLoadError(null); })
      .catch((err: unknown) => { if (!ctrl.signal.aborted) setLoadError(err instanceof Error ? err.message : `โหลดสถานะการส่งทาง${channel.name}ไม่ได้`); });
    return () => ctrl.abort();
  }, [id, segment, fetchStatus, attempt, channel]);

  /** Send in rounds until none are left or the channel says stop. */
  async function send(total: number, retryFailed = false) {
    setError(null);
    setProgress({ done: 0, total });
    let sent = 0;
    let failed = 0;
    try {
      for (let first = true, more = true; more; first = false) {
        const r = await sendRound(id, first && retryFailed);
        sent += r.sent;
        failed += r.failed;
        more = r.more;
        setProgress({ done: sent + failed, total });
        if (r.stopped) setError(channel.stopped[r.stopped] ?? "ส่งต่อไม่ได้ชั่วคราว ลองใหม่ภายหลัง");
      }
      if (sent > 0) toast.success(`ส่ง${what}แล้ว ${num(sent)} คน`, failed > 0 ? `ส่งไม่สำเร็จ ${num(failed)} คน` : undefined);
      else if (failed > 0) toast.error(`ส่งไม่สำเร็จ ${num(failed)} คน`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ส่งไม่สำเร็จ กดส่งต่อได้");
    } finally {
      setProgress(null);
      setAttempt((n) => n + 1);
      onSent?.();
    }
  }

  async function start(count: number) {
    const batch = Math.min(count, maxQueued);
    const { title, description } = confirmation(batch);
    const ok = await confirm({
      title,
      description: isEveryone(segment) ? description : `กลุ่ม: ${describeSegment(segment, tiers)} · ${description}`,
      confirmLabel: `ส่ง${what}`,
    });
    if (!ok) return;
    try {
      setProgress({ done: 0, total: batch });
      await send((await queue(id, segment)).queued);
    } catch (err) {
      setProgress(null);
      setError(err instanceof Error ? err.message : "ส่งไม่สำเร็จ");
    }
  }

  if (!status) return loadError ? <ErrorNotice message={loadError} onRetry={() => { setLoadError(null); setAttempt((n) => n + 1); }} /> : <p className="text-sm text-stone-500" aria-busy="true">กำลังดูสถานะการส่ง…</p>;
  if (!status.connected && status.sent + status.failed + status.waiting === 0) {
    return <p className="text-sm text-stone-500">{channel.notConnected(what)}</p>;
  }
  const busy = progress !== null;
  const sep = channel === LINE ? " " : ""; // Thai sets Latin words apart
  return (
    <div className="space-y-2">
      <button type="button" aria-expanded={choosing} disabled={busy} onClick={() => setChoosing((v) => !v)}
        className="inline-flex min-h-11 items-center gap-1 text-left text-sm text-stone-600">
        ส่งถึง <span className="font-medium text-brand-700 underline underline-offset-2">{describeSegment(segment, tiers)}</span>
      </button>
      {choosing && <SegmentPicker value={segment} month={monthNow(new Date())} tiers={tiers} disabled={busy} onChange={setSegment} />}
      <div className="flex flex-wrap items-center gap-2 text-sm text-stone-600">
        <span className="min-w-48 flex-1">
          ส่งทาง{sep}{channel.name}{sep}ได้อีก <span className="font-semibold tabular-nums text-stone-900">{counting ? "…" : num(status.eligible)}</span> คน
          {status.sent > 0 && ` · ส่งแล้ว ${num(status.sent)}`}
          {status.failed > 0 && ` · ไม่สำเร็จ ${num(status.failed)}`}
          {!!status.bounced && ` · ส่งไม่ถึง ${num(status.bounced)}`}
          {status.waiting > 0 && ` · รอส่ง ${num(status.waiting)}`}
        </span>
        {status.waiting > 0 && <Button size="sm" variant="secondary" disabled={busy} onClick={() => void send(status.waiting)}>ส่งต่อ</Button>}
        {status.failed > 0 && <Button size="sm" variant="ghost" disabled={busy} onClick={() => void send(status.failed, true)}>ส่งที่ไม่สำเร็จอีกครั้ง</Button>}
        <Button size="sm" variant="secondary" loading={busy} disabled={busy || !usable || !status.connected || counting || status.eligible === 0}
          onClick={() => void start(status.eligible)}>ส่ง{what}ทาง{sep}{channel.name}</Button>
      </div>
      {progress && (
        <div className="space-y-1">
          <progress className="h-2 w-full accent-brand-700" value={progress.done} max={progress.total} aria-label="ความคืบหน้าการส่ง" />
          <p className="text-xs text-stone-500" role="status">ส่งแล้ว {num(progress.done)} จาก {num(progress.total)} อย่าเพิ่งปิดหน้านี้</p>
        </div>
      )}
      {status.eligible === 0 && status.waiting === 0 && !busy && !counting && (
        <p className="text-xs text-stone-500">{isEveryone(segment) ? noneLeft : `ไม่มีสมาชิกในกลุ่มนี้ที่ส่งได้ · ${noneLeft}`}</p>
      )}
      {(error ?? loadError) && <ErrorNotice message={(error ?? loadError)!} />}
    </div>
  );
}
