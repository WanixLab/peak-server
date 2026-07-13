import { AUDIT_ACTION_TYPE, AuditActionType } from './audit.constant';

/**
 * แคตตาล็อกของ audit event ทั้งระบบ — เก็บ code + ชื่อ (อังกฤษ อ่านเข้าใจง่าย)
 * ไว้ที่เดียว ใช้ร่วมกันทั้ง backend (ตอน record) และ frontend (ตอนแสดงผล/filter)
 *
 * เพิ่ม event ใหม่ = เพิ่ม key ใน AUDIT_EVENT (และ module ใน AUDIT_MODULE ถ้ายังไม่มี)
 */

/** รหัส module → ชื่อที่อ่านเข้าใจง่าย (auth events อยู่ที่ user_auth_logs แยกต่างหาก) */
export const AUDIT_MODULE = {
  USER: 'User Management',
  GROUP_PERMISSION: 'Group Permission',
} as const;
export type AuditModuleCode = keyof typeof AUDIT_MODULE;

/** โครงของ 1 event ในแคตตาล็อก */
export interface AuditEventDef {
  eventCode: string;
  eventName: string; // อังกฤษ อ่านเข้าใจง่าย
  moduleCode: AuditModuleCode;
  moduleName: string;
  actionType: AuditActionType;
  entityType: string;
}

export const AUDIT_EVENT = {
  USER_CREATED: {
    eventCode: 'USER_CREATED',
    eventName: 'Create user',
    moduleCode: 'USER',
    moduleName: AUDIT_MODULE.USER,
    actionType: AUDIT_ACTION_TYPE.CREATE,
    entityType: 'user',
  },
  USER_UPDATED: {
    eventCode: 'USER_UPDATED',
    eventName: 'Update user',
    moduleCode: 'USER',
    moduleName: AUDIT_MODULE.USER,
    actionType: AUDIT_ACTION_TYPE.UPDATE,
    entityType: 'user',
  },
  USER_DELETED: {
    eventCode: 'USER_DELETED',
    eventName: 'Delete user',
    moduleCode: 'USER',
    moduleName: AUDIT_MODULE.USER,
    actionType: AUDIT_ACTION_TYPE.DELETE,
    entityType: 'user',
  },
  GROUP_PERMISSION_CREATED: {
    eventCode: 'GROUP_PERMISSION_CREATED',
    eventName: 'Create group permission',
    moduleCode: 'GROUP_PERMISSION',
    moduleName: AUDIT_MODULE.GROUP_PERMISSION,
    actionType: AUDIT_ACTION_TYPE.CREATE,
    entityType: 'group_permission',
  },
  GROUP_PERMISSION_UPDATED: {
    eventCode: 'GROUP_PERMISSION_UPDATED',
    eventName: 'Update group permission',
    moduleCode: 'GROUP_PERMISSION',
    moduleName: AUDIT_MODULE.GROUP_PERMISSION,
    actionType: AUDIT_ACTION_TYPE.UPDATE,
    entityType: 'group_permission',
  },
  GROUP_PERMISSION_DELETED: {
    eventCode: 'GROUP_PERMISSION_DELETED',
    eventName: 'Delete group permission',
    moduleCode: 'GROUP_PERMISSION',
    moduleName: AUDIT_MODULE.GROUP_PERMISSION,
    actionType: AUDIT_ACTION_TYPE.DELETE,
    entityType: 'group_permission',
  },
  GROUP_PERMISSION_USERS_UPDATED: {
    eventCode: 'GROUP_PERMISSION_USERS_UPDATED',
    eventName: 'Update group permission members',
    moduleCode: 'GROUP_PERMISSION',
    moduleName: AUDIT_MODULE.GROUP_PERMISSION,
    actionType: AUDIT_ACTION_TYPE.UPDATE,
    entityType: 'group_permission',
  },
  GROUP_PERMISSION_MENUS_UPDATED: {
    eventCode: 'GROUP_PERMISSION_MENUS_UPDATED',
    eventName: 'Update group permission menus',
    moduleCode: 'GROUP_PERMISSION',
    moduleName: AUDIT_MODULE.GROUP_PERMISSION,
    actionType: AUDIT_ACTION_TYPE.UPDATE,
    entityType: 'group_permission',
  },
} as const satisfies Record<string, AuditEventDef>;

export type AuditEventKey = keyof typeof AUDIT_EVENT;
