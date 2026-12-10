import { supabaseAdmin } from '../lib/supabase';

/**
 * Records one row in audit_logs. Call this from every state-changing
 * action (create/update/approve/download/verify/etc). Never throws —
 * audit failures must not block the primary action, but we log to
 * console so failures are still visible.
 */
export async function logAudit(params: {
  actorId: string | null;
  action: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}) {
  const { error } = await supabaseAdmin.from('audit_logs').insert({
    actor_id: params.actorId,
    action: params.action,
    entity_type: params.entityType ?? null,
    entity_id: params.entityId ?? null,
    metadata: params.metadata ?? null,
  });

  if (error) {
    console.error('[audit] failed to record audit log:', error.message);
  }
}
