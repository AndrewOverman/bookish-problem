import { resetPlanCache } from './plus';
import { resetProfileCache } from './profile';
import { supabase } from './supabase';

/**
 * Deletes the signed-in account and everything on it (see delete_my_account in migration
 * 0012), then signs out. Profile pictures are files, not rows, so they go first.
 */
export async function deleteMyAccount(userId: string): Promise<void> {
  const storage = supabase.storage.from('avatars');
  const { data: files } = await storage.list(userId);
  if (files?.length) await storage.remove(files.map((f) => `${userId}/${f.name}`));

  const { error } = await supabase.rpc('delete_my_account');
  if (error) throw new Error(error.message);

  resetProfileCache();
  resetPlanCache();
  await supabase.auth.signOut();
}
