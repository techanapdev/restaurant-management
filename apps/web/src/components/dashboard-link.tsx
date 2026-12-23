import Link from "next/link";
import { signOut } from "@/app/login/actions";
import { cn } from "@/lib/cn";
import { Button, Icon } from "./ui";

/** The way out of the full-screen pages (POS, floor, kitchen, checkout) to the branch's dashboard. */
export function DashboardLink({ tenantId, branchId, dark }: { tenantId: string; branchId: string; dark?: boolean }) {
  return (
    <Link href={`/t/${tenantId}/b/${branchId}`} aria-label="กลับหน้าสาขา" title="กลับหน้าสาขา"
      className={cn(
        "grid size-9 shrink-0 place-items-center rounded-lg border focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600 pointer-coarse:size-11",
        dark ? "border-stone-700 text-stone-200 hover:bg-stone-800" : "border-stone-300 bg-white text-stone-700 hover:border-stone-400 hover:bg-stone-50",
      )}>
      <Icon name="home" size={17} />
    </Link>
  );
}

/** Hand the device to the next person: signs out, back to the PIN screen on a registered device. */
export function SwitchUser({ dark }: { dark?: boolean }) {
  return (
    <form action={signOut}>
      <Button type="submit" size="sm" variant="ghost" className={dark ? "text-stone-200! hover:bg-stone-800!" : undefined}>
        <Icon name="users" size={16} />สลับผู้ใช้
      </Button>
    </form>
  );
}
