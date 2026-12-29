// ============================================================
// FOLHAS — a cópia de um material para um aluno numa aula.
// O material original nunca é preenchido: cada "Usar em aula" cria uma
// folha nova (em branco) para cada aluno. A folha é o gabarito daquele aluno.
//
// folhas/<id>:              { material, titulo, capa, aluno, aluno_nome, aula (id na agenda), data, hora,
//                             concluida, importado, criado_em, atualizado_em }
// folhas/<id>/estado/<pNNN>: { n, campos: {campoId: texto}, textos: {id: {x,y,t}},
//                             tracos: {id: {tipo,cor,d}}, selos: {id: {x,y,tipo,s}} }
// folhas/<id>/imagens/<id>:  { n, x, y, w, ar, src }  (imagem colada pela professora)
// folhas/<id>/presenca/aluno: { pagina, ativo, em }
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
    aluno_nome: a.aluno_nome || "", aula: a.aula || null, data: a.data || "", hora: a.hora || "", concluida: !!a.concluida, importado: !!a.importado, liberado_ate: a.liberado_ate ?? null,
    preparada: !!a.preparada, iniciado_em: iso(a.iniciado_em) || "", aulas: Array.isArray(a.aulas) ? a.aulas : [], reabrir: !!a.reabrir,
    criado_em: iso(a.criado_em) || "", atualizado_em: iso(a.atualizado_em) || "" };
};
/** O Board pertence a esta aula? (a aula atual dele ou uma das anteriores, quando foi continuado) */
export const daAula = (f, aulaId) => !!aulaId && (f.aula === aulaId || (f.aulas || []).includes(aulaId));
/** Vale para a próxima aula? Um Board continuado chega "concluído" (da aula anterior) e com reabrir: já é o Board da aula nova. */
export const boardAtivo = (f) => !!f && (!f.concluida || f.reabrir);
const ordenar = (l) => l.sort((a, b) => b.data.localeCompare(a.data) || b.criado_em.localeCompare(a.criado_em));

// ---------- Conversão entre a lousa (listas) e o banco (mapas por página) ----------
/** Estado da lousa → { n: {campos, textos, tracos} } só com o que é de cada página. */
export function porPagina(estado, paginas) {
  const r = {};
  for (const p of paginas) {
    const campos = {}, cores = {}, tams = {};
    for (const c of p.campos || []) {
      const v = estado.campos?.[c.id]; if (v) campos[c.id] = v;
      if (v && estado.cores?.[c.id]) cores[c.id] = estado.cores[c.id];
      if (estado.tams?.[c.id] && estado.tams[c.id] !== 1) tams[c.id] = estado.tams[c.id];
    }
    const textos = {}, tracos = {}, selos = {};
    for (const t of estado.textos || []) if (t.n === p.n && t.t) {
      const o = { x: t.x, y: t.y, t: t.t };
      if (t.s && t.s !== 1) o.s = t.s;
      if (t.c) o.c = t.c;
      textos[t.id] = o;
    }
    for (const t of estado.tracos || []) if (t.n === p.n) tracos[t.id] = t.s && t.s !== 1 ? { tipo: t.tipo, cor: t.cor, d: t.d, s: t.s } : { tipo: t.tipo, cor: t.cor, d: t.d };
    for (const t of estado.selos || []) if (t.n === p.n) selos[t.id] = { x: t.x, y: t.y, tipo: t.tipo, s: t.s || 1 };
    r[p.n] = { campos, cores, tams, textos, tracos, selos };
  }
  return r;
}
/** Página do banco → pedaço do estado da lousa. */
export function daPagina(n, pg) {
  return {
    campos: { ...(pg?.campos || {}) },
    cores: { ...(pg?.cores || {}) },
    tams: { ...(pg?.tams || {}) },
    textos: Object.entries(pg?.textos || {}).map(([id, t]) => ({ id, n, x: t.x, y: t.y, t: t.t, s: t.s || 1, ...(t.c ? { c: t.c } : {}) })),
    tracos: Object.entries(pg?.tracos || {}).map(([id, t]) => (t.s && t.s !== 1 ? { id, n, tipo: t.tipo, cor: t.cor, d: t.d, s: t.s } : { id, n, tipo: t.tipo, cor: t.cor, d: t.d })),
    selos: Object.entries(pg?.selos || {}).map(([id, t]) => ({ id, n, x: t.x, y: t.y, tipo: t.tipo, s: t.s || 1 })),
  };
}
export const vazia = () => ({ campos: {}, cores: {}, tams: {}, textos: {}, tracos: {}, selos: {} });
const PARTES = ["campos", "cores", "tams", "textos", "tracos", "selos"];
/**
 * Junta duas versões de uma página: o que chegou do outro lado (remoto) + o que eu mudei
 * desde a última versão conhecida (base). Assim nenhuma das duas mudanças se perde.
 */
