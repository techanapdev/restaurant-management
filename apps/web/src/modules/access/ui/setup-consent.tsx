import type { InvitationPreview } from "../schema";

/** What the owner agrees to when letting the setup team in. Purely presentational. */
export function SetupConsent({ team, checked, onChange }: {
  team: NonNullable<InvitationPreview["setupTeam"]>;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <fieldset className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <legend className="px-1 text-sm font-medium text-amber-900">ให้ทีมเซตอัปช่วยตั้งค่าร้าน</legend>
      <p className="text-sm text-stone-700">
        <strong>{team.name}</strong> ({team.organisation}) จะเข้าไปตั้งค่าร้านให้ได้ <strong>{team.days} วัน</strong> ในฐานะ
        ผู้จัดการแบรนด์ เช่น เมนู ราคา โต๊ะ ผังร้าน และพนักงาน
      </p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-stone-600">
        <li>ทุกการแก้ไขถูกบันทึกว่าใครทำในนามสิทธิ์นี้</li>
        <li>ทีมเซตอัปเป็นเจ้าของร้านแทนคุณไม่ได้ และไม่เห็นร้านหลังสิทธิ์หมดอายุ</li>
        <li>คุณต่ออายุหรือยกเลิกได้ทุกเมื่อที่หน้า “สิทธิ์ทีมเซตอัป”</li>
      </ul>
      <label className="flex items-start gap-3 text-sm font-medium text-stone-900">
        <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-5 accent-brand-700" />
        ยินยอมให้ทีมเซตอัปตั้งค่าร้านแทนฉัน {team.days} วัน
      </label>
    </fieldset>
  );
}
