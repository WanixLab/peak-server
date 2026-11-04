import { audit_log_details, audit_logs } from '@prisma/client';
import {
  AuditActorUserModel,
  AuditLogDetailModel,
  AuditLogModel,
} from '../entity/audit-log.model';

function toDetailModel(row: audit_log_details): AuditLogDetailModel {
  return {
    id: row.id.toString(), // BigInt → string (กัน JSON serialize พัง)
    field_name: row.field_name,
    old_value: row.old_value,
    new_value: row.new_value,
  };
}

// รับ row จาก prisma (มีหรือไม่มี details ก็ได้) → แปลงเป็น AuditLogModel
export function toAuditLogModel(
  row: audit_logs & { audit_log_details?: audit_log_details[] },
  actorUser: AuditActorUserModel | null = null,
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
    actor_type: row.actor_type,
    actor_id: row.actor_id,
    actor_name: row.actor_name,
    source_type: row.source_type,
    status: row.status,
    result: row.result,
    actor_user: actorUser,
    created_at: row.created_at,
    details: row.audit_log_details?.map(toDetailModel),
  };
}
