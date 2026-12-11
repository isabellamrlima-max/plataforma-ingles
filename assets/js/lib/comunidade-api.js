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

const daBase = (d) => {
  const c = d.data();
  return { id: d.id, post: c.post, autor: c.autor, autor_nome: c.autor_nome || "Aluno", texto: c.texto || "",
    resposta_a: c.resposta_a || null, resposta_para: c.resposta_para || null, mencoes: c.mencoes || [],
    reacoes: c.reacoes || {}, criado_em: iso(c.criado_em) || new Date().toISOString() };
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
  await F.updateDoc(F.doc(fs, "comentarios", c.id), { [`reacoes.${uid}`]: emoji || F.deleteField() });
}

export async function excluirComentario(id) {
  if (DEMO) return demoPut(KD.cmts, demoGet(KD.cmts).filter((x) => x.id !== id));
  const { fs, F } = await fb();
  await F.deleteDoc(F.doc(fs, "comentarios", id));
}

/** Comentários em que a pessoa foi marcada ou respondida (para o sininho). */
export async function avisosDeComentario(uid, perfil = null) {
  if (DEMO || !uid) return [];
  const { fs, F } = await fb();
  if (perfil?.papel === "professora") {
    // professora lê todos: acha também o @ dela escrito antes de ela ter o cartão público,
    // e as respostas aos comentários dela
    const s = await F.getDocs(F.collection(fs, "comentarios"));
    const todos = s.docs.map(daBase);
    const meus = new Set(todos.filter((c) => c.autor === uid).map((c) => c.id));
    const arroba = new RegExp(`@(${[perfil.usuario, apelidoDoNome(perfil.nome, "professora")].filter(Boolean).join("|")})\\b`, "i");
    return todos.filter((c) => c.autor !== uid).map((c) => {
      const mencao = c.mencoes.includes(uid) || arroba.test(c.texto);
      const resposta = c.resposta_para === uid || (c.resposta_a && meus.has(c.resposta_a));
      return mencao || resposta ? { ...c, foiMencao: mencao } : null;
    }).filter(Boolean);
  }
  const s = await F.getDocs(F.query(F.collection(fs, "comentarios"), F.where("para", "array-contains", uid)));
  return s.docs.map(daBase).map((c) => ({ ...c, foiMencao: c.mencoes.includes(uid) }));
}

// ---------- Reações na própria Tip ----------
// reacoes/<id do post>: { reacoes: { uid: emoji } }
export async function ouvirReacoesPosts(cb) {
  if (DEMO) { try { cb(JSON.parse(store.get("demo_reacoes_posts_v1")) || {}); } catch { cb({}); } return () => {}; }
  const { fs, F } = await fb();
  return F.onSnapshot(F.collection(fs, "reacoes"), (s) => cb(Object.fromEntries(s.docs.map((d) => [d.id, d.data().reacoes || {}]))), () => cb({}));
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
  if (emoji) await F.setDoc(ref, { reacoes: { [uid]: emoji } }, { merge: true });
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
