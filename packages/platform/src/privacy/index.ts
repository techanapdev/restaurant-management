// Member privacy notice (PDPA). The cashier shows the short form before
// signing a customer up; the full form is the shop's public notice page.
// Shops will be able to write their own text later; until then every shop
// uses this default with its own name. Changing the wording means a new
// version: members record which version they agreed to.

/** Version members agree to; stored in customers.privacy_notice_version. */
export const PRIVACY_NOTICE_VERSION = '2026-12c';

export interface PrivacyShop {
  /** Shop (brand) name customers know. */
  name: string;
  /** Registered company name, when the shop has one. */
  legalName?: string | null;
}

export interface PrivacyNotice {
  version: string;
  title: string;
  /** A few lines the cashier reads or shows at the counter. */
  summary: string[];
  /** The full notice, for the public page. */
  sections: { heading: string; body: string[] }[];
}

/** Consent choices the cashier records at sign-up. */
export interface MemberConsent {
  /** Keep the member's data for points: required to become a member. */
  keepData: boolean;
  /** News and offers: optional, separate. */
  marketing: boolean;
}

/** Whether these choices allow signing up (only keeping data is required). */
export const canSignUp = (consent: MemberConsent): boolean => consent.keepData;

export function memberPrivacyNotice(shop: PrivacyShop): PrivacyNotice {
  const name = shop.name.trim() || 'ร้าน';
  const controller = shop.legalName?.trim() ? `${name} (${shop.legalName.trim()})` : name;
  return {
    version: PRIVACY_NOTICE_VERSION,
    title: `ประกาศความเป็นส่วนตัวสำหรับสมาชิก ${name}`,
    summary: [
      `${name} จะเก็บเบอร์โทร ชื่อ และประวัติการมาใช้บริการกับแต้มสะสมของคุณ`,
      'ใช้เพื่อสะสมและใช้แต้ม ไม่ขายหรือส่งต่อให้ผู้อื่น',
      'วันเกิด เพศ และอีเมล ใส่หรือไม่ใส่ก็ได้ ร้านใช้เลือกโปรโมชันที่เหมาะกับคุณเฉพาะเมื่อคุณเลือกรับข่าวสาร',
      'ขอดูข้อมูล ขอสำเนา หรือขอให้ลบได้ทุกเมื่อ โดยแจ้งพนักงานหรือเจ้าของร้าน',
      'การรับข่าวสารและโปรโมชันเป็นทางเลือก ไม่เลือกก็สมัครได้ ทาง LINE และทางอีเมลเลือกแยกกัน',
    ],
    sections: [
      { heading: 'ใครเก็บข้อมูล', body: [`${controller} เป็นผู้เก็บและดูแลข้อมูลสมาชิกของร้าน`] },
      {
        heading: 'ข้อมูลที่เก็บ',
        body: [
          'เบอร์โทรและชื่อที่คุณให้ไว้ หรือชื่อและรูปโปรไฟล์ LINE หากสมัครผ่าน LINE',
          'วันเกิด เพศ และอีเมล เฉพาะที่คุณเลือกใส่เอง แก้ไขหรือลบได้ในหน้าสมาชิก',
          'วันที่มาใช้บริการ ยอดบิล แต้มที่ได้รับและที่ใช้',
        ],
      },
      {
        heading: 'ใช้เพื่ออะไร',
        body: [
          'เพื่อสะสมแต้ม ใช้แต้มเป็นส่วนลด และดูยอดแต้มของคุณ ตามที่คุณยินยอมตอนสมัคร',
          'ส่งข่าวสารหรือโปรโมชัน เฉพาะเมื่อคุณเลือกรับเท่านั้น โดยอาจเลือกตามวันเกิด เพศ หรือการมาใช้บริการของคุณ',
          'ข่าวสารทางอีเมลแยกจากทาง LINE ปิดไว้จนกว่าคุณจะเปิดเองในหน้าสมาชิกและกดยืนยันในอีเมล เลิกรับได้จากลิงก์ในอีเมลทุกฉบับหรือในหน้าสมาชิก',
          'ดูภาพรวมของสมาชิก เช่น จำนวนคนที่เกิดเดือนนี้',
        ],
      },
      {
        heading: 'ส่งข้อมูลให้ใครบ้าง',
        body: [
          'ถ้าคุณเปิดรับข่าวสารทางอีเมล อีเมลของคุณและเนื้อหาข่าวจะส่งผ่าน Resend ผู้ให้บริการส่งอีเมลซึ่งอยู่ต่างประเทศ เพื่อส่งถึงคุณเท่านั้น',
        ],
      },
      {
        heading: 'เก็บนานแค่ไหน',
        body: [
          'เก็บไว้ตลอดที่คุณยังเป็นสมาชิก เมื่อขอให้ลบ ร้านจะลบชื่อ เบอร์โทร วันเกิด เพศ อีเมล และแต้มของคุณ',
          'ถ้าอีเมลส่งไม่ถึงหรือถูกแจ้งว่าเป็นสแปม ระบบเก็บรหัสที่แปลงจากอีเมลนั้น (ไม่ใช่ตัวอีเมล) ไว้เพื่อไม่ส่งไปอีก แม้ลบสมาชิกแล้ว',
          'ใบเสร็จและใบกำกับภาษีต้องเก็บตามกฎหมายภาษี แต่จะไม่เชื่อมกับตัวคุณอีก',
        ],
      },
      {
        heading: 'สิทธิ์ของคุณ',
        body: [
          'ขอดูหรือขอสำเนาข้อมูลของคุณ ขอแก้ไขให้ถูกต้อง ขอให้ลบ และถอนความยินยอมได้ทุกเมื่อ',
          'แจ้งพนักงานที่ร้านหรือเจ้าของร้าน ร้านจะดำเนินการให้โดยไม่ชักช้า',
          'หากเห็นว่าร้านไม่ปฏิบัติตามกฎหมาย ร้องเรียนได้ที่สำนักงานคณะกรรมการคุ้มครองข้อมูลส่วนบุคคล (สคส.)',
        ],
      },
    ],
  };
}
