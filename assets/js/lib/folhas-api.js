// ============================================================
// FOLHAS — a cópia de um material para um aluno numa aula.
// O material original nunca é preenchido: cada "Usar em aula" cria uma
// folha nova (em branco) para cada aluno. A folha é o gabarito daquele aluno.
//
// folhas/<id>:              { material, titulo, capa, aluno, aluno_nome, data, concluida,
//                             criado_em, atualizado_em }
// folhas/<id>/estado/<pNNN>: { n, campos: {campoId: texto}, textos: {id: {x,y,t}},
//                             tracos: {id: {tipo,cor,d}} }
// O estado fica por página e em "mapas" (não listas): professora e aluno
// escrevem ao mesmo tempo e o banco junta as mudanças sem um apagar o outro.
// ============================================================
import { DEMO, store } from "./core.js";
import { fb, iso } from "./firebase.js";

const pid = (n) => `p${String(n).padStart(3, "0")}`;

// ---------- Modo demonstração ----------
const KEY = "demo_folhas_v1";
const demoList = () => { try { return JSON.parse(store.get(KEY)) || []; } catch { return []; } };
const demoSave = (l) => store.set(KEY, JSON.stringify(l));

const daBase = (d) => {
  const a = d.data();
  return { id: d.id, material: a.material, titulo: a.titulo || "Material", capa: a.capa || "", aluno: a.aluno,
    aluno_nome: a.aluno_nome || "", data: a.data || "", concluida: !!a.concluida,
    criado_em: iso(a.criado_em) || "", atualizado_em: iso(a.atualizado_em) || "" };
};
const ordenar = (l) => l.sort((a, b) => b.data.localeCompare(a.data) || b.criado_em.localeCompare(a.criado_em));

// ---------- Conversão entre a lousa (listas) e o banco (mapas por página) ----------
/** Estado da lousa → { n: {campos, textos, tracos} } só com o que é de cada página. */
export function porPagina(estado, paginas) {
  const r = {};
  for (const p of paginas) {
    const campos = {};
    for (const c of p.campos || []) { const v = estado.campos?.[c.id]; if (v) campos[c.id] = v; }
    const textos = {}, tracos = {};
    for (const t of estado.textos || []) if (t.n === p.n && t.t) textos[t.id] = { x: t.x, y: t.y, t: t.t };
    for (const t of estado.tracos || []) if (t.n === p.n) tracos[t.id] = { tipo: t.tipo, cor: t.cor, d: t.d };
    r[p.n] = { campos, textos, tracos };
  }
  return r;
}
/** Página do banco → pedaço do estado da lousa. */
export function daPagina(n, pg) {
  return {
    campos: { ...(pg?.campos || {}) },
    textos: Object.entries(pg?.textos || {}).map(([id, t]) => ({ id, n, x: t.x, y: t.y, t: t.t })),
    tracos: Object.entries(pg?.tracos || {}).map(([id, t]) => ({ id, n, tipo: t.tipo, cor: t.cor, d: t.d })),
  };
}
export const vazia = () => ({ campos: {}, textos: {}, tracos: {} });
/** Compara duas páginas sem depender da ordem das chaves. */
const canon = (v) => (v && typeof v === "object" && !Array.isArray(v)
  ? "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}"
  : JSON.stringify(v ?? null));
export const iguais = (a, b) => canon(a || vazia()) === canon(b || vazia());

// ---------- Criar / listar ----------
/** Cria uma folha em branco para cada aluno. alunos = [{id, nome}]. Devolve os ids. */
export async function criarFolhas(material, alunos, data) {
  const base = { material: material.id, titulo: material.titulo, capa: material.capa || "", data, concluida: false };
  if (DEMO) {
    const l = demoList();
    const ids = alunos.map((a) => {
      const id = "f" + Date.now() + Math.random().toString(36).slice(2, 5);
      l.unshift({ id, ...base, aluno: a.id, aluno_nome: a.nome, criado_em: new Date().toISOString(), estado: {} });
      return id;
    });
    demoSave(l);
    return ids;
  }
  const { fs, F } = await fb();
  const b = F.writeBatch(fs);
  const ids = alunos.map((a) => {
    const ref = F.doc(F.collection(fs, "folhas"));
    b.set(ref, { ...base, aluno: a.id, aluno_nome: a.nome || "", criado_em: F.serverTimestamp(), atualizado_em: F.serverTimestamp() });
    return ref.id;
  });
  await b.commit();
  return ids;
}

