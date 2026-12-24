import type { Metadata } from "next";
import Link from "next/link";
import { SITE } from "@/lib/site";
import { PublicStatusScreen } from "@/modules/status/public-status-screen";

export const metadata: Metadata = {
  title: `สถานะระบบ | ${SITE.name}`,
  description: "ระบบใช้งานได้ปกติไหม และประกาศปิดปรับปรุง",
  alternates: { canonical: `${SITE.url}/status` },
};

export default function StatusPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12 sm:py-16">
      <Link href="/" className="text-sm font-medium text-stone-600 underline underline-offset-2">{SITE.name}</Link>
      <h1 className="mb-8 mt-6 text-3xl font-semibold">สถานะระบบ</h1>
      <PublicStatusScreen />
    </main>
  );
}