export function mesclar(base, local, remoto) {
  const r = {};
  for (const k of PARTES) {
    const b = base?.[k] || {}, l = local?.[k] || {}, out = { ...(remoto?.[k] || {}) };
    for (const chave of new Set([...Object.keys(b), ...Object.keys(l)])) {
      if (canon(l[chave]) === canon(b[chave])) continue;      // eu não mexi: vale o remoto
      if (chave in l) out[chave] = l[chave]; else delete out[chave];
    }
    r[k] = out;
  }
  return r;
}
/** Compara duas páginas sem depender da ordem das chaves. */
const canon = (v) => (v && typeof v === "object" && !Array.isArray(v)
  ? "{" + Object.keys(v).sort().map((k) => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}"
  : JSON.stringify(v ?? null));
const norm = (p) => ({ campos: p?.campos || {}, cores: p?.cores || {}, tams: p?.tams || {}, textos: p?.textos || {}, tracos: p?.tracos || {}, selos: p?.selos || {} });
export const iguais = (a, b) => canon(norm(a)) === canon(norm(b));

// ---------- Criar / listar ----------
/**
 * Cria um Board em branco para cada aluno de uma aula da agenda.
 * aula = { id, data, hora }; alunos = [{id, nome}]. Devolve os ids.
 * opcoes: { concluida, importado } (usado ao importar um PDF já preenchido).
 */
