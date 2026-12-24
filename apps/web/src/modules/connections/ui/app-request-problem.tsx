import { Card } from "@/components/ui";

/** The app's request can't be used; goes back to the app only when the person chooses to. */
export function AppRequestProblem({ back, busy = false }: { back?: { name: string; href: string }; busy?: boolean }) {
  return (
    <Card className="space-y-4 p-6">
      <h1 className="text-xl font-semibold">{busy ? "เปิดหน้านี้ถี่เกินไป" : "เชื่อมแอปนี้ไม่ได้"}</h1>
      <p className="text-stone-600">
        {busy ? "รอสักครู่ แล้วเริ่มเชื่อมจากในแอป AI อีกครั้ง" : "คำขอจากแอปไม่ครบ หรือเราตรวจไม่ได้ว่าแอปเป็นตัวจริง ยังไม่มีการให้สิทธิ์ใด ๆ ลองเริ่มเชื่อมจากในแอป AI อีกครั้ง"}
      </p>
      {back && <a href={back.href} className="inline-flex min-h-11 items-center font-medium text-brand-800 underline underline-offset-2">กลับไปที่ {back.name}</a>}
    </Card>
  );
}
