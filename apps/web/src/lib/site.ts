/**
 * The public site: name and address used by the landing page, metadata, sitemap and
 * structured data. Change the name here once the product name is decided.
 */
export const SITE = {
  name: "Restaurant Management",
  shortName: "Restaurant",
  description:
    "ระบบจัดการร้านอาหารบนคลาวด์ POS หน้าร้าน ผังโต๊ะ จอครัว ลูกค้าสแกน QR สั่งเอง บุฟเฟต์ สมาชิกสะสมแต้มผ่าน LINE และดูยอดทุกสาขาในที่เดียว ใช้ได้บน iPad และคอมพิวเตอร์",
  url: (process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000").replace(/\/+$/, ""),
  locale: "th_TH",
} as const;
