import type { SupabaseClient, User } from '@supabase/supabase-js';

export type AdminTenant = { id: string; name: string; primary_color: string | null };

/** Buffet do usuário, se ele for o dono ou um membro admin ativo. Senão, null. */
export async function getAdminTenant(db: SupabaseClient, user: User): Promise<AdminTenant | null> {
  const [{ data: own }, { data: member }] = await Promise.all([
    db.from('tenants').select('id, name, primary_color').eq('owner_id', user.id).maybeSingle(),
    db.from('tenant_members').select('tenant_id, role, active').eq('user_id', user.id).maybeSingle(),
  ]);
  if (own) return own as AdminTenant;
  if (member?.active && member.role === 'admin') {
    const { data } = await db.from('tenants').select('id, name, primary_color').eq('id', member.tenant_id).maybeSingle();
    return (data as AdminTenant | null) ?? null;
  }
  return null;
}