export async function criarFolhas(material, alunos, aula, { concluida = false, importado = false } = {}) {
  // Board novo nasce "Preparado": fica ligado à aula, mas o aluno só vê depois de "Iniciar aula".
  const base = { material: material.id, titulo: material.titulo, capa: material.capa || "", aula: aula.id || null,
    data: aula.data, hora: aula.hora || "", concluida, importado, preparada: !concluida && !importado };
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

/** Board do aluno com o que veio de um PDF já preenchido: grava todas as páginas de uma vez. */
export async function gravarEstadoInteiro(id, paginas) {
  if (DEMO) { const l = demoList(); const f = l.find((x) => x.id === id); if (f) { f.estado = paginas; demoSave(l); } return; }
  const { fs, F } = await fb();
  const b = F.writeBatch(fs);
  for (const [n, pg] of Object.entries(paginas)) b.set(F.doc(fs, "folhas", id, "estado", pid(Number(n))), { n: Number(n), ...pg });
  await b.commit();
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

/** Boards do aluno em tempo real (o sininho avisa na hora em que a teacher inicia a aula). */
export async function ouvirFolhasDoAluno(uid, aoMudar) {
  if (DEMO) { aoMudar(await folhasDoAluno(uid)); return () => {}; }
  const { fs, F } = await fb();
  return F.onSnapshot(F.query(F.collection(fs, "folhas"), F.where("aluno", "==", uid)), (s) => aoMudar(ordenar(s.docs.map(daBase))), () => {});
}

// ---------- Uma folha ----------
export async function carregarFolha(id) {
  if (DEMO) {
    const f = demoList().find((x) => x.id === id);
    if (!f) throw new Error("Board não encontrado.");
    return f;
  }
  const { fs, F } = await fb();
  const d = await F.getDoc(F.doc(fs, "folhas", id));
  if (!d.exists()) throw new Error("Board não encontrado.");
  return daBase(d);
}

/** Avisa quando a folha muda (ex.: concluída/reaberta). Devolve a função para parar. */
export async function ouvirFolha(id, aoMudar) {
  if (DEMO) return () => {};
  const { fs, F } = await fb();
  return F.onSnapshot(F.doc(fs, "folhas", id), (d) => { if (d.exists()) aoMudar(daBase(d)); });
}

/**
 * Quando o Firestore dá erro num ouvinte, ele para de avisar para sempre (o Board ficaria parado até recarregar).
 * Aqui ele liga de novo sozinho: 2 s, 4 s, 8 s… até 30 s.
 */
function ouvirFirme(assinar) {
  let parar = null, fim = false, espera = 2000, t = null;
  const ligar = () => { parar = assinar(() => { if (fim) return; t = setTimeout(ligar, espera); espera = Math.min(espera * 2, 30000); }, () => { espera = 2000; }); };
  ligar();
  return () => { fim = true; clearTimeout(t); parar?.(); };
}

/** Avisa a cada mudança no que foi escrito/riscado: aoMudar(n, pagina). */
export async function ouvirEstado(id, aoMudar) {
  if (DEMO) {
    const f = demoList().find((x) => x.id === id);
    Object.entries(f?.estado || {}).forEach(([n, pg]) => aoMudar(Number(n), pg));
    return () => {};
  }
  const { fs, F } = await fb();
  return ouvirFirme((caiu, ok) => F.onSnapshot(F.collection(fs, "folhas", id, "estado"), (snap) => {
    ok();
    snap.docs.forEach((d) => {
      // (inclui as versões com escrita nossa a caminho: elas já trazem o que o outro mudou)
      const pg = d.data();
      aoMudar(pg.n, { campos: pg.campos || {}, cores: pg.cores || {}, tams: pg.tams || {}, textos: pg.textos || {}, tracos: pg.tracos || {}, selos: pg.selos || {} });
    });
  }, caiu));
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
  for (const k of ["campos", "cores", "tams", "textos", "tracos", "selos"]) { const r = parte(k); if (Object.keys(r).length) dados[k] = r; }
  await F.setDoc(F.doc(fs, "folhas", id, "estado", pid(n)), dados, { merge: true });
}

/** Última página em que alguém escreveu, riscou ou marcou (0 = nada ainda). */
export async function ultimaPaginaUsada(id) {
  if (DEMO) { const f = demoList().find((x) => x.id === id); return Math.max(0, ...Object.keys(f?.estado || {}).map(Number)); }
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.collection(fs, "folhas", id, "estado"));
  let n = 0;
  snap.docs.forEach((d) => {
    const pg = d.data();
    const usado = ["campos", "textos", "tracos", "selos"].some((k) => Object.keys(pg[k] || {}).length);
    if (usado && pg.n > n) n = pg.n;
  });
  return n;
}

// ---------- Onde o aluno está (a professora vê em tempo real) ----------
/** Aluno: avisa em qual página está. ativo=false quando sai da tela. */
export async function marcarPresenca(id, pagina, ativo = true, quem = "aluno", extra = {}) {
  if (DEMO) return;
  const { fs, F } = await fb();
  await F.setDoc(F.doc(fs, "folhas", id, "presenca", quem), { pagina, ativo, ...extra, em: F.serverTimestamp() });
}
/** Professora: em qual página está e se o aluno deve segui-la (guiar). */
export const marcarPresencaProf = (id, pagina, ativo, guiar) => marcarPresenca(id, pagina, ativo, "professora", { guiar: !!guiar });
/** Aula ao vivo: a teacher passou para outro Board da aula (o aluno vai junto). */
export async function irParaBoard(id, novo) {
  if (DEMO) return;
  const { fs, F } = await fb();
  await F.setDoc(F.doc(fs, "folhas", id, "presenca", "aula"), { foiPara: novo, em: F.serverTimestamp() });
}
export async function ouvirTrocaBoard(id, aoMudar) {
  if (DEMO) return () => {};
  const { fs, F } = await fb();
  return F.onSnapshot(F.doc(fs, "folhas", id, "presenca", "aula"), (d) => {
    const a = d.exists() ? d.data() : null;
    aoMudar(a?.foiPara ? { foiPara: a.foiPara, em: iso(a.em) || new Date().toISOString() } : null);
  }, () => {});
}
/** Professora: estado do vídeo do Board (play/pause/fechado e o segundo) — o aluno acompanha. */
export async function marcarVideo(id, { k, estado, t, cc = "" }) {
  if (DEMO) return;
  const { fs, F } = await fb();
  const base = { k: String(k), estado, t: Math.max(0, Math.round(Number(t || 0) * 10) / 10), em: F.serverTimestamp() };
  // (regras antigas sem a legenda: grava o resto mesmo assim)
  try { await F.setDoc(F.doc(fs, "folhas", id, "presenca", "video"), { ...base, cc: String(cc || "").slice(0, 10) }); }
  catch { await F.setDoc(F.doc(fs, "folhas", id, "presenca", "video"), base); }
}
/** Teacher abriu o Board agora: nenhum vídeo está aberto. Se ficou um de antes (recarregou, fechou a aba), fecha para o aluno. */
export async function limparVideo(id) {
  if (DEMO) return;
  const { fs, F } = await fb();
  const d = await F.getDoc(F.doc(fs, "folhas", id, "presenca", "video"));
  if (d.exists() && d.data().estado !== "fechado") await marcarVideo(id, { k: d.data().k, estado: "fechado", t: 0 });
}
export async function ouvirVideo(id, aoMudar) {
  if (DEMO) return () => {};
  const { fs, F } = await fb();
  return F.onSnapshot(F.doc(fs, "folhas", id, "presenca", "video"), (d) => {
    const a = d.exists() ? d.data() : null;
    aoMudar(a ? { k: a.k, estado: a.estado, t: Number(a.t) || 0, cc: typeof a.cc === "string" ? a.cc : undefined, em: iso(a.em) || new Date().toISOString() } : null);
  }, () => {});
}
// O "woohoo" vai como "estrelas" com o id marcado: as regras do banco continuam as mesmas,
// e um aluno com o app ainda antigo vê as estrelinhas em vez de nada.
const WOOHOO = "woohoo-";
/** Professora: palminhas, estrelinhas ou woohoo na tela do aluno (ele vê ao vivo). */
export async function reagirProf(id, tipo) {
  if (DEMO) return;
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "folhas", id, "presenca", "professora"),
    { reacao: tipo === "woohoo" ? { tipo: "estrelas", id: `${WOOHOO}${Date.now()}` } : { tipo, id: `${Date.now()}` }, em: F.serverTimestamp() });
}
/** Professora: aoMudar({ pagina, ativo, em }) a cada mudança. */
export async function ouvirPresenca(id, aoMudar, quem = "aluno") {
  if (DEMO) return () => {};
  const { fs, F } = await fb();
  return ouvirFirme((caiu, ok) => F.onSnapshot(F.doc(fs, "folhas", id, "presenca", quem), (d) => {
    ok();
    if (!d.exists()) return aoMudar(null);
    const a = d.data();
    aoMudar({ pagina: a.pagina, ativo: !!a.ativo, guiar: !!a.guiar,
      reacao: a.reacao ? { ...a.reacao, tipo: String(a.reacao.id).startsWith(WOOHOO) ? "woohoo" : a.reacao.tipo } : null, em: iso(a.em) || new Date().toISOString() });
  }, () => { aoMudar(null); caiu(); }));
}

