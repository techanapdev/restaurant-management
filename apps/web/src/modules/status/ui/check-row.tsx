import { Badge } from "@/components/ui";

/** One thing that is up or not: what it is, how it is, and what that means when it is not. */
export function CheckRow({ label, ok, good = "ปกติ", bad = "มีปัญหา", note }: {
  label: React.ReactNode;
  /** Null: not known yet. */
  ok: boolean | null;
  good?: string;
  bad?: string;
  note?: React.ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3 first:pt-0 last:pb-0">
      <span className="min-w-0 flex-1 basis-48">
        <span className="font-medium">{label}</span>
        {note && <span className="block text-sm text-stone-600">{note}</span>}
      </span>
      <Badge dot tone={ok === null ? "neutral" : ok ? "success" : "danger"}>{ok === null ? "กำลังตรวจ" : ok ? good : bad}</Badge>
    </li>
  );
}
