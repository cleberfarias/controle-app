import { createClient, SupabaseClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.REACT_APP_SUPABASE_URL || '';
const supabaseKey = process.env.REACT_APP_SUPABASE_ANON_KEY || '';

let supabase: SupabaseClient | null = null;

if (supabaseUrl && supabaseKey) {
  supabase = createClient(supabaseUrl, supabaseKey);
}

export function getSupabaseClient(): SupabaseClient | null { return supabase; }

const ROW_ID = 'default';

export interface CloudRow {
  data: any;
  updatedAt: string | null;
}

export function isCloudConfigured(): boolean {
  return supabase !== null;
}

/**
 * Returns the stored row, or null when the row does not exist yet.
 * Throws on any real error (network, project paused, RLS, etc.).
 */
export async function loadFromCloud(): Promise<CloudRow | null> {
  if (!supabase) return null;

  const { data, error } = await supabase
    .from('finance_data')
    .select('data, updated_at')
    .eq('id', ROW_ID)
    .maybeSingle();

  if (error) throw new Error(error.message);
  if (!data) return null;
  return { data: data.data, updatedAt: data.updated_at ?? null };
}

/**
 * Saves the state and confirms the write actually happened.
 * Throws if Supabase returns an error or if the row was not written
 * (e.g. blocked silently by a Row Level Security policy).
 */
export async function saveToCloud(state: any, updatedAt: string): Promise<void> {
  if (!supabase) throw new Error('Supabase não configurado');

  const { data, error } = await supabase
    .from('finance_data')
    .upsert({ id: ROW_ID, data: state, updated_at: updatedAt })
    .select('id');

  if (error) throw new Error(error.message);
  if (!data || data.length === 0) {
    throw new Error('Gravação não confirmada pelo servidor (verifique as políticas RLS)');
  }
}
