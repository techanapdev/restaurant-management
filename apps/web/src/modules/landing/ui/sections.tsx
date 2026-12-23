import Image, { type StaticImageData } from "next/image";
import Link from "next/link";
import { Icon, LinkButton } from "@/components/ui";
import { TRIAL_DAYS } from "@/modules/signup/constants";
import { SITE } from "@/lib/site";
import floorShot from "../assets/floor.png";
import kitchenShot from "../assets/kitchen.png";
import ownerShot from "../assets/owner.png";
import posShot from "../assets/pos.png";
import qrShot from "../assets/qr.png";
import { FAQS, FEATURES, STEPS } from "../content";

const NAV = [
  { href: "#features", label: "ฟีเจอร์" },
  { href: "#how", label: "เริ่มใช้งาน" },
  { href: "#pricing", label: "แพ็กเกจ" },
  { href: "#faq", label: "คำถาม" },
] as const;

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-stone-200/80 bg-white/90 backdrop-blur supports-[backdrop-filter]:bg-white/75">
      <div className="mx-auto flex h-16 max-w-6xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 rounded-lg" aria-label={`${SITE.name} หน้าแรก`}>
          <span className="grid size-8 place-items-center rounded-lg bg-stone-900 text-white">
            <Icon name="utensils" size={16} />
          </span>
          <span className="text-[0.95rem] font-semibold tracking-tight text-stone-900">{SITE.shortName}</span>
        </Link>
        <nav aria-label="หัวข้อในหน้า" className="hidden flex-1 items-center gap-1 md:flex">
          {NAV.map((n) => (
            <a key={n.href} href={n.href} className="rounded-lg px-3 py-2 text-sm text-stone-600 hover:bg-stone-100 hover:text-stone-900">
              {n.label}
            </a>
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
    <section className="relative overflow-hidden border-b border-stone-200 bg-brand-50/50">
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 sm:px-6 md:py-20 lg:grid-cols-[1fr_1.15fr]">
        <div>
          <p className="text-sm font-medium text-brand-700">ระบบร้านอาหารบนคลาวด์ สำหรับร้านเดียวถึงหลายสาขา</p>
          <h1 className="mt-3 text-4xl font-semibold leading-tight tracking-tight text-stone-900 sm:text-5xl">
            หน้าร้าน ครัว และ<span className="whitespace-nowrap">หลังร้าน</span><br className="hidden sm:block" /> อยู่ในระบบเดียว
          </h1>
          <p className="mt-5 max-w-xl text-lg leading-relaxed text-stone-600">
            POS ผังโต๊ะ จอครัว ลูกค้าสแกน QR สั่งเอง บุฟเฟต์ และสมาชิกสะสมแต้มผ่าน LINE ใช้บน iPad หรือคอมพิวเตอร์ที่มีอยู่
            สมัครแล้วเปิดร้านได้เองในไม่กี่นาที หรือให้ทีมงานช่วยตั้งร้านก็ได้
          </p>
          <div className="mt-8 flex flex-col gap-3 sm:flex-row">
            <LinkButton href="/signup" variant="primary" size="lg">ทดลองใช้ฟรี {TRIAL_DAYS} วัน</LinkButton>
            <LinkButton href="#contact" variant="secondary" size="lg">ให้ทีมงานติดต่อกลับ</LinkButton>
          </div>
          <p className="mt-3 text-sm text-stone-500">ไม่ต้องใส่บัตร ใช้ได้ครบทุกฟีเจอร์ระหว่างทดลอง</p>
        </div>
        <Screen shot={posShot} alt="หน้าจอ POS บน iPad แนวนอน รายการเมนูและตะกร้าออร์เดอร์ (ข้อมูลตัวอย่าง)" priority />
      </div>
    </section>
  );
}

/** A real screenshot in a quiet device frame. Shots use demo data only. */
function Screen({ shot, alt, priority, className }: { shot: StaticImageData; alt: string; priority?: boolean; className?: string }) {
  return (
    <figure className={className}>
      <div className="overflow-hidden rounded-2xl border border-stone-300 bg-white p-1.5 shadow-[0_20px_50px_-20px_rgb(41_37_36/0.35)]">
        <Image
          src={shot}
          alt={alt}
          priority={priority}
          placeholder="blur"
          sizes="(min-width: 1024px) 600px, 100vw"
          className="h-auto w-full rounded-xl"
        />
      </div>
      <figcaption className="mt-2 text-center text-xs text-stone-400">ภาพจากระบบจริง ใช้ข้อมูลตัวอย่าง</figcaption>
    </figure>
  );
}

export function Features() {
  return (
    <section id="features" className="scroll-mt-20 py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading eyebrow="ฟีเจอร์" title="ครบตั้งแต่รับออร์เดอร์จนปิดรอบ">
          ทุกอย่างที่ร้านใช้ในแต่ละวัน ทำงานร่วมกันแบบสด ไม่ต้องต่อหลายระบบ
        </SectionHeading>
        <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <li key={f.title} className="rounded-xl border border-stone-200 bg-white p-5 shadow-card">
              <span className="grid size-10 place-items-center rounded-lg bg-brand-50 text-brand-700">
                <Icon name={f.icon} size={20} />
              </span>
              <h3 className="mt-4 font-semibold text-stone-900">{f.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-600">{f.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

export function Showcase() {
  return (
    <section aria-labelledby="showcase-title" className="border-y border-stone-200 bg-white py-16 md:py-24">
      <div className="mx-auto max-w-6xl space-y-20 px-4 sm:px-6">
        <h2 id="showcase-title" className="sr-only">ตัวอย่างหน้าจอ</h2>
        <Row
          shot={floorShot}
          alt="ผังโต๊ะของสาขา สีบอกสถานะโต๊ะ (ข้อมูลตัวอย่าง)"
          title="เห็นทั้งร้านในผังเดียว"
          body="ผังวาดตามขนาดจริง สีของโต๊ะบอกว่าว่าง มีลูกค้า หรือรอเช็กบิล กดที่โต๊ะเพื่อเปิด สั่ง ย้าย หรือรวมโต๊ะ ใช้ได้ทั้ง iPad แนวตั้งและแนวนอน"
        />
        <Row
          shot={kitchenShot}
          alt="จอครัว ออร์เดอร์แยกตามสถานี เรียงตามเวลา (ข้อมูลตัวอย่าง)"
          title="ครัวเห็นออร์เดอร์ทันที"
          body="ออร์เดอร์จาก POS และจาก QR ของลูกค้าเข้าจอครัวของแต่ละสถานีแบบสด เรียงตามเวลา หรือพิมพ์ออกเครื่องพิมพ์ในครัวก็ได้"
          flip
        />
        <Row
          shot={ownerShot}
          alt="Dashboard เจ้าของร้าน ยอดขายเทียบสาขาและเมนูขายดี (ข้อมูลตัวอย่าง)"
          title="เจ้าของดูทุกสาขาจากที่ไหนก็ได้"
          body="ยอดขายวันนี้และย้อนหลัง เทียบสาขา เมนูขายดี และสิ่งที่ต้องดูแล ผู้จัดการแต่ละสาขาเห็นเฉพาะสาขาของตัวเอง"
        />
        <div className="grid items-center gap-10 md:grid-cols-[1fr_auto]">
          <TextBlock
            title="ลูกค้าสั่งเองจากมือถือ"
            body="สแกน QR ที่โต๊ะ เห็นเมนูตามธีมร้านพร้อมรูป เลือกตัวเลือกเสริม แล้วส่งเข้าครัว สำหรับบุฟเฟต์ ระบบนับเวลาและจำกัดจานต่อรอบให้"
          />
          <Screen shot={qrShot} alt="เมนูบนมือถือลูกค้าหลังสแกน QR ที่โต๊ะ (ข้อมูลตัวอย่าง)" className="mx-auto w-64" />
        </div>
      </div>
    </section>
  );
}

function Row({ shot, alt, title, body, flip }: { shot: StaticImageData; alt: string; title: string; body: string; flip?: boolean }) {
  return (
    <div className="grid items-center gap-10 lg:grid-cols-2">
      <TextBlock title={title} body={body} className={flip ? "lg:order-2" : undefined} />
      <Screen shot={shot} alt={alt} />
    </div>
  );
}

function TextBlock({ title, body, className }: { title: string; body: string; className?: string }) {
  return (
    <div className={className}>
      <h3 className="text-2xl font-semibold tracking-tight text-stone-900">{title}</h3>
      <p className="mt-3 max-w-lg leading-relaxed text-stone-600">{body}</p>
    </div>
  );
}

export function HowItWorks() {
  return (
    <section id="how" className="scroll-mt-20 py-16 md:py-24">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <SectionHeading eyebrow="เริ่มใช้งาน" title="ไม่ต้องตั้งค่าเองทั้งหมด">
          ทีมงานเตรียมร้านให้พร้อมขาย เจ้าของร้านแค่ตรวจและกดเปิด
        </SectionHeading>
        <ol className="mt-12 grid gap-4 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="rounded-xl border border-stone-200 bg-white p-5 shadow-card">
              <span className="grid size-8 place-items-center rounded-full bg-stone-900 text-sm font-semibold text-white">{i + 1}</span>
              <h3 className="mt-4 font-semibold text-stone-900">{s.title}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-stone-600">{s.body}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

export function Faq() {
  return (
    <section id="faq" className="scroll-mt-20 border-t border-stone-200 bg-white py-16 md:py-24">
      <div className="mx-auto max-w-3xl px-4 sm:px-6">
        <SectionHeading eyebrow="คำถามที่พบบ่อย" title="ก่อนเริ่มใช้" />
        <div className="mt-10 divide-y divide-stone-200 rounded-xl border border-stone-200">
          {FAQS.map((f) => (
            <details key={f.q} className="group px-5 [&_summary::-webkit-details-marker]:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 py-4 font-medium text-stone-900">
                {f.q}
                <Icon name="chevron-down" className="text-stone-400 transition-transform group-open:rotate-180" />
              </summary>
              <p className="pb-5 leading-relaxed text-stone-600">{f.a}</p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="border-t border-stone-200 bg-stone-50">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 px-4 py-10 text-sm text-stone-500 sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>{SITE.name}</p>
        <nav aria-label="ลิงก์ท้ายหน้า" className="flex flex-wrap gap-x-5 gap-y-2">
          <a href="#pricing" className="hover:text-stone-900">แพ็กเกจ</a>
          <a href="/signup" className="hover:text-stone-900">ทดลองฟรี</a>
          <a href="#contact" className="hover:text-stone-900">ขอติดต่อ</a>
          <Link href="/refund-policy" className="hover:text-stone-900">นโยบายคืนเงิน</Link>
          <Link href="/login" className="hover:text-stone-900">เข้าสู่ระบบ</Link>
        </nav>
      </div>
    </footer>
  );
}

export function SectionHeading({ eyebrow, title, children }: { eyebrow: string; title: string; children?: React.ReactNode }) {
  return (
    <div className="max-w-2xl">
      <p className="text-sm font-medium text-brand-700">{eyebrow}</p>
      <h2 className="mt-2 text-3xl font-semibold tracking-tight text-stone-900">{title}</h2>
      {children && <p className="mt-3 text-lg leading-relaxed text-stone-600">{children}</p>}
    </div>
  );
}
