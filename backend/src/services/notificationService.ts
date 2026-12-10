import { supabaseAdmin } from '../lib/supabase';

export async function createNotification(params: {
  recipientId: string;
  title: string;
  message: string;
  type?: 'info' | 'warning' | 'alert';
  relatedEntityType?: string;
  relatedEntityId?: string;
}) {
  const { error } = await supabaseAdmin.from('notifications').insert({
    recipient_id: params.recipientId,
    title: params.title,
    message: params.message,
    type: params.type ?? 'info',
    related_entity_type: params.relatedEntityType ?? null,
    related_entity_id: params.relatedEntityId ?? null,
  });

  if (error) {
    console.error('[notifications] failed to create notification:', error.message);
  }
}
