// ============================================================
// COMUNIDADE — comentários públicos nas Tips (como num post de rede social)
//
// comunidade/<uid>:  { nome, foto (miniatura), papel, atualizado_em }
//   "cartão público" de cada pessoa: só nome e foto pequena (para @ e para os comentários).
//   Telefone, e-mail etc. continuam só no perfil, que outros alunos não leem.
// comentarios/<id>:  { post, autor, autor_nome, texto, resposta_a (id do comentário principal ou null),
//                      resposta_para (uid de quem foi respondido ou null), mencoes [uids],
//                      para [uids que recebem aviso], reacoes { uid: emoji }, criado_em }
// usuarios/<@ em minúsculas>: { uid }  — reserva o @ escolhido no cadastro (não repete)
// ============================================================
import { DEMO, store } from "./core.js";
import { fb, iso, imagemParaTexto } from "./firebase.js";

const KD = { pessoas: "demo_comunidade_v1", cmts: "demo_comentarios_v1" };
const demoGet = (k) => { try { return JSON.parse(store.get(k)) || []; } catch { return []; } };
const demoPut = (k, v) => store.set(k, JSON.stringify(v));
const rid = () => Math.random().toString(36).slice(2, 12);

/** Miniatura (96 px) da foto do perfil, para não pesar nos comentários. */
async function miniatura(url) {
  if (!url) return null;
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const t = await imagemParaTexto(img, { max: 96, quadrado: true, qualidade: 0.7 });
    return t.length <= 20000 ? t : null;
  } catch { return null; }
}

const assinatura = (p) => `${p.usuario || ""}|${p.nome}|${(p.avatar_url || "").length}|${(p.avatar_url || "").slice(-40)}|${p.papel}`;

/** Mantém o meu cartão público atualizado (nome e foto). Chamado ao entrar. */
export async function sincronizarEu(p) {
  if (!p?.id || !["aluno", "professora"].includes(p.papel)) return;
  const chave = `ispeak-comunidade-${p.id}`;
  const sig = assinatura(p);
  try { if (localStorage.getItem(chave) === sig) return; } catch {}
  const dados = { nome: p.nome || "Aluno", foto: await miniatura(p.avatar_url), papel: p.papel, ...(p.usuario ? { usuario: p.usuario } : {}) };
  if (DEMO) {
    const l = demoGet(KD.pessoas).filter((x) => x.id !== p.id);
    demoPut(KD.pessoas, [...l, { id: p.id, ...dados }]);
  } else {
    const { fs, F } = await fb();
    await F.setDoc(F.doc(fs, "comunidade", p.id), { ...dados, atualizado_em: F.serverTimestamp() });
  }
  try { localStorage.setItem(chave, sig); } catch {}
}

/** Professora: cria o cartão público dos alunos que ainda não entraram depois desta função existir. */
export async function sincronizarAlunos(alunos) {
  if (DEMO || !alunos?.length) return;
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.collection(fs, "comunidade"));
  const tem = new Map(snap.docs.map((d) => [d.id, d.data()]));
  const faltam = alunos.filter((a) => !tem.has(a.id) || tem.get(a.id).nome !== a.nome || (tem.get(a.id).usuario || null) !== (a.usuario || null) || (!tem.get(a.id).foto && a.avatar_url));
  for (const a of faltam) {
    await F.setDoc(F.doc(fs, "comunidade", a.id), {
      nome: a.nome || "Aluno", foto: tem.get(a.id)?.foto ?? await miniatura(a.avatar_url), papel: "aluno",
      ...(a.usuario ? { usuario: a.usuario } : {}), atualizado_em: F.serverTimestamp(),
    }).catch(() => {});
  }
}

/** Pessoas que podem ser marcadas com @, em tempo real. */
export async function ouvirPessoas(cb) {
  if (DEMO) { cb(demoGet(KD.pessoas)); return () => {}; }
  const { fs, F } = await fb();
  return F.onSnapshot(F.collection(fs, "comunidade"), (s) => cb(s.docs.map((d) => ({ id: d.id, ...d.data() }))), () => cb([]));
}

const semAcento = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "");
const limpa = (t) => semAcento(t).replace(/[^A-Za-z0-9]/g, "");
const cap = (t) => (t ? t[0].toUpperCase() + t.slice(1).toLowerCase() : "");

