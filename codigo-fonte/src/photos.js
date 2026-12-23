// Fotos das atividades: os arquivos ficam no Storage do Supabase (pasta pública "fotos-obra")
// e cada foto tem um registro em documentos, no caminho fotos/<data>/<id>.
import { cloud } from './cloud.js';

const BUCKET = 'fotos-obra';
export const photos = { list: [], loaded: false, from: null, to: null };

export async function loadPhotos(from, to) {
  photos.from = from; photos.to = to;
  if (!cloud.client) { photos.list = []; photos.loaded = true; return photos.list; }
  const { data, error } = await cloud.client.from('documentos').select('caminho,dados')
    .gte('caminho', `fotos/${from}/`).lte('caminho', `fotos/${to}/~`);
  if (error) throw error;
  photos.list = (data || []).map((r) => ({ path: r.caminho, ...r.dados, url: publicUrl(r.dados.arquivo) }))
    .sort((a, b) => (a.data === b.data ? String(a.enviado_em).localeCompare(String(b.enviado_em)) : a.data.localeCompare(b.data)));
  photos.loaded = true;
  return photos.list;
}
export function publicUrl(file) { return cloud.client ? cloud.client.storage.from(BUCKET).getPublicUrl(file).data.publicUrl : ''; }

// Reduz a foto para no máximo 1600 px e JPEG, já na orientação certa (o navegador aplica o EXIF).
export async function shrink(file, max = 1600) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Arquivo não é uma imagem que o navegador consiga abrir.')); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.round(img.naturalWidth * k), h = Math.round(img.naturalHeight * k);
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.82));
    return { blob, w, h };
  } finally { URL.revokeObjectURL(url); }
}
const rid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export async function uploadPhoto(file, { data, frente, legenda, semana }) {
  const { blob, w, h } = await shrink(file);
  const id = rid(); const arquivo = `${data}/${id}.jpg`;
  const up = await cloud.client.storage.from(BUCKET).upload(arquivo, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
  if (up.error) throw up.error;
  const dados = { data, frente, legenda: legenda || '', semana: !!semana, arquivo, w, h, enviado_em: new Date().toISOString() };
  const { error } = await cloud.client.from('documentos').upsert({ caminho: `fotos/${data}/${id}`, dados, atualizado_em: dados.enviado_em });
  if (error) { await cloud.client.storage.from(BUCKET).remove([arquivo]); throw error; }
}
export async function updatePhoto(p, changes) {
  const dados = { data: p.data, frente: p.frente, legenda: p.legenda, semana: !!p.semana, arquivo: p.arquivo, w: p.w, h: p.h, enviado_em: p.enviado_em, ...changes };
  const { error } = await cloud.client.from('documentos').upsert({ caminho: p.path, dados, atualizado_em: new Date().toISOString() });
  if (error) throw error;
}
export async function deletePhoto(p) {
  const { error } = await cloud.client.from('documentos').delete().eq('caminho', p.path);
  if (error) throw error;
  await cloud.client.storage.from(BUCKET).remove([p.arquivo]);
}
