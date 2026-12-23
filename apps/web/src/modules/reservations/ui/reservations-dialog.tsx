"use client";
import { useState } from "react";
import { Button, Dialog, ErrorNotice, Input, LiveBadge, useConfirm, useToast } from "@/components/ui";
import * as resApi from "../api-client";
import { bkkDate } from "../constants";
import { useDayReservations } from "../hooks/use-day-reservations";
import type { Reservation, StaffBookingBody } from "../schema";
import { ReservationList } from "./reservation-list";
import { StaffBookingForm } from "./staff-booking-form";

const addDays = (date: string, n: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);

/** Floor screen: a day's bookings (live), take a phone booking, seat / cancel / no-show. */
export function ReservationsDialog({ branchId, now, onClose, onSeated }: {
  branchId: string;
  now: Date;
  onClose: () => void;
  /** The party is seated: the floor selects their new table session. */
  onSeated: (sessionId: string) => void;
}) {
  const today = bkkDate(now);
  const [date, setDate] = useState(today);
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { day, error, live, busy, run, reload, dismissError } = useDayReservations(branchId, date);
  const confirm = useConfirm();
  const toast = useToast();

  async function add(body: StaffBookingBody) {
    setSaving(true);
    setFormError(null);
    try {
      await resApi.createReservation(branchId, body);
      toast.success("บันทึกการจองแล้ว");
      setAdding(false);
      setDate(body.startsAt.slice(0, 10)); // Bangkok date of the booking
      reload();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "บันทึกไม่สำเร็จ");
    } finally {
      setSaving(false);
    }
  }

  const actions = {
    onSeat: (r: Reservation) => void run(() => resApi.seatReservation(r.id)).then((x) => {
      if (x) { toast.success(`เปิดโต๊ะให้ ${r.name ?? "ลูกค้า"} แล้ว`); onSeated(x.sessionId); }
    }),
    onCancel: async (r: Reservation) => {
      if (!(await confirm({ title: `ยกเลิกการจองของ ${r.name ?? "ลูกค้า"}?`, description: "โต๊ะจะว่างให้จองใหม่ได้", confirmLabel: "ยกเลิกการจอง", tone: "danger" }))) return;
      void run(() => resApi.setReservationStatus(r.id, "cancelled")).then((x) => x && toast.success("ยกเลิกการจองแล้ว"));
    },
    onNoShow: (r: Reservation) => void run(() => resApi.setReservationStatus(r.id, "no_show")).then((x) => x && toast.success("บันทึกว่าไม่มาตามนัด โต๊ะว่างแล้ว")),
  };

  const booked = day?.reservations.filter((r) => r.status === "booked") ?? [];
  const guests = booked.reduce((s, r) => s + r.party, 0);

  return (
    <Dialog open onClose={() => !busy && !saving && onClose()} size="lg" title={adding ? "รับจองโต๊ะ" : "การจองโต๊ะ"}
      description={adding ? "จองแทนลูกค้าที่โทรมา" : undefined}>
      {adding ? (
        <StaffBookingForm branchId={branchId} date={date < today ? today : date} defaultMinutes={day?.durationMinutes ?? 90}
          busy={saving} error={formError} onSubmit={(b) => void add(b)} onCancel={() => { setFormError(null); setAdding(false); }} />
      ) : (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant={date === today ? "primary" : "secondary"} onClick={() => setDate(today)}>วันนี้</Button>
            <Button size="sm" variant={date === addDays(today, 1) ? "primary" : "secondary"} onClick={() => setDate(addDays(today, 1))}>พรุ่งนี้</Button>
            <div className="w-40"><Input type="date" aria-label="วันที่" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} /></div>
            <LiveBadge state={live} />
            <Button size="sm" className="ml-auto" onClick={() => setAdding(true)}>+ รับจอง</Button>
          </div>
          {day && booked.length > 0 && (
            <p className="text-sm text-stone-600">รอลูกค้า {booked.length} รายการ · {guests} คน</p>
          )}
          {error && <ErrorNotice message={error} onRetry={dismissError} />}
          <ReservationList reservations={day?.reservations ?? null} now={now} graceMinutes={day?.graceMinutes ?? 15}
            busy={busy} actions={actions} />
        </div>
      )}
    </Dialog>
  );
}