/**
 * Conclui (trava para o aluno) ou reabre. liberado_ate = última página que o aluno pode ver
 * depois de concluído (null = todas). Reabrir libera todas de novo.
 */
/** "Iniciar aula": libera o Board preparado para o aluno. */
export async function iniciarFolha(id) {
  // vale para o Board novo (preparado) e para o continuado de outra aula (reabre e avisa o aluno de novo)
  const ch = { preparada: false, reabrir: false, concluida: false, liberado_ate: null };
  if (DEMO) { const l = demoList(); const f = l.find((x) => x.id === id); if (f) Object.assign(f, ch, { iniciado_em: new Date().toISOString() }); return demoSave(l); }
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "folhas", id), { ...ch, iniciado_em: F.serverTimestamp(), atualizado_em: F.serverTimestamp() });
}

/** O que o aluno pode ver: Boards preparados ficam escondidos até a teacher iniciar a aula. */
export const visiveisAoAluno = (lista) => (lista || []).filter((f) => !f.preparada);

export async function concluirFolha(id, concluida, liberado_ate = null) {
  const ch = { concluida: !!concluida, liberado_ate: concluida ? liberado_ate : null, ...(concluida ? { preparada: false } : {}) };
  if (DEMO) { const l = demoList(); const f = l.find((x) => x.id === id); if (f) Object.assign(f, ch); return demoSave(l); }
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "folhas", id), { ...ch, atualizado_em: F.serverTimestamp() });
}

