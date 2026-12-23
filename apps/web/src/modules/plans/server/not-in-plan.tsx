import { can } from "@rm/platform/rbac";
import { LinkButton } from "@/components/ui";
import { getAccess } from "@/lib/dal";

/** Above a feature the shop's plan leaves out: what still works, and the plan page for whoever may open it. */
export async function NotInPlan({ what, still, tenantId }: { what: string; still?: string; tenantId: string }) {
  const { scopes } = await getAccess();
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-5 py-4">
      <div>
        <p className="font-medium text-stone-900">แพ็กเกจของร้านไม่มี{what}</p>
        {still && <p className="mt-0.5 text-sm text-stone-700">{still}</p>}
      </div>
      {can(scopes, "tenant.update", { tenantId }) && <LinkButton href={`/t/${tenantId}/plan`}>ดูแพ็กเกจ</LinkButton>}
    </div>
  );
}
