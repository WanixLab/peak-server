import type { audit_log_details, audit_logs } from '@prisma/client';
import {
  AUDIT_ACTION_TYPE,
  AUDIT_ACTOR_TYPE,
  AUDIT_RESULT,
} from '../../../../constants';
import {
  auditDisplayValue,
  auditEventPhrase,
  auditFieldLabel,
} from './audit-text.util';

/** แถวพิเศษใน audit_log_details: ชื่อของข้อมูลที่ถูกกระทำ ณ ตอนนั้น (ไม่ใช่ field ที่เปลี่ยน) */
export const ENTITY_LABEL_FIELD = '__entity_label';

const MAX_CHANGES = 2;
const MAX_VALUE_LENGTH = 40;

const short = (text: string, max = MAX_VALUE_LENGTH) =>
  text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;

const lines = (value: string | null) => value?.split('\n') ?? [];

function changeText(
  detail: Pick<audit_log_details, 'field_name' | 'old_value' | 'new_value'>,
): string {
  const { field_name: field, old_value: old, new_value: next } = detail;
  const label = short(auditFieldLabel(field));
  if (old?.includes('\n') || next?.includes('\n')) {
    const before = lines(old);
    const after = lines(next);
    const added = after.filter((item) => !before.includes(item)).length;
    const removed = before.filter((item) => !after.includes(item)).length;
    const parts = [
      added ? `เพิ่ม ${added}` : '',
      removed ? `ลบ ${removed}` : '',
    ].filter(Boolean);
    return `${label} ${parts.join(' ') || 'เปลี่ยนลำดับ'}${parts.length ? ' รายการ' : ''}`;
  }
  const show = (value: string | null) => {
    const text = auditDisplayValue(field, value);
    return text === null ? 'ค่าว่าง' : `"${short(text)}"`;
  };
  return old === null
    ? `${label}เป็น ${show(next)}`
    : `${label}จาก ${show(old)} เป็น ${show(next)}`;
}

/** log เก่าเก็บชื่อไว้ใน description แบบ key=value */
function legacyLabel(description: string | null): string | null {
  const match = description?.match(
    /(?:^|[\s,])(?:name|title|username|assignment|year)=(.+?)(?=,?\s+\w+=|\s+—\s+error:|$)/,
  );
  return match?.[1]?.trim() ?? null;
}

const legacyReason = (description: string | null) =>
  description?.replace(/^.*?error:\s*/s, '').trim() || null;

/**
 * ชื่อของข้อมูลที่ถูกกระทำ
 * ไม่มีแถวพิเศษ (log เก่า) → อ่านจากค่าที่บันทึกไว้
 */
export function auditEntityLabel(
  log: Pick<audit_logs, 'description'>,
  details: audit_log_details[],
): string | null {
  const stored = details.find((item) => item.field_name === ENTITY_LABEL_FIELD);
  if (stored) return stored.new_value;
  const named = details.find((item) =>
    ['name', 'title'].includes(item.field_name),
  );
  return (
    named?.old_value ?? named?.new_value ?? legacyLabel(log.description) ?? null
  );
}

/**
 * สรุปทั้งรายการเป็นประโยคเดียว เช่น
 * admin แก้ไขรายวิชา "CS101 Programming" โดยเปลี่ยนสถานะจาก "ร่าง" เป็น "เผยแพร่"
 */
export function auditSummary(
  log: audit_logs,
  details: audit_log_details[],
): string {
  const label = auditEntityLabel(log, details);
  const phrase = auditEventPhrase(
    log.event_code,
    log.action_type,
    log.entity_type,
  );
  const actor =
    log.actor_name ??
    (log.actor_type === AUDIT_ACTOR_TYPE.SYSTEM
      ? 'ระบบ'
      : 'ผู้ใช้ที่ไม่ได้เข้าสู่ระบบ');
  const isSession =
    log.action_type === AUDIT_ACTION_TYPE.LOGIN ||
    log.action_type === AUDIT_ACTION_TYPE.LOGOUT;
  const subject = label && !isSession ? ` "${short(label, 80)}"` : '';

  // ไม่รู้ชื่อข้อมูล → ตัด "ของ" ที่ค้างท้ายวลี
  const did = subject ? phrase : phrase.replace(/ของ$/, '');

  if (log.result !== AUDIT_RESULT.SUCCESS) {
    const reason = legacyReason(log.description);
    return (
      `${actor} ${did}${subject && `${subject} `}ไม่สำเร็จ` +
      (reason ? ` เพราะ ${short(reason, 140)}` : '')
    );
  }

  const base = `${actor} ${did}${subject}`;
  const changes = details.filter(
    (item) => item.field_name !== ENTITY_LABEL_FIELD,
  );
  if (!changes.length || isSession) return base;

  switch (log.action_type) {
    case AUDIT_ACTION_TYPE.DELETE:
      return base;
    case AUDIT_ACTION_TYPE.UPDATE:
    case AUDIT_ACTION_TYPE.RESTORE:
      break;
    default: {
      // สร้างใหม่: บอกข้อมูลที่กรอก ยกเว้นค่าที่ซ้ำกับชื่อ
      const filled = changes.filter(
        (item) =>
          item.new_value &&
          !['true', 'false'].includes(item.new_value) &&
          !label?.includes(item.new_value),
      );
      if (!filled.length) return base;
      const shown = filled.slice(0, MAX_CHANGES).map((item) => {
        const count = lines(item.new_value).length;
        const value =
          count > 1
            ? `${count} รายการ`
            : `"${short(auditDisplayValue(item.field_name, item.new_value) ?? '')}"`;
        return `${short(auditFieldLabel(item.field_name))} ${value}`;
      });
      const rest = filled.length - shown.length;
      return (
        `${base} โดยระบุ${shown.join(', ')}` +
        (rest ? ` และข้อมูลอื่นอีก ${rest} รายการ` : '')
      );
    }
  }

  const rest = changes.length - MAX_CHANGES;
  return (
    `${base} โดยเปลี่ยน${changes.slice(0, MAX_CHANGES).map(changeText).join(', ')}` +
    (rest > 0 ? ` และอีก ${rest} รายการ` : '')
  );
}
