import { Button, Panel } from "@/components/ui";
import type { ClockResult as Result } from "./schema";
import { ClockResult } from "./ui/clock-result";
import { ComingShifts } from "./ui/coming-shifts";

/** After clocking by PIN on the shop's device: what was written down, and the person's next shifts. */
export function ClockDone({ name, result, onDone }: { name: string; result: Result; onDone: () => void }) {
  return (
    <section className="mx-auto w-full max-w-md space-y-5">
      <ClockResult result={result} name={name} />
      <Panel title="กะถัดไป"><ComingShifts shifts={result.shifts} /></Panel>
      <Button size="lg" className="w-full" onClick={onDone}>เสร็จแล้ว</Button>
    </section>
  );
}
