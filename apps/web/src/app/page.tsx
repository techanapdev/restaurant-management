import { Suspense } from "react";
import { redirect } from "next/navigation";
import { homeFor } from "@rm/platform/rbac";
import { getAccess } from "@/lib/dal";

export default function Home() {
  return (
    <Suspense fallback={<p className="p-8 text-stone-500">กำลังโหลด…</p>}>
      <RouteToHome />
    </Suspense>
  );
}

async function RouteToHome() {
  const { scopes, platformRole, isSetupTeam } = await getAccess();
  const home = homeFor(scopes, { isPlatformAdmin: platformRole === "admin", isSetupTeam });
  switch (home.kind) {
    case "platform":
      redirect("/admin");
    case "setup":
      redirect("/setup");
    case "brand":
      redirect(`/t/${home.tenantId}`);
    case "branch":
      redirect(`/t/${home.tenantId}/b/${home.branchId}`);
    case "none":
      return (
        <main className="mx-auto max-w-md p-8">
          <h1 className="text-xl font-semibold">ยังไม่มีร้านที่คุณเข้าถึงได้</h1>
          <p className="mt-2 text-stone-600">ขอให้เจ้าของร้านส่งคำเชิญ แล้วเปิดลิงก์ในอีเมล</p>
        </main>
      );
  }
}
