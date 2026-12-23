import { LinkButton } from "@/components/ui";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { homeFor } from "@rm/platform/rbac";
import { getAccess } from "@/lib/dal";

export default function SignedInHome() {
  return (
    <Suspense fallback={<p className="p-8 text-stone-500">กำลังโหลด…</p>}>
      <RouteToHome />
    </Suspense>
  );
}

async function RouteToHome() {
  const { scopes, platformRole, partners, isSetupTeam } = await getAccess();
  const home = homeFor(scopes, { isPlatformAdmin: platformRole === "admin", isSetupTeam });
  switch (home.kind) {
    case "platform":
      redirect("/admin");
    case "setup":
      redirect(!platformRole && partners.length > 0 ? "/partner" : "/setup");
    case "brand":
      redirect(`/t/${home.tenantId}`);
    case "branch":
      redirect(`/t/${home.tenantId}/b/${home.branchId}`);
    case "none":
      return (
        <main className="mx-auto max-w-md p-8">
          <h1 className="text-xl font-semibold">ยังไม่มีร้านที่คุณเข้าถึงได้</h1>
          <p className="mt-2 text-stone-600">ถ้าคุณเป็นพนักงาน ขอให้เจ้าของร้านส่งคำเชิญ แล้วเปิดลิงก์ในอีเมล</p>
          <p className="mt-4 text-stone-600">ถ้าคุณเป็นเจ้าของร้าน เปิดร้านทดลองของคุณเองได้เลย</p>
          <LinkButton href="/signup/shop" className="mt-3">เปิดร้านทดลอง</LinkButton>
        </main>
      );
  }
}
