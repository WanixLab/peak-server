/**
 * เวลาแบบ "local (ไทย)" สำหรับบันทึกลง DB คอลัมน์ `timestamp without time zone`
 *
 * ที่มา: Prisma เขียน Date ลง column เป็น UTC เสมอ → ค่าที่เก็บจะเป็น UTC (13:42)
 * ไม่ตรงกับเวลาไทย (20:42). ฟังก์ชันนี้ "เลื่อน" Date ไปข้างหน้าเท่ากับ offset
 * ของ timezone เครื่อง (เช่น +7 ชม.) เพื่อให้ค่าที่ Prisma เขียนเป็น UTC
 * ออกมาตรงกับเวลาไทย → เก็บใน DB เป็น 20:42 ตรง ๆ ดูง่ายใน pgAdmin
 *
 * ⚠️ สำคัญ: ค่าที่อ่านกลับจาก DB ก็ถูกเลื่อนตามไปด้วย ดังนั้นเวลา "เทียบเวลา"
 * ต้องใช้ nowLocal() เสมอ ห้ามปนกับ new Date() (ไม่งั้น logic เวลาจะเพี้ยน)
 *
 * หมายเหตุ: อาศัย TZ ของ process (ตั้ง TZ=Asia/Bangkok ไว้ใน .env)
 */
export function toLocalTime(date: Date = new Date()): Date {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000);
}

/** "ตอนนี้" แบบเวลาไทย — ใช้ทั้งตอนเขียน DB และตอนเทียบเวลา */
export function nowLocal(): Date {
  return toLocalTime(new Date());
}

/** now (local) + จำนวนวินาที — สำหรับคำนวณเวลาหมดอายุ */
export function localAfterSeconds(seconds: number): Date {
  return new Date(nowLocal().getTime() + seconds * 1000);
}
