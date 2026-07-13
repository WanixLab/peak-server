/**
 * Types ภายในโมดูล group-permission — ใช้ระหว่าง service ↔ mapper
 * (ไม่ได้ผูกกับ Swagger; ตัวที่ตอบออก API อยู่ที่ entity/*.model.ts)
 */

/** 1 คู่สิทธิ์ที่จะ grant ให้กลุ่ม = (menu, menu action) */
export interface MenuActionPair {
  menu_id: string;
  menu_action_id: string;
}

/** โครง node กลาง ๆ ก่อนประกอบเป็น tree (มี children ไว้ให้เติมทีหลัง) */
export interface TreeNode {
  id: string;
  parent_id: string | null;
  sort_order: number | null;
  children: TreeNode[];
}

/** ผลสรุปหลัง sync สมาชิก/เมนู — ไว้ประกอบ description ของ audit log */
export interface SyncResult {
  added: number;
  removed: number;
  kept: number;
}
