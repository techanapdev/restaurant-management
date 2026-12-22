import type { OrderChannel } from "@rm/restaurant";
import { cn } from "@/lib/cn";

const OPTIONS: Array<{ value: OrderChannel; label: string }> = [
  { value: "dine_in", label: "ทานที่ร้าน" },
  { value: "takeaway", label: "กลับบ้าน" },
  { value: "delivery", label: "เดลิเวอรี" },
];

export function ChannelSwitch({ value, onChange }: { value: OrderChannel; onChange: (c: OrderChannel) => void }) {
  return (
    <div role="radiogroup" aria-label="ประเภทออร์เดอร์" className="grid grid-cols-3 rounded-lg bg-stone-100 p-1 text-sm">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn("rounded-md py-1.5 font-medium pointer-coarse:py-2.5", value === o.value ? "bg-white shadow-sm" : "text-stone-600")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
