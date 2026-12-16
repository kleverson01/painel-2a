// Conexão com o Supabase: login, leitura, gravação e atualização em tempo real.
// Os dados ficam na tabela "documentos": painel/base e semanas/<segunda-feira>.
import { createClient } from '@supabase/supabase-js';

const cfg = globalThis.PAINEL_CONFIG || {};
export const cloud = { client: null, user: null, role: null, configured: false };

export function initCloud() {
  if (globalThis.__SB_CLIENT) { cloud.client = globalThis.__SB_CLIENT; cloud.configured = true; return true; }
  const url = String(cfg.supabaseUrl || '').trim(), key = String(cfg.supabaseAnonKey || '').trim();
  if (!/^https:\/\/.+\.supabase\.co\/?$/.test(url) || key.length < 20) return false;
  cloud.client = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'painel-2a-sessao' } });
  cloud.configured = true;
  return true;
}

async function loadRole() {
  const { data, error } = await cloud.client.from('perfis').select('papel').eq('user_id', cloud.user.id).maybeSingle();
  if (error) throw error;
  cloud.role = data?.papel || null;
  return cloud.role;
}

// Mostra a tela de login até haver uma sessão com papel válido.
export async function ensureLogin() {
  const { data } = await cloud.client.auth.getSession();
  if (data?.session) {
    cloud.user = data.session.user;
    try { if (await loadRole()) return cloud.user; } catch { /* pede login de novo */ }
    await cloud.client.auth.signOut();
  }
  return new Promise((resolve) => {
    const box = document.getElementById('login');
    const form = document.getElementById('loginForm');
    const msg = document.getElementById('loginMsg');
    const btn = form.querySelector('button');
    box.hidden = false;
    document.getElementById('loginEmail').focus();
    form.onsubmit = async (e) => {
      e.preventDefault();
      msg.textContent = ''; btn.disabled = true; btn.textContent = 'Entrando';
      const email = document.getElementById('loginEmail').value.trim();
      const password = document.getElementById('loginSenha').value;
      try {
        const { data: d, error } = await cloud.client.auth.signInWithPassword({ email, password });
        if (error) throw error;
        cloud.user = d.user;
        if (!(await loadRole())) {
          await cloud.client.auth.signOut();
          throw new Error('sem-papel');
        }
        box.hidden = true;
        document.getElementById('loginSenha').value = '';
        resolve(cloud.user);
      } catch (err) {
        msg.textContent = err?.message === 'sem-papel'
          ? 'Este usuário não tem acesso ao painel. Peça para incluí-lo na tabela perfis.'
          : /invalid/i.test(err?.message || '') ? 'E-mail ou senha incorretos.' : 'Não foi possível entrar. Verifique a conexão e tente de novo.';
      } finally { btn.disabled = false; btn.textContent = 'Entrar'; }
    };
  });
}

export async function signOut() {
  try { await cloud.client.auth.signOut(); } catch { /* sem efeito */ }
  location.reload();
}

export async function listDocs() {
  const { data, error } = await cloud.client.from('documentos').select('caminho,dados');
  if (error) throw error;
  return data || [];
}
export async function upsertDoc(caminho, dados) {
  const { error } = await cloud.client.from('documentos').upsert({ caminho, dados, atualizado_em: new Date().toISOString(), atualizado_por: cloud.user?.id || null });
  if (error) throw error;
}
export async function deleteDoc(caminho) {
  const { error } = await cloud.client.from('documentos').delete().eq('caminho', caminho);
  if (error) throw error;
}
// Avisos em tempo real; se o canal cair, uma releitura a cada 60 s garante a TV atualizada.
export function subscribe(onChange) {
  try {
    cloud.client.channel('documentos-painel')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'documentos' }, (p) => onChange(p))
      .subscribe();
  } catch { /* fica só com a releitura periódica */ }
  setInterval(() => onChange(null), 60000);
}
