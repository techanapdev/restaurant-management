import Link from "next/link";
import { getAccess, getReachableTenants, getUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { countUnread } from "@/modules/notifications/server/notification-service";
import { getMyProfile } from "@/modules/profile/server/profile-service";
import { AccountMenu } from "./account-menu";
import { ContextSwitcher } from "./context-switcher";
import { SITE } from "@/lib/site";
import { SearchBox } from "@/modules/search/search-box";
import type { SearchEntry } from "@/modules/search/schema";
import { BrandMark, Icon } from "./ui";

export async function Header() {
  const [user, { platformRole, partners, isSetupTeam }, tenants] = await Promise.all([getUser(), getAccess(), getReachableTenants()]);
  const db = await createClient();
  const [profile, unread] = await Promise.all([getMyProfile(db, user), countUnread(db)]);
  // What the search finds outside a shop's own pages: the user's shops and branches, and their own pages.
  const everywhere: SearchEntry[] = [
    ...(tenants.length > 1 || tenants.some((t) => t.branches.length > 1)
      ? tenants.flatMap((t) => [
          ...(t.brandWide ? [{ id: `shop:${t.id}`, kind: "shop" as const, title: t.name, href: `/t/${t.id}`, context: "ภาพรวมร้าน" }] : []),
          ...t.branches.map((b) => ({ id: `branch:${b.id}`, kind: "shop" as const, title: b.name, href: `/t/${t.id}/b/${b.id}`, context: t.name, keywords: ["สาขา", "เปลี่ยนสาขา"] })),
        ])
      : []),
    { id: "me", kind: "page", title: "โปรไฟล์ของฉัน", href: "/me", keywords: ["ชื่อ", "รูป", "profile", "account"] },
    { id: "notifications", kind: "page", title: "การแจ้งเตือน", href: "/notifications", keywords: ["แจ้งเตือน", "notification"] },
    ...(platformRole === "admin"
      ? [{ id: "admin", kind: "page" as const, title: "แพลตฟอร์ม", href: "/admin" }, { id: "admin-finance", kind: "page" as const, title: "การเงินแพลตฟอร์ม", href: "/admin/finance" }]
      : []),
    ...(partners.length > 0 ? [{ id: "partner", kind: "page" as const, title: "ภาพรวมพาร์ตเนอร์", href: "/partner" }] : []),
    ...(platformRole === "admin" || partners.length > 0 ? [{ id: "requests", kind: "page" as const, title: "คำขอ", href: "/requests" }] : []),
    ...(isSetupTeam ? [{ id: "setup", kind: "page" as const, title: "ร้านที่เซตอัป", href: "/setup" }] : []),
  ];
  const navLink = "rounded-lg px-2.5 py-1.5 text-sm font-medium text-stone-600 hover:bg-stone-100 hover:text-stone-900";
  return (
    <header className="sticky top-0 z-40 border-b border-stone-200 bg-white">
      <div className="flex h-14 items-center gap-2 px-4 sm:px-6 pointer-coarse:h-16">
        <Link href="/home" className="mr-1 flex items-center gap-2 rounded-lg pr-1" aria-label="หน้าแรก">
          <BrandMark size={28} />
          <span className="hidden font-semibold text-stone-900 lg:inline">{SITE.shortName}</span>
        </Link>
        <span aria-hidden className="hidden h-5 w-px bg-stone-200 sm:block" />
        <ContextSwitcher tenants={tenants} />
        <nav className="hidden items-center gap-0.5 md:flex">
          {platformRole === "admin" && <Link href="/admin" className={navLink}>แพลตฟอร์ม</Link>}
          {platformRole === "admin" && <Link href="/admin/finance" className={navLink}>การเงิน</Link>}
          {partners.length > 0 && <Link href="/partner" className={navLink}>ภาพรวมพาร์ตเนอร์</Link>}
          {(platformRole === "admin" || partners.length > 0) && <Link href="/requests" className={navLink}>คำขอ</Link>}
          {isSetupTeam && <Link href="/setup" className={navLink}>ร้านที่เซตอัป</Link>}
        </nav>
        <div className="ml-auto flex items-center gap-1">
          <SearchBox everywhere={everywhere} homeTenantId={tenants.length === 1 ? tenants[0]!.id : null} />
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
