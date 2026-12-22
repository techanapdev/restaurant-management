import { cn } from "@/lib/cn";

export interface StationFilterProps {
  stations: Array<{ key: string; name: string }>;
  selected: string | undefined;
  onSelect: (key: string | undefined) => void;
}

export function StationFilter({ stations, selected, onSelect }: StationFilterProps) {
  const options = [{ key: undefined as string | undefined, name: "ทุกสถานี" }, ...stations];
  return (
    <div role="tablist" aria-label="สถานีครัว" className="flex gap-2">
      {options.map((s) => (
        <button key={s.key ?? "all"} type="button" role="tab" aria-selected={selected === s.key}
          onClick={() => onSelect(s.key)}
          className={cn("rounded-full px-4 py-1.5 text-sm font-medium",
            selected === s.key ? "bg-white text-stone-900" : "text-stone-300 ring-1 ring-stone-600 hover:bg-stone-800")}>
          {s.name}
        </button>
      ))}
    </div>
  );
}
