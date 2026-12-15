// ============================================================
// ALUNOS SEM ACESSO AO APP (ex.: alunos de uma empresa)
// Só existem para a Agenda da professora: nome, WhatsApp, empresa e link da aula.
// Não têm login, pacote, Board nem homework. Os ids começam com "ext_".
//
// externos/<ext_…>: { nome, telefone, empresa, ativo, criado_em, atualizado_em }
// salas/<id do aluno (app ou ext_)>: { link } — link fixo da aula (Teams) daquele aluno
// ============================================================
import { DEMO, store } from "./core.js";
import { fb } from "./firebase.js";
import { listarAlunosBasico } from "./alunos-api.js";

export const ehExterno = (id) => String(id || "").startsWith("ext_");
const ehLink = (s) => /^https?:\/\//i.test(String(s || "").trim());

const KD = { ext: "demo_externos_v1", salas: "demo_salas_v1" };
const dget = (k, def) => { try { return JSON.parse(store.get(k)) ?? def; } catch { return def; } };
const dput = (k, v) => store.set(k, JSON.stringify(v));

export async function listarExternos({ todos = false } = {}) {
  let l;
  if (DEMO) l = dget(KD.ext, []);
  else {
    const { fs, F } = await fb();
    l = (await F.getDocs(F.collection(fs, "externos"))).docs.map((d) => ({ id: d.id, ...d.data() }));
  }
  return l.filter((e) => todos || e.ativo !== false)
    .map((e) => ({ id: e.id, nome: e.nome || "Aluno", telefone: e.telefone || null, empresa: e.empresa || "", ativo: e.ativo !== false, externo: true }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

export async function salvarExterno({ id = null, nome, telefone = "", empresa = "", ativo = true }) {
  const n = String(nome || "").trim();
  if (n.length < 2) throw new Error("Digite o nome do aluno.");
  const dados = { nome: n.slice(0, 120), telefone: String(telefone || "").trim().slice(0, 30) || null, empresa: String(empresa || "").trim().slice(0, 80), ativo: !!ativo };
  const novoId = id || `ext_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  if (DEMO) { const l = dget(KD.ext, []).filter((x) => x.id !== novoId); l.push({ id: novoId, ...dados }); dput(KD.ext, l); return novoId; }
  const { fs, F } = await fb();
  if (id) await F.updateDoc(F.doc(fs, "externos", id), { ...dados, atualizado_em: F.serverTimestamp() });
  else await F.setDoc(F.doc(fs, "externos", novoId), { ...dados, criado_em: F.serverTimestamp(), atualizado_em: F.serverTimestamp() });
  return novoId;
}

export async function excluirExterno(id) {
  if (!ehExterno(id)) return;
  if (DEMO) return dput(KD.ext, dget(KD.ext, []).filter((x) => x.id !== id));
  const { fs, F } = await fb();
  await F.deleteDoc(F.doc(fs, "externos", id));
  await F.deleteDoc(F.doc(fs, "salas", id)).catch(() => {});
}

// ---------- link fixo da aula de cada aluno ----------
/** Professora: { idDoAluno: link } */
export async function listarSalas() {
  if (DEMO) return dget(KD.salas, {});
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.collection(fs, "salas"));
  return Object.fromEntries(snap.docs.map((d) => [d.id, d.data().link || ""]).filter(([, l]) => l));
}
/** Aluno: o próprio link (ou "") */
export async function minhaSala(uid) {
  if (DEMO) return dget(KD.salas, {})[uid] || "";
  const { fs, F } = await fb();
  try { const d = await F.getDoc(F.doc(fs, "salas", uid)); return d.exists() ? d.data().link || "" : ""; } catch { return ""; }
}
export async function salvarSalaDoAluno(id, link) {
  const l = String(link || "").trim();
  if (l && !ehLink(l)) throw new Error("Cole o link completo da sala (começa com https://).");
  if (DEMO) { const m = dget(KD.salas, {}); if (l) m[id] = l; else delete m[id]; return dput(KD.salas, m); }
  const { fs, F } = await fb();
  if (l) await F.setDoc(F.doc(fs, "salas", id), { link: l.slice(0, 500), atualizado_em: F.serverTimestamp() });
  else await F.deleteDoc(F.doc(fs, "salas", id)).catch(() => {});
}

/** Agenda da professora: alunos do app + alunos sem acesso, cada um com o link da sala. */
export async function listarParaAgenda() {
  const [app, ext, salas] = await Promise.all([listarAlunosBasico(), listarExternos().catch(() => []), listarSalas().catch(() => ({}))]);
  return [...app, ...ext].map((a) => ({ ...a, sala: salas[a.id] || "" }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}
