import { resolveTheme, themeToCssVars } from "@rm/platform/tenancy";
import { ShopBanner } from "@/components/shop-banner";
import type { LiffShop } from "../schema";

/** The member page's frame: the shop's colours, logo and name, and its privacy notice. */
export function MemberShell({ shop, children }: { shop: LiffShop; children: React.ReactNode }) {
  return (
    <div style={themeToCssVars(resolveTheme(shop.theme)) as React.CSSProperties}
      className="min-h-dvh bg-[var(--brand-bg)] font-[family-name:var(--brand-font)] text-[var(--brand-fg)]">
      <div className="mx-auto max-w-md">
        <ShopBanner name={shop.name} logoUrl={shop.logoUrl} coverUrl={shop.coverUrl} />
      </div>
      <main className="mx-auto max-w-md space-y-4 px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-4">
        {children}
        <p className="text-center text-sm opacity-70">
          <a href={`/privacy/${shop.slug}`} target="_blank" rel="noopener" className="inline-block py-2 underline underline-offset-2">ประกาศความเป็นส่วนตัว</a>
        </p>
      </main>
    </div>
  );
}
