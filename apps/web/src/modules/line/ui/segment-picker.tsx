import { GENDERS, GENDER_LABEL, MONTHS, type Gender, type Segment } from "@rm/platform/segment";
import { Field, Select } from "@/components/ui";

const VISITS = [
  { value: "", label: "ทั้งหมด" },
  { value: "cameWithin:30", label: "มาใน 30 วันนี้" },
  { value: "awayFor:30", label: "ไม่ได้มา 30 วันขึ้นไป" },
  { value: "awayFor:60", label: "ไม่ได้มา 60 วันขึ้นไป" },
  { value: "awayFor:90", label: "ไม่ได้มา 90 วันขึ้นไป" },
];

/** Who to send to: every filter narrows the group. `month` is the current one, marked in the list. */
export function SegmentPicker({ value: s, month, tiers, disabled, onChange }: {
  value: Segment; month: number; tiers: ReadonlyArray<{ id: string; name: string }>; disabled: boolean; onChange: (s: Segment) => void;
}) {
  const visit = s.cameWithin ? `cameWithin:${s.cameWithin}` : s.awayFor ? `awayFor:${s.awayFor}` : "";
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Field label="เดือนเกิด">
        <Select disabled={disabled} value={s.birthMonth ?? ""} onChange={(e) => onChange({ ...s, birthMonth: Number(e.target.value) || undefined })}
          options={[{ value: "", label: "ทั้งหมด" }, ...MONTHS.map((m, i) => ({ value: String(i + 1), label: i + 1 === month ? `${m} (เดือนนี้)` : m }))]} />
      </Field>
      <Field label="เพศ">
        <Select disabled={disabled} value={s.gender ?? ""} onChange={(e) => onChange({ ...s, gender: (e.target.value || undefined) as Gender | undefined })}
          options={[{ value: "", label: "ทั้งหมด" }, ...GENDERS.map((g) => ({ value: g, label: GENDER_LABEL[g] }))]} />
      </Field>
      <Field label="การมาที่ร้าน">
        <Select disabled={disabled} value={visit} options={VISITS} onChange={(e) => {
          const [kind, days] = e.target.value.split(":");
          onChange({ ...s, cameWithin: undefined, awayFor: undefined, ...(kind ? { [kind]: Number(days) } : {}) });
        }} />
      </Field>
      {tiers.length > 0 && (
        <Field label="ระดับ">
          <Select disabled={disabled} value={s.tier ?? ""} onChange={(e) => onChange({ ...s, tier: e.target.value || undefined })}
            options={[{ value: "", label: "ทั้งหมด" }, ...tiers.map((t) => ({ value: t.id, label: t.name }))]} />
        </Field>
      )}
    </div>
  );
}
