/** Why a message did not go out, in words for the owner. */
export function failureText(error: string | null): string {
  switch (error) {
    case "token": return "LINE ไม่รับ token ของร้าน ตรวจ Channel access token อีกครั้ง";
    case "quota": return "โควตาข้อความของ LINE OA เดือนนี้หมดแล้ว";
    case "unlinked": return "แชทนี้ยังไม่ได้เชื่อม หรือบอทออกจากกลุ่มแล้ว";
    case "too_late": return "ส่งไม่สำเร็จภายใน 12 ชั่วโมง";
    case "http_400": return "LINE ส่งถึงแชทนี้ไม่ได้ ลองเชื่อมใหม่";
    default: return "ติดต่อ LINE ไม่ได้ ระบบจะลองส่งใหม่";
  }
}
