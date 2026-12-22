import Link from "next/link";
import { tenantsOf } from "@rm/platform/rbac";
import { getAccess, getUser } from "@/lib/dal";
import { signOut } from "@/app/login/actions";

export async function Header() {
  const [user, { scopes, platformRole }] = await Promise.all([getUser(), getAccess()]);
  const tenants = tenantsOf(scopes);
  return (
    <header className="border-b border-stone-200 bg-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-6 py-3 text-sm">
        <Link href="/" className="font-semibold">Restaurant Management</Link>
        <nav className="flex flex-wrap gap-3 text-stone-600">
          {platformRole === "admin" && <Link href="/admin" className="hover:text-stone-900">แพลตฟอร์ม</Link>}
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
          <span className="text-stone-500">{user.email}</span>
          <button className="rounded-md border border-stone-300 px-2 py-1 hover:bg-stone-100">ออกจากระบบ</button>
        </form>
      </div>
    </header>
  );
}
