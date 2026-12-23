import { Field, Input, Select } from "@/components/ui";
import { GENDERS, GENDER_LABEL, MONTHS, type Gender } from "@/lib/members/profile";
import type { MemberSearch } from "../schema";

const ALL = { value: "", label: "ทั้งหมด" };

/** Search by name or phone; birthday month and gender only for those who may see them. */
export function MemberFilters({ query, onChange, withProfile }: { query: MemberSearch; onChange: (change: Partial<MemberSearch>) => void; withProfile: boolean }) {
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Field label="ค้นหา" className="col-span-2 lg:col-span-1"><Input type="search" placeholder="ชื่อหรือเบอร์โทร" maxLength={100} value={query.search} onChange={(e) => onChange({ search: e.target.value })} /></Field>
      {withProfile && (
        <>
          <Field label="เดือนเกิด">
            <Select value={query.birthMonth ?? ""} onChange={(e) => onChange({ birthMonth: Number(e.target.value) || null })}
              options={[ALL, ...MONTHS.map((label, i) => ({ value: String(i + 1), label }))]} />
          </Field>
          <Field label="เพศ">
            <Select value={query.gender ?? ""} onChange={(e) => onChange({ gender: (e.target.value || null) as Gender | null })}
              options={[ALL, ...GENDERS.map((g) => ({ value: g, label: GENDER_LABEL[g] }))]} />
          </Field>
        </>
      )}
      <Field label="ข่าวสาร">
        <Select value={query.marketing === null ? "" : String(query.marketing)} onChange={(e) => onChange({ marketing: e.target.value === "" ? null : e.target.value === "true" })}
          options={[ALL, { value: "true", label: "ยินยอมรับ" }, { value: "false", label: "ไม่รับ" }]} />
      </Field>
    </div>
  );
}
