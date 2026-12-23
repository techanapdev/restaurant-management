"use client";
import { useState } from "react";
import { Button, Dialog } from "@/components/ui";
import { cn } from "@/lib/cn";
import { thb } from "@/lib/format";
import type { BuffetPackage, OpenSessionBody } from "../schema";
import { GuestFields, type GuestCounts } from "./guest-fields";

export interface SeatDialogProps {
  open: boolean;
  tableLabels: string[];
  packages: BuffetPackage[];
  busy: boolean;
  onClose: () => void;
  onSeat: (body: Omit<OpenSessionBody, "tableIds">) => void;
}

/** Seat a party: guest counts and (optionally) a buffet package. */
export function SeatDialog({ open, tableLabels, packages, busy, onClose, onSeat }: SeatDialogProps) {
  const [guests, setGuests] = useState<GuestCounts>({ guestsAdult: 2, guestsChild: 0 });
  const [packageId, setPackageId] = useState<string | null>(null);
  const valid = guests.guestsAdult + guests.guestsChild > 0;

  return (
    <Dialog open={open} title={`เปิดโต๊ะ ${tableLabels.join("+")}`} onClose={onClose}>
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSeat({ ...guests, buffetPackageId: packageId });
        }}
      >
        <GuestFields value={guests} onChange={setGuests} />

        {packages.length > 0 && (
          <fieldset>
            <legend className="mb-2 text-sm text-stone-600">รูปแบบ</legend>
            <div className="grid gap-2">
              {[{ id: null, name: "สั่งตามเมนู (À la carte)", detail: "" }, ...packages.map((p) => ({
                id: p.id,
                name: p.name,
                detail: `${p.weekend ? "ราคา ส-อา " : ""}${thb(p.priceAdult)}/ผู้ใหญ่${p.priceChild ? ` · ${thb(p.priceChild)}/เด็ก` : ""}${p.durationMinutes ? ` · ${p.durationMinutes} นาที` : ""}`,
              }))].map((o) => (
                <label
                  key={o.id ?? "alacarte"}
                  className={cn(
                    "flex cursor-pointer items-center justify-between gap-3 rounded-lg p-3 ring-1",
                    packageId === o.id ? "bg-brand-50 ring-brand-600" : "ring-stone-200",
                  )}
                >
                  <span className="flex items-center gap-2">
                    <input type="radio" name="package" checked={packageId === o.id} onChange={() => setPackageId(o.id)} />
                    {o.name}
                  </span>
                  <span className="text-sm text-stone-500">{o.detail}</span>
                </label>
              ))}
            </div>
          </fieldset>
        )}

        <Button type="submit" size="lg" className="w-full" disabled={!valid || busy}>
          {busy ? "กำลังเปิดโต๊ะ…" : "เปิดโต๊ะ"}
        </Button>
      </form>
    </Dialog>
  );
}