/** @ sugerido pelo nome: professora = Teacher + primeiro nome; aluno = primeiro nome + último sobrenome. */
export function apelidoDoNome(nome, papel = "aluno") {
  const ps = String(nome || "").trim().split(/\s+/).filter(Boolean);
  const primeiro = cap(limpa(ps[0])) || "Aluno";
  if (papel === "professora") return "Teacher" + primeiro;
  return (primeiro + (ps.length > 1 ? cap(limpa(ps.at(-1))) : "")).slice(0, 20);
}
export const USUARIO_OK = /^[A-Za-z0-9]{3,20}$/;

/** @ de cada pessoa: o que ela escolheu no cadastro; quem não escolheu usa o do nome (número se repetir). */
export function apelidos(pessoas) {
  const lista = [...pessoas].sort((a, b) => (!!b.usuario - !!a.usuario) || (a.papel === "professora" ? -1 : b.papel === "professora" ? 1 : a.id.localeCompare(b.id)));
  const usados = new Set();
  const out = {};
  for (const p of lista) {
    const h = p.usuario && USUARIO_OK.test(p.usuario) ? p.usuario : apelidoDoNome(p.nome, p.papel);
    let final = h, i = 2;
    while (usados.has(final.toLowerCase())) final = h + i++;
    usados.add(final.toLowerCase());
    out[p.id] = final;
  }
  return out;
}

/** Reações: { uid: { e: emoji, em: hora } } (as antigas eram só o emoji). Separa em emoji e hora. */
function normReac(m) {
  const r = {}, em = {};
  for (const [u, v] of Object.entries(m || {})) {
    if (typeof v === "string") { r[u] = v; em[u] = null; }
    else if (v && v.e) { r[u] = v.e; em[u] = iso(v.em) || null; }
  }
  return { r, em };
}

const daBase = (d) => {
  const c = d.data();
  const rx = normReac(c.reacoes);
  return { id: d.id, post: c.post, autor: c.autor, autor_nome: c.autor_nome || "Aluno", texto: c.texto || "",
    resposta_a: c.resposta_a || null, resposta_para: c.resposta_para || null, mencoes: c.mencoes || [],
    reacoes: rx.r, reacoes_em: rx.em, criado_em: iso(c.criado_em) || new Date().toISOString(),
    editado_em: c.editado_em ? (iso(c.editado_em) || new Date().toISOString()) : null };
};

/** Todos os comentários, em tempo real. */
export async function ouvirComentarios(cb) {
  if (DEMO) { cb(demoGet(KD.cmts)); return () => {}; }
  const { fs, F } = await fb();
  return F.onSnapshot(F.collection(fs, "comentarios"), (s) => cb(s.docs.map(daBase)), () => cb(null));
}

export async function comentar(perfil, { post, texto, resposta_a = null, resposta_para = null, mencoes = [] }) {
  const t = String(texto || "").trim().slice(0, 1000);
  if (!t) throw new Error("Escreva o comentário.");
  const men = [...new Set(mencoes)].filter((u) => u !== perfil.id).slice(0, 15);
  const para = [...new Set([...men, ...(resposta_para && resposta_para !== perfil.id ? [resposta_para] : [])])];
  const dados = { post, autor: perfil.id, autor_nome: perfil.nome, texto: t, resposta_a, resposta_para: resposta_para || null, mencoes: men, para, reacoes: {} };
  if (DEMO) {
    const l = demoGet(KD.cmts); l.push({ id: rid(), ...dados, criado_em: new Date().toISOString() }); demoPut(KD.cmts, l); return;
  }
  const { fs, F } = await fb();
  await F.addDoc(F.collection(fs, "comentarios"), { ...dados, criado_em: F.serverTimestamp() });
}

export const REACOES = ["❤️", "😂", "😮", "👏", "🔥", "👍"];

/** Minha reação no comentário (emoji) ou null para tirar. */
export async function reagir(c, uid, emoji) {
  if (emoji && !REACOES.includes(emoji)) return;
  if (DEMO) {
    const l = demoGet(KD.cmts); const x = l.find((y) => y.id === c.id);
    if (x) { x.reacoes = { ...(x.reacoes || {}) }; if (emoji) x.reacoes[uid] = emoji; else delete x.reacoes[uid]; }
    return demoPut(KD.cmts, l);
  }
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "comentarios", c.id), { [`reacoes.${uid}`]: emoji ? { e: emoji, em: F.serverTimestamp() } : F.deleteField() });
}

