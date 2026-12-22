import { cn } from "@/lib/cn";
import { Card } from "./card";

export function Stat({ label, value, hint, tone = "default" }: {
  label: string;
  value: React.ReactNode;
  hint?: string;
  tone?: "default" | "warn";
}) {
  return (
    <Card className="p-4">
      <p className="text-sm text-stone-500">{label}</p>
      <p className={cn("mt-1 text-2xl font-semibold tabular-nums", tone === "warn" && "text-amber-700")}>{value}</p>
      {hint && <p className="mt-1 text-xs text-stone-400">{hint}</p>}
    </Card>
  );
}
