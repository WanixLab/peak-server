import { audit_log_details, audit_logs } from '@prisma/client';
import {
  AuditActorUserModel,
  AuditLogDetailModel,
  AuditLogModel,
} from '../entity/audit-log.model';
import {
  ENTITY_LABEL_FIELD,
  auditEntityLabel,
  auditSummary,
} from '../utils/audit-summary.util';
import { auditDisplayValue, auditFieldLabel } from '../utils/audit-text.util';

function toDetailModel(row: audit_log_details): AuditLogDetailModel {
  return {
    id: row.id.toString(), // BigInt → string (กัน JSON serialize พัง)
    field_name: row.field_name,
    field_label: auditFieldLabel(row.field_name),
    old_value: auditDisplayValue(row.field_name, row.old_value),
    new_value: auditDisplayValue(row.field_name, row.new_value),
  };
}

// รับ row จาก prisma → AuditLogModel (details ใช้สร้างสรุปเสมอ แต่ส่งกลับเฉพาะตอนดูรายละเอียด)
export function toAuditLogModel(
  row: audit_logs & { audit_log_details: audit_log_details[] },
  actorUser: AuditActorUserModel | null = null,
  withDetails = false,
): AuditLogModel {
  return {
    id: row.id.toString(), // BigInt → string
    event_code: row.event_code,
    event_name: row.event_name,
    module_code: row.module_code,
    module_name: row.module_name,
    entity_type: row.entity_type,
    entity_id: row.entity_id,
    action_type: row.action_type,
    description: row.description,
    summary: auditSummary(row, row.audit_log_details),
    entity_label: auditEntityLabel(row, row.audit_log_details),
    actor_type: row.actor_type,
    actor_id: row.actor_id,
    actor_name: row.actor_name,
    source_type: row.source_type,
    status: row.status,
    result: row.result,
    actor_user: actorUser,
    created_at: row.created_at,
    details: withDetails
      ? row.audit_log_details
          .filter((detail) => detail.field_name !== ENTITY_LABEL_FIELD)
          .map(toDetailModel)
      : undefined,
  };
}
