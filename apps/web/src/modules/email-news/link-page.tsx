import { Suspense } from "react";
import { connection } from "next/server";
import { EmptyState, Skeleton } from "@/components/ui";
import { EmailLinkScreen } from "./link-screen";
import { linkShop } from "./server/email-news-service";

type Props = { kind: "confirm" | "stop"; params: Promise<{ token: string }> };

/** The page behind a link in an email, for both kinds of link. No sign-in; opening it changes nothing. */
export function EmailLinkPage(props: Props) {
  return (
    <main className="mx-auto max-w-md px-4 py-12">
      <Suspense fallback={<Skeleton className="h-56" />}><Link {...props} /></Suspense>
    </main>
  );
}

async function Link({ kind, params }: Props) {
  await connection();
  const { token } = await params;
  const shop = await linkShop(token);
  if (shop) return <EmailLinkScreen kind={kind} token={token} shop={shop} />;
  return kind === "confirm"
    ? <EmptyState icon="bell" title="ลิงก์นี้ใช้ไม่ได้แล้ว">ลิงก์มีอายุ 24 ชั่วโมงและใช้ได้เฉพาะฉบับล่าสุด เปิดหน้าสมาชิกของร้านแล้วขอลิงก์อีกครั้ง</EmptyState>
    : <EmptyState icon="bell" title="ไม่พบลิงก์นี้">ลิงก์อาจไม่ครบ หรือร้านลบข้อมูลสมาชิกของคุณแล้วและจะไม่ส่งข่าวอีก ลองกดลิงก์จากอีเมลฉบับล่าสุดอีกครั้ง</EmptyState>;
}
