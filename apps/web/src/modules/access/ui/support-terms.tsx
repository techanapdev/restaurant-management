import { Field, Input, Select } from "@/components/ui";
import { SUPPORT_DAY_OPTIONS, SUPPORT_ROLE_OPTIONS, type SupportRole } from "../constants";

/** Role, days and reason: the same three questions whether the owner gives access or the team asks for it. */
export function SupportTerms({ reasonHint }: { reasonHint: string }) {
  return (
    <>
      <Field label="ทำงานในฐานะ"><Select name="roleKey" options={SUPPORT_ROLE_OPTIONS} /></Field>
      <Field label="นานเท่าไร"><Select name="days" defaultValue="7" options={SUPPORT_DAY_OPTIONS} /></Field>
      <Field label="เหตุผล" hint={reasonHint} className="sm:col-span-2"><Input name="reason" required maxLength={300} autoComplete="off" /></Field>
    </>
  );
}

export const readSupportTerms = (form: FormData) => ({
  roleKey: String(form.get("roleKey")) as SupportRole,
  days: Number(form.get("days")),
  reason: String(form.get("reason")).trim(),
});
