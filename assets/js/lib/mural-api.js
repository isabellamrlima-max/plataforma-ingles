// ============================================================
// MURAL — Tips (mini blog) e Avisos da professora + notificações (sininho).
// Coleção posts/<id>: { tipo "tip"|"aviso", titulo, texto, imagem ("img:<id>"|null),
//   link, link_texto, publicado, publicado_em, criado_em, atualizado_em }
// O "lido" fica no perfil do aluno: perfis/<uid>.notif_lidas_em (vale em todos os aparelhos).
// ============================================================
import { DEMO, store, atualizarPerfil } from "./core.js";
import { fb, iso } from "./firebase.js";
import { enviarImagem, carregarImagens, imgSrc } from "./homework-api.js";

export const TIPOS_POST = { tip: "Tip", aviso: "Aviso" };

// ---------- Modo demonstração ----------
const KEY = "demo_posts_v1";
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36));
const demoSeed = () => [
  { id: "t1", tipo: "tip", titulo: "Watch series with English subtitles", texto: "Legendas em inglês ajudam a ligar o som à escrita.\nComece com episódios que você já conhece!", imagem: null, link: "", link_texto: "", publicado: true, publicado_em: new Date(Date.now() - 864e5).toISOString(), criado_em: new Date(Date.now() - 864e5).toISOString() },
  { id: "a1", tipo: "aviso", titulo: "Recesso de fim de ano", texto: "Não teremos aulas entre 24/12 e 02/01.", imagem: null, link: "", link_texto: "", publicado: true, publicado_em: new Date().toISOString(), criado_em: new Date().toISOString() },
];
const demoList = () => { try { return JSON.parse(store.get(KEY)) || demoSeed(); } catch { return demoSeed(); } };
const demoSave = (l) => store.set(KEY, JSON.stringify(l));

const daBase = (d) => {
  const a = d.data();
  return {
    id: d.id, tipo: a.tipo, titulo: a.titulo, texto: a.texto || "", imagem: a.imagem || null,
    link: a.link || "", link_texto: a.link_texto || "", publicado: !!a.publicado,
    publicado_em: iso(a.publicado_em) || "", criado_em: iso(a.criado_em) || "",
  };
};
const recentes = (l) => l.sort((a, b) => String(b.publicado_em || b.criado_em).localeCompare(String(a.publicado_em || a.criado_em)));

// ---------- Leitura ----------
/** Professora: todos (publicados e ocultos). */
export async function listarPosts() {
  if (DEMO) return recentes(demoList());
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.collection(fs, "posts"));
  const l = recentes(snap.docs.map(daBase));
  await carregarImagens(l);
  return l;
}

/** Aluno: só o que está publicado. */
export async function postsPublicados() {
  if (DEMO) return recentes(demoList().filter((p) => p.publicado));
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.query(F.collection(fs, "posts"), F.where("publicado", "==", true)));
  const l = recentes(snap.docs.map(daBase));
  await carregarImagens(l);
  return l;
}

// ---------- Escrita (professora) ----------
export async function salvarPost({ id, tipo, titulo, texto, imagem, link, link_texto, publicado }, antigo = null) {
  const dados = {
    tipo, titulo: titulo.trim(), texto: (texto || "").trim(), imagem: imagem || null,
    link: (link || "").trim(), link_texto: (link_texto || "").trim(), publicado: !!publicado,
  };
  if (DEMO) {
    const l = demoList();
    const i = l.findIndex((x) => x.id === id);
    const agora = new Date().toISOString();
    if (i >= 0) l[i] = { ...l[i], ...dados, publicado_em: dados.publicado ? l[i].publicado_em || agora : l[i].publicado_em };
    else l.push({ id: uuid(), ...dados, publicado_em: dados.publicado ? agora : "", criado_em: agora });
    return demoSave(l);
  }
  const { fs, F } = await fb();
  if (id) {
    const ch = { ...dados, atualizado_em: F.serverTimestamp() };
    // primeira publicação de um rascunho conta como novidade no sininho
    if (dados.publicado && !antigo?.publicado_em) ch.publicado_em = F.serverTimestamp();
    await F.updateDoc(F.doc(fs, "posts", id), ch);
    // imagem trocada ou removida: apaga a antiga
    if (antigo?.imagem && antigo.imagem !== dados.imagem) await apagarImagem(antigo.imagem);
  } else {
    await F.addDoc(F.collection(fs, "posts"), {
      ...dados, publicado_em: dados.publicado ? F.serverTimestamp() : null,
      criado_em: F.serverTimestamp(), atualizado_em: F.serverTimestamp(),
    });
  }
}

export async function alternarPublicado(post) {
  return salvarPost({ ...post, publicado: !post.publicado }, post);
}

export async function excluirPost(post) {
  if (DEMO) return demoSave(demoList().filter((x) => x.id !== post.id));
  const { fs, F } = await fb();
  await F.deleteDoc(F.doc(fs, "posts", post.id));
  if (post.imagem) await apagarImagem(post.imagem);
}

async function apagarImagem(ref) {
  if (!String(ref).startsWith("img:")) return;
  try { const { fs, F } = await fb(); await F.deleteDoc(F.doc(fs, "imagens", ref.slice(4))); } catch {}
}

export { enviarImagem, imgSrc };

// ---------- Notificações ----------
/** Itens que o aluno ainda não viu (publicados depois da última leitura). */
export function naoLidos(posts, perfil) {
  // Sem leitura registrada: o que foi publicado antes do cadastro do aluno não conta como novidade
  const desde = iso(perfil?.notif_lidas_em) || (DEMO ? store.get("demo_notif_lidas") : "") || perfil?.criado_em || "";
  return posts.filter((p) => p.publicado_em && p.publicado_em > desde);
}

export async function marcarLidas(perfil) {
  if (DEMO) { store.set("demo_notif_lidas", new Date().toISOString()); return; }
  const { F } = await fb();
  await atualizarPerfil(perfil, { notif_lidas_em: F.serverTimestamp() });
  perfil.notif_lidas_em = new Date().toISOString();
}

// ---------- Texto ----------
/** Texto simples → HTML seguro: parágrafos, quebras de linha, **negrito** e links automáticos. */
export function formatarTexto(texto) {
  const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  return String(texto || "").trim().split(/\n\s*\n/).map((par) => {
    let h = esc(par)
      .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" rel="noopener">$1</a>')
      .replace(/\n/g, "<br>");
    return `<p>${h}</p>`;
  }).join("");
}

export const ehLinkValido = (s) => /^https?:\/\/\S+\.\S+/i.test(String(s || "").trim());
