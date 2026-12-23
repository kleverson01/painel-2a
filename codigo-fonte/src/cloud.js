// Conexão com o Supabase: leitura, gravação e atualização em tempo real, sem login.
// Os dados ficam na tabela "documentos": painel/base e semanas/<segunda-feira>.
import { createClient } from '@supabase/supabase-js';

const cfg = globalThis.PAINEL_CONFIG || {};
export const cloud = { client: null, user: null, role: null, configured: false };

export function initCloud() {
  if (globalThis.__SB_CLIENT) { cloud.client = globalThis.__SB_CLIENT; cloud.configured = true; return true; }
  const url = String(cfg.supabaseUrl || '').trim(), key = String(cfg.supabaseAnonKey || '').trim();
  if (!/^https:\/\/.+\.supabase\.co\/?$/.test(url) || key.length < 20) return false;
  cloud.client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  cloud.configured = true;
  return true;
}

export async function listDocs() {
  const { data, error } = await cloud.client.from('documentos').select('caminho,dados');
  if (error) throw error;
  return data || [];
}
export async function upsertDoc(caminho, dados) {
  const { error } = await cloud.client.from('documentos').upsert({ caminho, dados, atualizado_em: new Date().toISOString(), });
  if (error) throw error;
}
export async function deleteDoc(caminho) {
  const { error } = await cloud.client.from('documentos').delete().eq('caminho', caminho);
  if (error) throw error;
}
// Avisos em tempo real; se o canal cair, uma releitura a cada 60 s garante a TV atualizada.
const listeners = [];
let started = false;
export function subscribe(onChange) {
  listeners.push(onChange);
  if (started) return;
  started = true;
  const fire = (p) => listeners.forEach((fn) => { try { fn(p); } catch { /* segue */ } });
  try {
    cloud.client.channel('documentos-painel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'documentos' }, (p) => fire(p))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'fotos' }, (p) => fire(p))
      .subscribe();
  } catch { /* fica só com a releitura periódica */ }
  setInterval(() => fire(null), 60000);
}
