"use client";
import { useState } from "react";
import { Button, Dialog, Icon } from "@/components/ui";
import { SoldOutPanel } from "./sold-out-panel";

/** Opens the sold-out list over the POS or kitchen screen, so a cart in progress stays put. */
export function SoldOutButton({ branchId, dark, onChanged }: {
  branchId: string;
  /** On the kitchen's dark screen. */
  dark?: boolean;
  onChanged?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button size="sm" variant={dark ? "ghost" : "secondary"} onClick={() => setOpen(true)}
        className={dark ? "text-stone-200! hover:bg-stone-800!" : undefined}>
        <Icon name="utensils" size={16} />ของหมด
      </Button>
      {open && (
        <Dialog open size="lg" title="ของหมด" description="ใช้กับสาขานี้เท่านั้น เครื่องอื่นและเมนู QR จะอัปเดตตาม" onClose={() => setOpen(false)}>
          <SoldOutPanel branchId={branchId} onChanged={onChanged} />
        </Dialog>
      )}
    </>
  );
}
