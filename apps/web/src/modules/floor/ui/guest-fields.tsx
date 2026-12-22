import { Stepper } from "@/components/ui";

export interface GuestCounts {
  guestsAdult: number;
  guestsChild: number;
}

/** Adult / child steppers, shared by seating and editing a party. */
export function GuestFields({ value, onChange }: { value: GuestCounts; onChange: (v: GuestCounts) => void }) {
  return (
    <div className="grid grid-cols-2 gap-4">
      <div>
        <div className="mb-1 text-sm text-stone-600">ผู้ใหญ่</div>
        <Stepper label="ผู้ใหญ่" value={value.guestsAdult} max={100} onChange={(guestsAdult) => onChange({ ...value, guestsAdult })} />
      </div>
      <div>
        <div className="mb-1 text-sm text-stone-600">เด็ก</div>
        <Stepper label="เด็ก" value={value.guestsChild} max={100} onChange={(guestsChild) => onChange({ ...value, guestsChild })} />
      </div>
    </div>
  );
}
