import type { Metadata } from "next";
import { EmailLinkPage } from "@/modules/email-news/link-page";

// Opened from an email, no sign-in. The token stays out of search engines and other sites' logs.
export const metadata: Metadata = { title: "ยืนยันอีเมล", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default function ConfirmEmailPage({ params }: PageProps<"/email/confirm/[token]">) {
  return <EmailLinkPage kind="confirm" params={params} />;
}
