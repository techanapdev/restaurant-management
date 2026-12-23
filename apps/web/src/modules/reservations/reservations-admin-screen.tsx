"use client";
import { useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, ErrorNotice, Icon, Input, Panel, useConfirm, useToast } from "@/components/ui";
import { useNow } from "@/hooks/use-now";
import * as resApi from "./api-client";
import type { ReservationSettings } from "./constants";
import type { Reservation, ReservationsPage } from "./schema";
import { ReservationList } from "./ui/reservation-list";
import { SettingsForm } from "./ui/settings-form";

/** Branch settings page: booking rules, the link to share, and what's booked from now on. */
export function ReservationsAdminScreen({ branchId, data }: { branchId: string; data: ReservationsPage }) {
  const router = useRouter();
  const toast = useToast();
  const confirm = useConfirm();
  const now = new Date(useNow());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  // The origin is known only in the browser; the server renders the path alone.
  const origin = useSyncExternalStore(noop, () => window.location.origin, () => "");
  const link = `${origin}/book/${branchId}`;

  async function save(s: ReservationSettings) {
    setBusy(true);
    setError(null);
    try {
      await resApi.saveReservationSettings(branchId, s);
      toast.success(s.enabled ? "บันทึกแล้ว ลูกค้าจองผ่านลิงก์ได้" : "บันทึกแล้ว");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  async function act(change: () => Promise<unknown>, done: string) {
    setBusy(true);
    setListError(null);
    try {
      await change();
      toast.success(done);
      router.refresh();
    } catch (err) {
      setListError(err instanceof Error ? err.message : "ทำรายการไม่สำเร็จ");
    } finally {
      setBusy(false);
    }
  }

  const actions = {
    onSeat: (r: Reservation) => void act(() => resApi.seatReservation(r.id), "เปิดโต๊ะแล้ว"),
    onCancel: async (r: Reservation) => {
      if (await confirm({ title: `ยกเลิกการจองของ ${r.name ?? "ลูกค้า"}?`, confirmLabel: "ยกเลิกการจอง", tone: "danger" })) {
        void act(() => resApi.setReservationStatus(r.id, "cancelled"), "ยกเลิกการจองแล้ว");
      }
    },
    onNoShow: (r: Reservation) => void act(() => resApi.setReservationStatus(r.id, "no_show"), "บันทึกว่าไม่มาตามนัด"),
  };

  return (
    <div className="space-y-6">
      <Panel title="ลิงก์จองโต๊ะของสาขา" description="แชร์ในโซเชียล LINE OA หรือ Google Maps ลูกค้าเลือกวัน เวลา จำนวนคน และโซนเองได้"
        action={<Badge tone={data.settings.enabled ? "success" : "neutral"}>{data.settings.enabled ? "เปิดรับจอง" : "ปิดอยู่"}</Badge>}>
        <div className="flex flex-wrap gap-2 p-5">
          <div className="min-w-0 flex-1"><Input readOnly value={link} aria-label="ลิงก์จองโต๊ะ" onFocus={(e) => e.target.select()} /></div>
          <Button variant="secondary" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopied(true))}>
            <Icon name={copied ? "check" : "copy"} size={16} />{copied ? "คัดลอกแล้ว" : "คัดลอก"}
          </Button>
          <a href={`/book/${branchId}`} target="_blank" rel="noreferrer"
            className="inline-flex items-center gap-2 rounded-lg px-3 text-sm text-stone-700 ring-1 ring-stone-300 hover:bg-stone-100">
            <Icon name="external" size={16} />เปิดดู
          </a>
        </div>
        {!data.settings.enabled && <p className="px-5 pb-5 text-sm text-stone-500">เปิด “รับจองออนไลน์” ด้านล่างก่อน ลิงก์จึงจะรับจองได้</p>}
      </Panel>

      <Panel title="กติกาการจอง" description="ใช้กับการจองออนไลน์ พนักงานรับจองทางโทรศัพท์นอกเวลาเหล่านี้ได้ ทั้งสองแบบจองโต๊ะซ้อนเวลากันไม่ได้">
        <SettingsForm initial={data.settings} busy={busy} error={error} onSave={(s) => void save(s)} />
      </Panel>

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-stone-900">การจองที่จะถึง</h2>
        {listError && <ErrorNotice message={listError} />}
        <ReservationList reservations={data.upcoming} now={now} graceMinutes={data.settings.graceMinutes} busy={busy}
          actions={actions} showDate />
      </section>
    </div>
  );
}

const noop = () => () => {};