/** O autor corrige o próprio comentário (texto e marcações). Quem passou a ser marcado é avisado. */
export async function editarComentario(perfil, c, { texto, mencoes = [] }) {
  const t = String(texto || "").trim().slice(0, 1000);
  if (!t) throw new Error("O comentário não pode ficar vazio.");
  if (c.autor !== perfil.id) throw new Error("Só quem escreveu pode editar.");
  const men = [...new Set(mencoes)].filter((u) => u !== perfil.id).slice(0, 15);
  const para = [...new Set([...men, ...(c.resposta_para && c.resposta_para !== perfil.id ? [c.resposta_para] : [])])];
  if (DEMO) {
    const l = demoGet(KD.cmts); const x = l.find((y) => y.id === c.id);
    if (x) Object.assign(x, { texto: t, mencoes: men, para, editado_em: new Date().toISOString() });
    return demoPut(KD.cmts, l);
  }
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "comentarios", c.id), { texto: t, mencoes: men, para, editado_em: F.serverTimestamp() });
}

export async function excluirComentario(id) {
  if (DEMO) return demoPut(KD.cmts, demoGet(KD.cmts).filter((x) => x.id !== id));
  const { fs, F } = await fb();
  await F.deleteDoc(F.doc(fs, "comentarios", id));
}

/**
 * Sininho: toda interação nas Tips que envolve a pessoa, em tempo real.
 * - alguém marcou você (@) · respondeu seu comentário · comentou numa conversa de que você participa
 * - alguém reagiu ao seu comentário
 * - professora: também comentários novos e reações nas Tips dela
 * cb(lista de { id, cid?, post, autor_nome, titulo, texto, publicado_em, link })
 */
export async function ouvirAvisosComunidade(perfil, cb) {
  if (DEMO || !perfil?.id) { cb([]); return () => {}; }
  const { fs, F } = await fb();
  let nomesTips = {};
  try {
    const ps = await F.getDocs(F.query(F.collection(fs, "posts"), F.where("publicado", "==", true)));
    nomesTips = Object.fromEntries(ps.docs.map((d) => [d.id, d.data().titulo]));
  } catch { /* sem títulos: "a Tip" */ }
  const titulos = () => nomesTips;
  const me = perfil.id;
  const souProf = perfil.papel === "professora";
  let cmts = [], reacPosts = {}, pessoas = [];
  const nome = (u, alt) => { const n = String(pessoas.find((p) => p.id === u)?.nome || alt || "Alguém").trim().split(/\s+/); return n.length > 1 ? `${n[0]} ${n.at(-1)}` : n[0]; };
  const tip = (post) => (titulos()[post] ? `“${titulos()[post]}”` : "a Tip");
  const curto = (t) => (t.length > 90 ? t.slice(0, 88) + "…" : t);
  const calcular = () => {
    const h = apelidos(pessoas)[me] || perfil.usuario || apelidoDoNome(perfil.nome, perfil.papel);
    const arroba = new RegExp(`@(${[h, perfil.usuario, souProf ? apelidoDoNome(perfil.nome, "professora") : null].filter(Boolean).join("|")})\\b`, "i");
    const porId = Object.fromEntries(cmts.map((c) => [c.id, c]));
    const meus = new Set(cmts.filter((c) => c.autor === me).map((c) => c.id));
    // conversas de que participo: a que eu comecei ou em que respondi
    const conversas = new Set(cmts.filter((c) => c.autor === me).map((c) => c.resposta_a || c.id));
    const out = [];
    for (const c of cmts) {
      if (c.autor === me) continue;
      const link = `#c-${c.id}`;
      const quem = nome(c.autor, c.autor_nome);
      let titulo = null;
      if (c.mencoes.includes(me) || arroba.test(c.texto)) titulo = `${quem} marcou você num comentário`;
      else if (c.resposta_a && (c.resposta_para === me || meus.has(c.resposta_a))) titulo = `${quem} respondeu seu comentário`;
      else if (c.resposta_a && conversas.has(c.resposta_a)) titulo = `${quem} comentou numa conversa sua`;
      else if (souProf && !c.resposta_a) titulo = `${quem} comentou em ${tip(c.post)}`;
      else if (souProf && c.resposta_a) titulo = `${quem} respondeu um comentário em ${tip(c.post)}`;
      if (titulo) out.push({ id: "cmt-" + c.id, cid: c.id, post: c.post, titulo, texto: `“${curto(c.texto)}”`, publicado_em: c.criado_em, link });
    }
    // reações aos meus comentários (professora: a qualquer comentário)
    for (const c of cmts) {
      if (c.autor !== me && !souProf) continue;
      for (const [u, e] of Object.entries(c.reacoes)) {
        if (u === me || !c.reacoes_em[u]) continue;
        const de = c.autor === me ? "ao seu comentário" : u === c.autor ? `ao próprio comentário em ${tip(c.post)}` : `ao comentário de ${nome(c.autor, c.autor_nome)}`;
        out.push({ id: `rx-${c.id}-${u}`, cid: c.id, post: c.post, titulo: `${nome(u)} reagiu ${e} ${de}`,
          texto: `“${curto(c.texto)}”`, publicado_em: c.reacoes_em[u], link: `#c-${c.id}` });
      }
    }
    // professora: reações às Tips
    if (souProf) {
      for (const [post, m] of Object.entries(reacPosts)) {
        for (const [u, v] of Object.entries(m.em)) {
          if (u === me || !v) continue;
          out.push({ id: `rxp-${post}-${u}`, post, titulo: `${nome(u)} reagiu ${m.r[u]} à sua Tip`, texto: tip(post), publicado_em: v, link: `#post-${post}` });
        }
      }
    }
    void porId;
    cb(out);
  };
  const parar = [
    F.onSnapshot(F.collection(fs, "comentarios"), (s) => { cmts = s.docs.map(daBase); calcular(); }, () => {}),
    F.onSnapshot(F.collection(fs, "comunidade"), (s) => { pessoas = s.docs.map((d) => ({ id: d.id, ...d.data() })); calcular(); }, () => {}),
    ...(souProf ? [F.onSnapshot(F.collection(fs, "reacoes"), (s) => { reacPosts = Object.fromEntries(s.docs.map((d) => [d.id, normReac(d.data().reacoes)])); calcular(); }, () => {})] : []),
  ];
  return () => parar.forEach((f) => f());
}

