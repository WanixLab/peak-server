import { AUDIT_ACTION_TYPE, AuditActionType } from './audit.constant';

/**
 * แคตตาล็อกของ audit event ทั้งระบบ — เก็บ code + ชื่อ (อังกฤษ อ่านเข้าใจง่าย)
 * ไว้ที่เดียว ใช้ร่วมกันทั้ง backend (ตอน record) และ frontend (ตอนแสดงผล/filter)
 *
 * เพิ่ม event ใหม่ = เพิ่ม key ใน AUDIT_EVENT (และ module ใน AUDIT_MODULE ถ้ายังไม่มี)
 */

/** รหัส module → ชื่อที่อ่านเข้าใจง่าย */
export const AUDIT_MODULE = {
  AUTH: 'Authentication',
  USER: 'User Management',
  GROUP_PERMISSION: 'Group Permission',
  ACADEMIC_DATA: 'Academic Data',
  EVALUATION: 'Evaluation',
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
  LOGIN_SUCCESS: {
    eventCode: 'LOGIN_SUCCESS',
    eventName: 'Login',
    moduleCode: 'AUTH',
    moduleName: AUDIT_MODULE.AUTH,
    actionType: AUDIT_ACTION_TYPE.LOGIN,
    entityType: 'user',
  },
  LOGOUT: {
    eventCode: 'LOGOUT',
    eventName: 'Logout',
    moduleCode: 'AUTH',
    moduleName: AUDIT_MODULE.AUTH,
    actionType: AUDIT_ACTION_TYPE.LOGOUT,
    entityType: 'user',
  },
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
  GROUP_PERMISSION_SCOPES_UPDATED: {
    eventCode: 'GROUP_PERMISSION_SCOPES_UPDATED',
    eventName: 'Update group permission scopes',
    moduleCode: 'GROUP_PERMISSION',
    moduleName: AUDIT_MODULE.GROUP_PERMISSION,
    actionType: AUDIT_ACTION_TYPE.UPDATE,
    entityType: 'group_permission',
  },
  FACULTY_CREATED: {
    eventCode: 'FACULTY_CREATED',
    eventName: 'Create faculty',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.CREATE,
    entityType: 'faculty',
  },
  FACULTY_UPDATED: {
    eventCode: 'FACULTY_UPDATED',
    eventName: 'Update faculty',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.UPDATE,
    entityType: 'faculty',
  },
  FACULTY_DELETED: {
    eventCode: 'FACULTY_DELETED',
    eventName: 'Delete faculty',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.DELETE,
    entityType: 'faculty',
  },
  DEPARTMENT_CREATED: {
    eventCode: 'DEPARTMENT_CREATED',
    eventName: 'Create department',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.CREATE,
    entityType: 'department',
  },
  DEPARTMENT_UPDATED: {
    eventCode: 'DEPARTMENT_UPDATED',
    eventName: 'Update department',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.UPDATE,
    entityType: 'department',
  },
  DEPARTMENT_DELETED: {
    eventCode: 'DEPARTMENT_DELETED',
    eventName: 'Delete department',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.DELETE,
    entityType: 'department',
  },
  ACADEMIC_TERM_CREATED: {
    eventCode: 'ACADEMIC_TERM_CREATED',
    eventName: 'Create academic term',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.CREATE,
    entityType: 'academic_term',
  },
  ACADEMIC_TERM_UPDATED: {
    eventCode: 'ACADEMIC_TERM_UPDATED',
    eventName: 'Update academic term',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.UPDATE,
    entityType: 'academic_term',
  },
  ACADEMIC_TERM_DELETED: {
    eventCode: 'ACADEMIC_TERM_DELETED',
    eventName: 'Delete academic term',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.DELETE,
    entityType: 'academic_term',
  },
  COURSE_CREATED: {
    eventCode: 'COURSE_CREATED',
    eventName: 'Create course',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.CREATE,
    entityType: 'course',
  },
  COURSE_UPDATED: {
    eventCode: 'COURSE_UPDATED',
    eventName: 'Update course',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.UPDATE,
    entityType: 'course',
  },
  COURSE_DELETED: {
    eventCode: 'COURSE_DELETED',
    eventName: 'Delete course',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.DELETE,
    entityType: 'course',
  },
  STUDENT_CREATED: {
    eventCode: 'STUDENT_CREATED',
    eventName: 'Create student',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.CREATE,
    entityType: 'student',
  },
  STUDENT_UPDATED: {
    eventCode: 'STUDENT_UPDATED',
    eventName: 'Update student',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.UPDATE,
    entityType: 'student',
  },
  STUDENT_DELETED: {
    eventCode: 'STUDENT_DELETED',
    eventName: 'Delete student',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.DELETE,
    entityType: 'student',
  },
  STUDENT_IMPORTED: {
    eventCode: 'STUDENT_IMPORTED',
    eventName: 'Import students',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.CREATE,
    entityType: 'student',
  },
  GROUP_CREATED: {
    eventCode: 'GROUP_CREATED',
    eventName: 'Create group',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.CREATE,
    entityType: 'group',
  },
  GROUP_UPDATED: {
    eventCode: 'GROUP_UPDATED',
    eventName: 'Update group',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.UPDATE,
    entityType: 'group',
  },
  GROUP_DELETED: {
    eventCode: 'GROUP_DELETED',
    eventName: 'Delete group',
    moduleCode: 'ACADEMIC_DATA',
    moduleName: AUDIT_MODULE.ACADEMIC_DATA,
    actionType: AUDIT_ACTION_TYPE.DELETE,
    entityType: 'group',
  },
  EVALUATION_ASSIGNMENT_CREATED: {
    eventCode: 'EVALUATION_ASSIGNMENT_CREATED',
    eventName: 'Create evaluation assignment',
    moduleCode: 'EVALUATION',
    moduleName: AUDIT_MODULE.EVALUATION,
    actionType: AUDIT_ACTION_TYPE.CREATE,
    entityType: 'evaluation_assignment',
  },
  EVALUATION_ASSIGNMENT_UPDATED: {
    eventCode: 'EVALUATION_ASSIGNMENT_UPDATED',
    eventName: 'Update evaluation assignment',
    moduleCode: 'EVALUATION',
    moduleName: AUDIT_MODULE.EVALUATION,
    actionType: AUDIT_ACTION_TYPE.UPDATE,
    entityType: 'evaluation_assignment',
  },
  EVALUATION_ASSIGNMENT_DELETED: {
    eventCode: 'EVALUATION_ASSIGNMENT_DELETED',
    eventName: 'Delete evaluation assignment',
    moduleCode: 'EVALUATION',
    moduleName: AUDIT_MODULE.EVALUATION,
    actionType: AUDIT_ACTION_TYPE.DELETE,
    entityType: 'evaluation_assignment',
  },
  EVALUATION_SERIES_CREATED: {
    eventCode: 'EVALUATION_SERIES_CREATED',
    eventName: 'Create evaluation series',
    moduleCode: 'EVALUATION',
    moduleName: AUDIT_MODULE.EVALUATION,
    actionType: AUDIT_ACTION_TYPE.CREATE,
    entityType: 'evaluation_series',
  },
  EVALUATION_SERIES_UPDATED: {
    eventCode: 'EVALUATION_SERIES_UPDATED',
    eventName: 'Update evaluation series',
    moduleCode: 'EVALUATION',
    moduleName: AUDIT_MODULE.EVALUATION,
    actionType: AUDIT_ACTION_TYPE.UPDATE,
    entityType: 'evaluation_series',
  },
  EVALUATION_SERIES_DELETED: {
    eventCode: 'EVALUATION_SERIES_DELETED',
    eventName: 'Delete evaluation series',
    moduleCode: 'EVALUATION',
    moduleName: AUDIT_MODULE.EVALUATION,
    actionType: AUDIT_ACTION_TYPE.DELETE,
    entityType: 'evaluation_series',
  },
  EVALUATION_RESPONSE_SUBMITTED: {
    eventCode: 'EVALUATION_RESPONSE_SUBMITTED',
    eventName: 'Submit evaluation response',
    moduleCode: 'EVALUATION',
    moduleName: AUDIT_MODULE.EVALUATION,
    actionType: AUDIT_ACTION_TYPE.UPDATE,
    entityType: 'evaluation_task',
  },
} as const satisfies Record<string, AuditEventDef>;

export type AuditEventKey = keyof typeof AUDIT_EVENT;
