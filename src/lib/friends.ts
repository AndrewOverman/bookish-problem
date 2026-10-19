import { supabase } from './supabase';
import type { Profile } from './types';

export type FriendRow = {
  id: string;
  status: 'pending' | 'accepted';
  incoming: boolean; // true when the other person sent the request
  friend: Profile;
};

type Raw = {
  id: string;
  status: 'pending' | 'accepted';
  requester: Profile;
  addressee: Profile;
};

export async function listFriendships(userId: string): Promise<FriendRow[]> {
  const { data, error } = await supabase
    .from('friendships')
    .select(
      'id, status, requester:profiles!friendships_requester_id_fkey(*), addressee:profiles!friendships_addressee_id_fkey(*)',
    )
    .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`);
  if (error) throw error;
  return ((data ?? []) as unknown as Raw[]).map((f) => {
    const incoming = f.addressee.id === userId;
    return { id: f.id, status: f.status, incoming, friend: incoming ? f.requester : f.addressee };
  });
}

/** People whose username or display name contains what was typed, leaving the user out. */
export async function findProfiles(query: string, userId: string): Promise<Profile[]> {
  // Commas, brackets and wildcards would change the filter itself, so they're dropped.
  const q = query.trim().toLowerCase().replace(/[,()*%\\]/g, ' ').replace(/\s+/g, ' ').trim();
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .or(`username.ilike.%${q}%,display_name.ilike.%${q}%`)
    .neq('id', userId)
    .limit(20);
  if (error) throw error;
  return (data ?? []) as Profile[];
}

export async function sendFriendRequest(userId: string, friendId: string): Promise<void> {
  const { error } = await supabase.from('friendships').insert({ requester_id: userId, addressee_id: friendId });
  if (error) throw error;
}

export async function acceptFriendRequest(id: string): Promise<void> {
  const { error } = await supabase.from('friendships').update({ status: 'accepted' }).eq('id', id);
  if (error) throw error;
}

export async function removeFriendship(id: string): Promise<void> {
  const { error } = await supabase.from('friendships').delete().eq('id', id);
  if (error) throw error;
}

export async function getProfile(id: string): Promise<Profile | null> {
  const { data } = await supabase.from('profiles').select('*').eq('id', id).maybeSingle();
  return (data as Profile | null) ?? null;
}
