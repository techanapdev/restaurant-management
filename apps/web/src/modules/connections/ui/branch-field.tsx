import { Field, Select } from "@/components/ui";

/** Every branch, or one. */
export function BranchField({ branches, value, onChange }: { branches: Array<{ id: string; name: string }>; value: string | null; onChange: (id: string | null) => void }) {
  return (
    <Field label="ข้อมูลของ">
      <Select value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}
        options={[{ value: "", label: "ทุกสาขา รวมสาขาที่เปิดเพิ่มภายหลัง" }, ...branches.map((b) => ({ value: b.id, label: `เฉพาะ${b.name}` }))]} />
    </Field>
  );
}