// ---------- Imagens coladas (professora) ----------
export async function ouvirImagens(id, aoMudar) {
  if (DEMO) return () => {};
  const { fs, F } = await fb();
  return ouvirFirme((caiu, ok) => F.onSnapshot(F.collection(fs, "folhas", id, "imagens"), (snap) => {
    ok();
    if (snap.metadata?.hasPendingWrites) return;
    aoMudar(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
  }, caiu));
}
export async function salvarImagem(id, im, novo) {
  if (DEMO) return;
  const { fs, F } = await fb();
  const ref = F.doc(fs, "folhas", id, "imagens", im.id);
  if (novo) await F.setDoc(ref, { n: im.n, x: im.x, y: im.y, w: im.w, ar: im.ar, src: im.src });
  else await F.updateDoc(ref, { x: im.x, y: im.y, w: im.w });
}
export async function apagarImagem(id, imId) {
  if (DEMO) return;
  const { fs, F } = await fb();
  await F.deleteDoc(F.doc(fs, "folhas", id, "imagens", imId));
}

// ---------- Excluir ----------
async function apagar(ids) {
  const { fs, F } = await fb();
  for (const id of ids) {
    const [est, imgs] = await Promise.all([F.getDocs(F.collection(fs, "folhas", id, "estado")), F.getDocs(F.collection(fs, "folhas", id, "imagens"))]);
    const b = F.writeBatch(fs);
    [...est.docs, ...imgs.docs].forEach((d) => b.delete(d.ref));
    for (const quem of ["aluno", "professora", "video", "aula"]) b.delete(F.doc(fs, "folhas", id, "presenca", quem));
    b.delete(F.doc(fs, "folhas", id));
    await b.commit();
  }
}
/** Continua um Board já usado numa nova aula: ele passa a ser o Board desta aula (as anteriores continuam mostrando ele). */
export async function continuarFolha(f, aula) {
  const aulas = [...new Set([...(f.aulas || []), f.aula, aula.id].filter(Boolean))].slice(-50);
  // fica como estava (o aluno continua vendo o que já fez) até a teacher tocar em "Iniciar aula"
  const ch = { aula: aula.id, aulas, data: aula.data, hora: aula.hora || "", reabrir: true };
  if (DEMO) { const l = demoList(); const x = l.find((y) => y.id === f.id); if (x) Object.assign(x, ch); return demoSave(l); }
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "folhas", f.id), { ...ch, atualizado_em: F.serverTimestamp() });
}

/** Tira o Board desta aula. Se ele veio de uma aula anterior (continuado), volta para ela; senão é excluído. */
export async function tirarDaAula(f, aulaId) {
  const outras = (f.aulas || []).filter((x) => x !== aulaId);
  if (f.aula === aulaId && outras.length) {
    const ch = { aula: outras[outras.length - 1], aulas: outras.length > 1 ? outras : [], reabrir: false };
    if (DEMO) { const l = demoList(); Object.assign(l.find((y) => y.id === f.id) || {}, ch); return demoSave(l), "voltou"; }
    const { fs, F } = await fb();
    await F.updateDoc(F.doc(fs, "folhas", f.id), { ...ch, atualizado_em: F.serverTimestamp() });
    return "voltou";
  }
  if (f.aula !== aulaId && (f.aulas || []).includes(aulaId)) {
    const { fs, F } = await fb();
    await F.updateDoc(F.doc(fs, "folhas", f.id), { aulas: outras, atualizado_em: F.serverTimestamp() });
    return "desligado";
  }
  await excluirFolha(f.id);
  return "excluido";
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
