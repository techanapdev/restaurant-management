import type { Metadata } from "next";
import { EmailLinkPage } from "@/modules/email-news/link-page";

// Opened from an email, no sign-in. The token stays out of search engines and other sites' logs.
export const metadata: Metadata = { title: "เลิกรับข่าวทางอีเมล", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function StopEmailPage({ params }: PageProps<"/email/stop/[token]">) {
  return <EmailLinkPage kind="stop" params={params} />;
}
