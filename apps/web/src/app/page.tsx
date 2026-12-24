import { Suspense } from "react";
import type { Metadata } from "next";
import { SITE } from "@/lib/site";
import { FAQS } from "@/modules/landing/content";
import { Pricing, PricingSkeleton } from "@/modules/landing/ui/pricing";
import { Faq, Features, Hero, HowItWorks, SectionHeading, Showcase, SiteFooter, SiteHeader } from "@/modules/landing/ui/sections";
import type { PublicPlan } from "@/modules/leads/schema";
import { publicPlans } from "@/modules/leads/server/leads-service";
import { LeadForm } from "@/modules/leads/ui/lead-form";
import { sizeText, offers } from "@/modules/plans/format";

const TITLE = `${SITE.name} | ระบบ POS และจัดการร้านอาหาร หลายสาขา`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { absolute: TITLE },
  description: SITE.description,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: SITE.locale,
    url: "/",
    siteName: SITE.name,
    title: TITLE,
    description: SITE.description,
  },
  twitter: { card: "summary_large_image", title: TITLE, description: SITE.description },
  robots: { index: true, follow: true },
};

/**
 * Public landing page: what the system does, plans and a contact form. Signed-in users
 * never see it (the proxy sends them to /home), so it stays static and cacheable.
 */
export default function LandingPage() {
  return (
    <>
      <SiteHeader />
      <main>
        <Hero />
        <Showcase />
        <Features />
        <HowItWorks />
        <Suspense fallback={<PricingSkeleton />}>
          <PlansAndContact />
        </Suspense>
        <Faq />
      </main>
      <SiteFooter />
      <StructuredData plans={null} />
    </>
  );
}

async function PlansAndContact() {
  const plans = await publicPlans();
  return (
    <>
      <Pricing plans={plans} />
      <Contact plans={plans ?? []} />
      <StructuredData plans={plans} offersOnly />
    </>
  );
}

function Contact({ plans }: { plans: readonly PublicPlan[] }) {
  return (
    <section id="contact" className="scroll-mt-16 bg-stone-100 py-16 md:py-20">
      <div className="mx-auto grid max-w-6xl gap-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.4fr]">
        <div>
          <SectionHeading title="ให้ทีมงานติดต่อกลับ">
            สำหรับร้านที่อยากให้ช่วยตั้งร้าน ย้ายข้อมูลจากระบบเดิม หรือขอดูการสาธิตก่อน
          </SectionHeading>
          <p className="mt-6 text-sm text-stone-600">
            อยากลองเองก่อน? <a href="/signup" className="font-medium text-brand-700 underline underline-offset-2">สมัครทดลองใช้ฟรี</a>
          </p>
          <p className="mt-2 text-sm text-stone-600">
            มีบัญชีอยู่แล้ว? <a href="/login" className="font-medium text-brand-700 underline underline-offset-2">เข้าสู่ระบบ</a>
          </p>
        </div>
        <LeadForm plans={plans} />
      </div>
    </section>
  );
}

/**
 * JSON-LD for search engines: the product, its plans as offers, and the FAQ. Rendered
 * twice on purpose: the static part with the page, the offers once plans are loaded.
 */
function StructuredData({ plans, offersOnly }: { plans: readonly PublicPlan[] | null; offersOnly?: boolean }) {
  const graph: object[] = [];
  if (!offersOnly) {
    graph.push({
      "@type": "FAQPage",
      mainEntity: FAQS.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
    });
  }
  if (offersOnly && plans?.length) {
    graph.push({
      "@type": "SoftwareApplication",
      name: SITE.name,
      description: SITE.description,
      url: SITE.url,
      applicationCategory: "BusinessApplication",
      operatingSystem: "Web, iPadOS, Android, Windows, macOS",
      inLanguage: "th",
      offers: plans.flatMap((p) => offers(p).slice(0, 1).map((o) => ({
        "@type": "Offer",
        name: p.name,
        price: o.amount.toFixed(2),
        priceCurrency: "THB",
        priceSpecification: { "@type": "PriceSpecification", price: o.amount.toFixed(2), priceCurrency: "THB", valueAddedTaxIncluded: true },
        description: `${sizeText(p)} ราคาต่อ${p.perBranch ? "สาขาต่อ" : ""}${o.per}`,
      }))),
    });
  }
  if (graph.length === 0) return null;
  const json = JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
