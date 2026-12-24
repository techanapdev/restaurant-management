import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { BrandMark, Icon, LinkButton } from "@/components/ui";
import { TRIAL_DAYS } from "@/modules/signup/constants";
import { cn } from "@/lib/cn";
import { SITE } from "@/lib/site";
import checkoutShot from "../assets/checkout.png";
import floorShot from "../assets/floor.png";
import kitchenShot from "../assets/kitchen.png";
import ownerShot from "../assets/owner.png";
import posShot from "../assets/pos.png";
import qrShot from "../assets/qr.png";
import { FAQS, FEATURES, STEPS } from "../content";

const NAV = [
  { href: "#day", label: "หนึ่งโต๊ะในระบบ" },
  { href: "#features", label: "ฟีเจอร์" },
  { href: "#pricing", label: "ราคา" },
  { href: "#faq", label: "คำถาม" },
] as const;

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-stone-200 bg-white">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5" aria-label={`${SITE.name} หน้าแรก`}>
          <BrandMark size={30} />
          <span className="font-semibold text-stone-900">{SITE.shortName}</span>
        </Link>
        <nav aria-label="หัวข้อในหน้า" className="hidden flex-1 items-center md:flex">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className="px-3 py-2 text-sm text-stone-700 underline-offset-4 hover:underline">{n.label}</a>
          ))}
        </nav>
        <div className="ml-auto flex items-center gap-2">
          <LinkButton href="/login" variant="ghost" size="sm">เข้าสู่ระบบ</LinkButton>
          <LinkButton href="/signup" variant="primary" size="sm">ทดลองฟรี</LinkButton>
        </div>
      </div>
    </header>
  );
}

export function Hero() {
  return (
    <section className="bg-brand-800 text-white">
      <div className="mx-auto max-w-6xl px-4 pt-14 sm:px-6 md:pt-20">
        <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr] lg:items-end lg:gap-16">
          <h1 className="text-4xl font-semibold leading-[1.25] sm:text-5xl sm:leading-[1.2] lg:text-6xl lg:leading-[1.2]">
            ระบบร้านอาหาร<br />ตั้งแต่เปิดโต๊ะ<span className="whitespace-nowrap">จนปิดร้าน</span>
          </h1>
          <div>
            <p className="max-w-md text-lg leading-relaxed text-brand-100">
              POS จอครัว QR สั่งอาหาร และสมาชิกใน LINE ใช้บน iPad หรือคอมพิวเตอร์ที่ร้านมีอยู่แล้ว
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <LinkButton href="/signup" size="lg" className="border-white bg-white text-brand-800 hover:bg-brand-50">ทดลองใช้ฟรี {TRIAL_DAYS} วัน</LinkButton>
              <LinkButton href="#contact" variant="ghost" size="lg" className="border border-brand-200/50 text-white hover:bg-brand-700 active:bg-brand-900">ให้ทีมงานติดต่อกลับ</LinkButton>
            </div>
            <p className="mt-3 text-sm text-brand-100">ไม่ต้องใส่บัตร</p>
          </div>
        </div>
        <Shot shot={posShot} priority sizes="(min-width: 1152px) 1104px, 100vw" className="mt-12 rounded-b-none border-b-0 md:mt-16"
          alt="หน้าจอ POS บน iPad รายการเมนูและตะกร้าออร์เดอร์ (ข้อมูลตัวอย่าง)" />
      </div>
    </section>
  );
}

/** A real screen of the product, with demo data. */
function Shot({ shot, alt, priority, sizes = "(min-width: 1024px) 720px, 100vw", className }: {
  shot: StaticImageData; alt: string; priority?: boolean; sizes?: string; className?: string;
}) {
  return <Image src={shot} alt={alt} priority={priority} placeholder="blur" sizes={sizes} className={cn("h-auto w-full rounded-2xl border border-stone-300", className)} />;
}

