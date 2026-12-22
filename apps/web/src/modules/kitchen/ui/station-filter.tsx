import { PillTabs } from "@/components/ui";

export interface StationFilterProps {
  stations: Array<{ key: string; name: string }>;
  selected: string | undefined;
  onSelect: (key: string | undefined) => void;
}

export function StationFilter({ stations, selected, onSelect }: StationFilterProps) {
  return (
    <PillTabs<string | null>
      label="สถานีครัว"
      tone="dark"
      options={[{ value: null, label: "ทุกสถานี" }, ...stations.map((s) => ({ value: s.key, label: s.name }))]}
      value={selected ?? null}
      onChange={(v) => onSelect(v ?? undefined)}
    />
  );
}
