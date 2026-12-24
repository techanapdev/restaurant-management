import { DELIVERY_REF_MAX, deliveryAppName, type DeliveryApp } from "@rm/restaurant";
import { cn } from "@/lib/cn";

type Delivery = { app: DeliveryApp; ref: string };

/** Which app the order came through, and its number there. None: the shop delivers it itself. */
export function DeliveryAppPicker({ apps, value, onChange }: {
  apps: readonly DeliveryApp[];
  value: Delivery | null;
  onChange: (value: Delivery | null) => void;
}) {
  const option = (app: DeliveryApp | null, label: string) => {
    const on = (value?.app ?? null) === app;
    return (
      <button key={app ?? "own"} type="button" role="radio" aria-checked={on}
        onClick={() => onChange(app && { app, ref: value?.ref ?? "" })}
        className={cn("h-9 rounded-lg border px-3 text-sm font-medium pointer-coarse:h-11",
          on ? "border-brand-700 bg-brand-50 text-brand-800" : "border-stone-300 text-stone-700")}>
        {label}
      </button>
    );
  };
  return (
    <div className="space-y-2">
      <div role="radiogroup" aria-label="มาจากแอปไหน" className="flex flex-wrap gap-2">
        {option(null, "ร้านส่งเอง")}
        {apps.map((a) => option(a, deliveryAppName(a)))}
      </div>
      {value && (
        <input aria-label={`เลขออร์เดอร์ใน ${deliveryAppName(value.app)}`} placeholder="เลขออร์เดอร์ในแอป" autoComplete="off"
          maxLength={DELIVERY_REF_MAX} value={value.ref} onChange={(e) => onChange({ ...value, ref: e.target.value })}
          className="h-10 w-full rounded-lg border px-3 text-[0.95rem] pointer-coarse:h-11" />
      )}
    </div>
  );
}
