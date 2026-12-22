import Link from "next/link";
import { tenantsOf } from "@rm/platform/rbac";
import { getAccess, getUser } from "@/lib/dal";
import { createClient } from "@/lib/supabase/server";
import { countUnread } from "@/modules/notifications/server/notification-service";
import { getMyProfile } from "@/modules/profile/server/profile-service";
import { Avatar } from "./ui/avatar";
import { signOut } from "@/app/login/actions";

export async function Header() {
  const [user, { scopes, platformRole, isSetupTeam }] = await Promise.all([getUser(), getAccess()]);
  const db = await createClient();
  const [profile, unread] = await Promise.all([getMyProfile(db, user), countUnread(db)]);
  const tenants = tenantsOf(scopes);
  return (
    <header className="border-b border-stone-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-6 py-3 text-sm">
        <Link href="/" className="font-semibold">Restaurant Management</Link>
        <nav className="flex flex-wrap gap-3 text-stone-600">
          {platformRole === "admin" && <Link href="/admin" className="hover:text-stone-900">แพลตฟอร์ม</Link>}
          {isSetupTeam && <Link href="/setup" className="hover:text-stone-900">ร้านที่เซตอัป</Link>}
          {tenants.map((t) => (
            <span key={t.id} className="flex gap-2">
              {t.brandWide ? <Link href={`/t/${t.id}`} className="hover:text-stone-900">{t.name}</Link> : <span>{t.name}</span>}
              {t.branches.map((b) => (
                <Link key={b.id} href={`/t/${t.id}/b/${b.id}`} className="hover:text-stone-900">· {b.name}</Link>
              ))}
            </span>
          ))}
        </nav>
        <form action={signOut} className="ml-auto flex items-center gap-3">
          <Link href="/notifications" className="relative rounded-md px-2 py-1 text-stone-600 hover:bg-stone-100"
            aria-label={unread > 0 ? `การแจ้งเตือน ${unread} รายการใหม่` : "การแจ้งเตือน"}>
            <span aria-hidden>🔔</span>
            {unread > 0 && (
              <span aria-hidden className="absolute -right-1 -top-1 min-w-5 rounded-full bg-red-600 px-1 text-center text-xs font-medium text-white">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </Link>
          <Link href="/me" className="flex items-center gap-2 text-stone-600 hover:text-stone-900" title="โปรไฟล์ของฉัน">
            <Avatar src={profile.avatarUrl} name={profile.displayName ?? user.email} size="sm" decorative />
            <span>{profile.displayName ?? user.email}</span>
          </Link>
          <button className="rounded-md border border-stone-300 px-2 py-1 hover:bg-stone-100">ออกจากระบบ</button>
        </form>
      </div>
    </header>
  );
}