/** One table's evening, in the order it happens. */
export function Showcase() {
  return (
    <section id="day" aria-labelledby="day-title" className="scroll-mt-16 py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading id="day-title" title="หนึ่งโต๊ะ ผ่านระบบอย่างไร">ภาพทุกภาพมาจากระบบจริง ใช้ข้อมูลตัวอย่าง</SectionHeading>
        <ol className="mt-10">
          <Moment title="เปิดโต๊ะจากผังร้าน" shot={floorShot} alt="ผังโต๊ะของสาขา สีบอกสถานะโต๊ะ (ข้อมูลตัวอย่าง)">
            ผังวาดตามขนาดจริงของร้าน มองครั้งเดียวรู้ว่าโต๊ะไหนว่าง มีลูกค้า หรือรอเช็กบิล ย้ายและรวมโต๊ะได้จากหน้านี้
          </Moment>
          <Moment title="พนักงานจด หรือลูกค้าสแกนสั่งเอง" shot={qrShot} phone alt="เมนูบนมือถือลูกค้าหลังสแกน QR ที่โต๊ะ (ข้อมูลตัวอย่าง)">
            QR ประจำโต๊ะเปิดเมนูในสีของร้าน ลูกค้าเลือกตัวเลือกเสริมแล้วส่งเข้าครัวได้เลย ไม่ต้องลงแอป
          </Moment>
          <Moment title="ครัวเห็นทันที" shot={kitchenShot} alt="จอครัว ออร์เดอร์แยกตามโต๊ะ เรียงตามเวลา (ข้อมูลตัวอย่าง)">
            ออร์เดอร์แยกตามสถานีและเรียงตามเวลา ใบที่รอนานเปลี่ยนสีเตือน กดเสร็จแล้วหน้าร้านรู้ว่าพร้อมเสิร์ฟ
          </Moment>
          <Moment title="เช็กบิลในหน้าเดียว" shot={checkoutShot} alt="หน้าเช็กบิล รายการอาหาร ส่วนลด และการรับเงิน (ข้อมูลตัวอย่าง)">
            แยกหรือรวมบิล สแกน QR สมาชิกเพื่อใช้คูปอง รับเงินสด บัตร หรือ PromptPay และออกใบกำกับภาษี
          </Moment>
          <Moment title="ปิดร้านแล้วดูยอด" shot={ownerShot} alt="ภาพรวมของเจ้าของร้าน ยอดขายเทียบสาขาและเมนูขายดี (ข้อมูลตัวอย่าง)">
            นับเงินในลิ้นชักเทียบกับยอดที่ควรมี เจ้าของดูยอดทุกสาขาได้จากที่บ้าน ส่วนผู้จัดการเห็นเฉพาะสาขาของตัวเอง
          </Moment>
        </ol>
      </div>
    </section>
  );
}

function Moment({ title, shot, alt, phone, children }: { title: string; shot: StaticImageData; alt: string; phone?: boolean; children: React.ReactNode }) {
  return (
    <li className="grid gap-6 border-t border-stone-300 py-8 md:py-12 lg:grid-cols-[1fr_2fr] lg:gap-12">
      <div>
        <h3 className="text-xl font-semibold text-stone-900">{title}</h3>
        <p className="mt-2 max-w-md leading-relaxed text-stone-700">{children}</p>
      </div>
      {phone
        ? <div className="flex justify-center rounded-2xl bg-stone-100 pt-8"><Shot shot={shot} alt={alt} sizes="280px" className="max-w-70 rounded-b-none border-b-0" /></div>
        : <Shot shot={shot} alt={alt} />}
    </li>
  );
}

export function Features() {
  return (
    <section id="features" aria-labelledby="features-title" className="scroll-mt-16 bg-stone-100 py-16 md:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading id="features-title" title="และงานอื่นของร้าน" />
        <dl className="mt-8 grid gap-x-12 md:grid-cols-2">
          {FEATURES.map((f) => (
            <div key={f.title} className="border-t border-stone-300 py-5">
              <dt className="font-semibold text-stone-900">{f.title}</dt>
              <dd className="mt-1 leading-relaxed text-stone-700">{f.body}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="scroll-mt-16 py-16 md:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading id="how-title" title="เริ่มใช้อย่างไร" />
        <ol className="mt-8 grid gap-8 md:grid-cols-3 md:gap-12">
          {STEPS.map((s, i) => (
            <li key={s.title}>
              <h3 className="font-semibold text-stone-900">{i + 1}. {s.title}</h3>
              <p className="mt-1 leading-relaxed text-stone-700">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="scroll-mt-16 border-t border-stone-200 py-16 md:py-20">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 sm:px-6 lg:grid-cols-[1fr_2fr] lg:gap-12">
        <SectionHeading id="faq-title" title="คำถามก่อนเริ่มใช้" />
        <div className="divide-y divide-stone-200 border-y border-stone-200">
          {FAQS.map((f) => (
            <details key={f.q} className="group [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium text-stone-900">
                {f.q}
                <Icon name="chevron-down" className="text-stone-500 transition-transform group-open:rotate-180" />
              </summary>
              <p className="max-w-2xl pb-5 leading-relaxed text-stone-700">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-stone-200">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-10 text-sm text-stone-600 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>{SITE.name}</p>
        <nav aria-label="ลิงก์ท้ายหน้า" className="flex flex-wrap gap-x-5 gap-y-2">
          <a href="#pricing" className="hover:text-stone-900">แพ็กเกจ</a>
          <a href="/signup" className="hover:text-stone-900">ทดลองฟรี</a>
          <a href="#contact" className="hover:text-stone-900">ขอติดต่อ</a>
          <Link href="/switch" className="hover:text-stone-900">ย้ายจาก POS เดิม</Link>
          <Link href="/refund-policy" className="hover:text-stone-900">นโยบายคืนเงิน</Link>
          <Link href="/status" className="hover:text-stone-900">สถานะระบบ</Link>
          <Link href="/login" className="hover:text-stone-900">เข้าสู่ระบบ</Link>
        </nav>
      </div>
    </footer>
  );
}

export function SectionHeading({ id, title, children }: { id?: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="max-w-2xl">
      <h2 id={id} className="text-3xl font-semibold text-stone-900">{title}</h2>
      {children && <p className="mt-2 leading-relaxed text-stone-700">{children}</p>}
    </div>
  );
}
