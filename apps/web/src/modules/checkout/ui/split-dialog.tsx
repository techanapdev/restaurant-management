"use client";
import { useState } from "react";
import { baht, splitEvenly, toBaht } from "@rm/restaurant";
import { Button, Dialog, Stepper } from "@/components/ui";
import { thb } from "@/lib/format";

export interface SplitDialogProps {
  total: number;
  busy: boolean;
  onClose: () => void;
  onSplit: (parts: number) => void;
}

/** Split a bill evenly; previews each share (the server makes the exact split). */
export function SplitDialog({ total, busy, onClose, onSplit }: SplitDialogProps) {
  const [parts, setParts] = useState(2);
  const shares = splitEvenly(baht(total), parts);
  return (
    <Dialog open title="หารบิลเท่า ๆ กัน" onClose={onClose}>
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <span>จำนวนคน</span>
          <Stepper label="จำนวนคน" value={parts} min={2} max={20} onChange={setParts} />
        </div>
        <p className="text-stone-600">
          ประมาณคนละ <span className="font-semibold tabular-nums">{thb(toBaht(shares[shares.length - 1] ?? 0))}</span>
          {new Set(shares).size > 1 && " (บางบิลอาจต่างกัน 1 สตางค์)"}
        </p>
        <Button size="lg" className="w-full" disabled={busy} onClick={() => onSplit(parts)}>แบ่งเป็น {parts} บิล</Button>
      </div>
    </Dialog>
  );
}