async function listar(campo, valor) {
  if (DEMO) return ordenar(demoList().filter((f) => !campo || f[campo] === valor).map(({ estado, ...f }) => f));
  const { fs, F } = await fb();
  const col = F.collection(fs, "folhas");
  const snap = await F.getDocs(campo ? F.query(col, F.where(campo, "==", valor)) : col);
  return ordenar(snap.docs.map(daBase));
}
export const folhasDoMaterial = (id) => listar("material", id);
export const folhasDoAluno = (uid) => listar("aluno", uid);
export const todasAsFolhas = () => listar(null);

// ---------- Uma folha ----------
export async function carregarFolha(id) {
  if (DEMO) {
    const f = demoList().find((x) => x.id === id);
    if (!f) throw new Error("Folha não encontrada.");
    return f;
  }
  const { fs, F } = await fb();
  const d = await F.getDoc(F.doc(fs, "folhas", id));
  if (!d.exists()) throw new Error("Folha não encontrada.");
  return daBase(d);
}

/** Avisa quando a folha muda (ex.: concluída/reaberta). Devolve a função para parar. */
export async function ouvirFolha(id, aoMudar) {
  if (DEMO) return () => {};
  const { fs, F } = await fb();
  return F.onSnapshot(F.doc(fs, "folhas", id), (d) => { if (d.exists()) aoMudar(daBase(d)); });
}

/** Avisa a cada mudança no que foi escrito/riscado: aoMudar(n, pagina). */
export async function ouvirEstado(id, aoMudar) {
  if (DEMO) {
    const f = demoList().find((x) => x.id === id);
    Object.entries(f?.estado || {}).forEach(([n, pg]) => aoMudar(Number(n), pg));
    return () => {};
  }
  const { fs, F } = await fb();
  return F.onSnapshot(F.collection(fs, "folhas", id, "estado"), (snap) => {
    snap.docs.forEach((d) => {
      if (d.metadata?.hasPendingWrites) return; // é a nossa própria escrita a caminho
      const pg = d.data();
      aoMudar(pg.n, { campos: pg.campos || {}, textos: pg.textos || {}, tracos: pg.tracos || {} });
    });
  });
}

/** Grava só o que mudou numa página (o resto, escrito pelo outro, fica como está). */
export async function salvarPagina(id, n, antes, depois) {
  if (DEMO) {
    const l = demoList(); const f = l.find((x) => x.id === id);
    if (f) { f.estado = { ...(f.estado || {}), [n]: depois }; demoSave(l); }
    return;
  }
  const { fs, F } = await fb();
  const parte = (k) => {
    const r = {};
    const a = antes?.[k] || {}, b = depois[k] || {};
    for (const [chave, v] of Object.entries(b)) if (canon(a[chave]) !== canon(v)) r[chave] = v;
    for (const chave of Object.keys(a)) if (!(chave in b)) r[chave] = F.deleteField();
    return r;
  };
  // partes sem mudança ficam de fora: um mapa vazio no "merge" apagaria o que o outro escreveu
  const dados = { n };
  for (const k of ["campos", "textos", "tracos"]) { const r = parte(k); if (Object.keys(r).length) dados[k] = r; }
  await F.setDoc(F.doc(fs, "folhas", id, "estado", pid(n)), dados, { merge: true });
}

export async function concluirFolha(id, concluida) {
  if (DEMO) { const l = demoList(); const f = l.find((x) => x.id === id); if (f) f.concluida = concluida; return demoSave(l); }
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "folhas", id), { concluida: !!concluida, atualizado_em: F.serverTimestamp() });
}

// ---------- Excluir ----------
async function apagar(ids) {
  const { fs, F } = await fb();
  for (const id of ids) {
    const est = await F.getDocs(F.collection(fs, "folhas", id, "estado"));
    const b = F.writeBatch(fs);
    est.docs.forEach((d) => b.delete(d.ref));
    b.delete(F.doc(fs, "folhas", id));
    await b.commit();
  }
}
export async function excluirFolha(id) {
  if (DEMO) return demoSave(demoList().filter((x) => x.id !== id));
  await apagar([id]);
}
export async function excluirFolhasDe(campo, valor) {
  if (DEMO) return demoSave(demoList().filter((x) => x[campo] !== valor));
  const l = await listar(campo, valor);
  await apagar(l.map((f) => f.id));
  return l.length;
}
