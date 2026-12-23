import { resolveTheme, themeToCssVars } from "@rm/platform/tenancy";
import type { LiffShop } from "../schema";

/** The member page's frame: the shop's colours, logo and name, and its privacy notice. */
export function MemberShell({ shop, children }: { shop: LiffShop; children: React.ReactNode }) {
  return (
    <div style={themeToCssVars(resolveTheme(shop.theme)) as React.CSSProperties}
      className="min-h-dvh bg-[var(--brand-bg)] font-[family-name:var(--brand-font)] text-[var(--brand-fg)]">
      <main className="mx-auto max-w-md space-y-4 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-6">
        <header className="flex items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- small public logo from Storage */}
          {shop.logoUrl && <img src={shop.logoUrl} alt="" width={48} height={48} className="size-12 rounded-[var(--brand-radius)] bg-white object-cover" />}
          <h1 className="text-xl font-semibold">{shop.name}</h1>
        </header>
        {children}
        <p className="text-center text-sm opacity-70">
          <a href={`/privacy/${shop.slug}`} target="_blank" rel="noopener" className="inline-block py-2 underline underline-offset-2">ประกาศความเป็นส่วนตัว</a>
        </p>
      </main>
    </div>
  );
}
