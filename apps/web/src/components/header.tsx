import Link from "next/link";
import { getAccess, getReachableTenants, getUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { countUnread } from "@/modules/notifications/server/notification-service";
import { getMyProfile } from "@/modules/profile/server/profile-service";
import { AccountMenu } from "./account-menu";
import { ContextSwitcher } from "./context-switcher";
import { Icon } from "./ui";

export async function Header() {
  const [user, { platformRole, isSetupTeam }, tenants] = await Promise.all([getUser(), getAccess(), getReachableTenants()]);
  const db = await createClient();
  const [profile, unread] = await Promise.all([getMyProfile(db, user), countUnread(db)]);
  const navLink = "rounded-lg px-2.5 py-1.5 text-sm font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900";
  return (
    <header className="sticky top-0 z-40 border-b border-stone-200 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4 sm:px-6 pointer-coarse:h-16">
        <Link href="/home" className="mr-1 flex items-center gap-2 rounded-lg pr-1" aria-label="หน้าแรก">
          <span className="grid size-8 place-items-center rounded-lg bg-stone-900 text-white">
            <Icon name="utensils" size={16} />
          </span>
          <span className="hidden text-[0.95rem] font-semibold tracking-tight text-stone-900 lg:inline">Restaurant</span>
        </Link>
        <span aria-hidden className="hidden h-5 w-px bg-stone-200 sm:block" />
        <ContextSwitcher tenants={tenants} />
        <nav className="hidden items-center gap-0.5 md:flex">
          {platformRole === "admin" && <Link href="/admin" className={navLink}>แพลตฟอร์ม</Link>}
          {isSetupTeam && <Link href="/setup" className={navLink}>ร้านที่เซตอัป</Link>}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <Link
            href="/notifications"
            className="relative grid size-9 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900 pointer-coarse:size-11"
            aria-label={unread > 0 ? `การแจ้งเตือน ${unread} รายการใหม่` : "การแจ้งเตือน"}
          >
            <Icon name="bell" size={19} />
            {unread > 0 && (
              <span aria-hidden className="absolute right-0.5 top-0.5 min-w-4 rounded-full bg-red-600 px-1 text-center text-[0.65rem] font-semibold leading-4 text-white ring-2 ring-white">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Link>
          <AccountMenu name={profile.displayName ?? user.email} email={user.email} avatarUrl={profile.avatarUrl} />
        </div>
      </div>
    </header>
  );
}