// ---------- Reações na própria Tip ----------
// reacoes/<id do post>: { reacoes: { uid: { e: emoji, em: hora } } }
export async function ouvirReacoesPosts(cb) {
  if (DEMO) { try { cb(JSON.parse(store.get("demo_reacoes_posts_v1")) || {}); } catch { cb({}); } return () => {}; }
  const { fs, F } = await fb();
  return F.onSnapshot(F.collection(fs, "reacoes"), (s) => cb(Object.fromEntries(s.docs.map((d) => [d.id, normReac(d.data().reacoes).r]))), () => cb({}));
}

export async function reagirPost(post, uid, emoji) {
  if (emoji && !REACOES.includes(emoji)) return;
  if (DEMO) {
    let m = {}; try { m = JSON.parse(store.get("demo_reacoes_posts_v1")) || {}; } catch {}
    m[post] = { ...(m[post] || {}) }; if (emoji) m[post][uid] = emoji; else delete m[post][uid];
    return store.set("demo_reacoes_posts_v1", JSON.stringify(m));
  }
  const { fs, F } = await fb();
  const ref = F.doc(fs, "reacoes", post);
  if (emoji) await F.setDoc(ref, { reacoes: { [uid]: { e: emoji, em: F.serverTimestamp() } } }, { merge: true });
  else await F.updateDoc(ref, { [`reacoes.${uid}`]: F.deleteField() });
}

/** Cadastro: o @ está livre? (confere os já reservados e os @ dos alunos atuais). Precisa estar logado. */
export async function usuarioLivre(usuario, uid) {
  if (DEMO) return true;
  const { fs, F } = await fb();
  const r = await F.getDoc(F.doc(fs, "usuarios", usuario.toLowerCase()));
  if (r.exists() && r.data().uid !== uid) return false;
  try {
    const s = await F.getDocs(F.collection(fs, "comunidade"));
    const h = apelidos(s.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.id !== uid));
    if (Object.values(h).some((x) => x.toLowerCase() === usuario.toLowerCase())) return false;
  } catch { /* sem a lista: vale a reserva */ }
  return true;
}
