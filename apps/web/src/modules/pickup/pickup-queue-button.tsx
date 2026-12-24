"use client";
import { useState } from "react";
import { Button, Dialog, ErrorNotice, Icon, Skeleton } from "@/components/ui";
import { useNow } from "@/hooks/use-now";
import { usePickupQueue } from "./hooks/use-pickup-queue";
import { PickupList } from "./ui/pickup-list";

/** On the POS: how many numbers are open, and the list to call them from. */
export function PickupQueueButton({ branchId }: { branchId: string }) {
  const [open, setOpen] = useState(false);
  const { data, error, reload } = usePickupQueue(branchId);
  const now = useNow();
  const count = (data ?? []).filter((t) => t.state !== "collected").length;
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
        <Icon name="bell" size={16} />คิวรับอาหาร{count > 0 && <span className="tabular-nums">({count})</span>}
      </Button>
      {open && (
        <Dialog open title="คิวรับอาหาร" description="ครัวทำครบทุกจานในจอครัวแล้วระบบเรียกให้เอง ร้านที่ใช้ใบครัวให้กดเรียกที่นี่" onClose={() => setOpen(false)}>
          {error && <div className="mb-3"><ErrorNotice message={error} onRetry={reload} /></div>}
          {data ? <PickupList tickets={data} now={now} onDone={reload} /> : !error && <Skeleton className="h-40" />}
        </Dialog>
      )}
    </>
  );
}
