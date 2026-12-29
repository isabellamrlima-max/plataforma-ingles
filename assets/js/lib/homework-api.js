// ============================================================
// DADOS DE HOMEWORK — Firebase (Firestore).
// No modo demonstração, guarda tudo neste navegador.
//
// Coleções:
//   homeworks/<id>   título, nível, conteúdo e as questões SEM respostas
//   gabaritos/<id>   respostas certas (o aluno só lê depois de enviar)
//   resultados/<homework>_<aluno>  última nota do aluno naquele homework
//   entregas/<id>    cada tentativa enviada (respostas + nota)
//   imagens/<id>     imagens das questões, guardadas como texto
// ============================================================
import { DEMO, store } from "./core.js";
import { fb, iso, imagemParaTexto } from "./firebase.js";
import { listaComCopia, tirarDaCopia } from "./copia-local.js";
import { compilar, corrigirLocal, midiaListening } from "./questoes.js";

export const NIVEIS = ["Iniciante", "Básico", "Intermediário", "Avançado"];

/** Níveis que um aluno pode fazer: o dele e os anteriores. Sem nível definido: todos.
 *  (A mesma regra está nas regras de segurança do banco.) */
export function niveisPermitidos(nivelAluno) {
  const i = NIVEIS.indexOf(nivelAluno);
  return i < 0 ? [...NIVEIS] : NIVEIS.slice(0, i + 1);
}
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36));

// ---------- Imagens das questões ----------
// Cada imagem fica em imagens/<id>; as questões guardam só "img:<id>".
const imgCache = new Map();

/** Endereço para mostrar uma imagem (aceita "img:<id>" ou um endereço normal). */
export function imgSrc(v) {
  if (typeof v === "string" && v.startsWith("img:")) return imgCache.get(v.slice(4)) || "";
  return v || "";
}

/** Busca no banco as imagens citadas em qualquer objeto (questões, gabaritos…). */
export async function carregarImagens(obj) {
  const ids = [...new Set([...JSON.stringify(obj ?? null).matchAll(/"img:([\w-]+)"/g)].map((m) => m[1]))]
    .filter((id) => !imgCache.has(id));
  if (!ids.length || DEMO) return;
  const { fs, F } = await fb();
  await Promise.all(ids.map(async (id) => {
    const snap = await F.getDoc(F.doc(fs, "imagens", id)).catch(() => null);
    imgCache.set(id, snap?.exists() ? snap.data().data : "");
  }));
}

/** Cópia do objeto com as imagens "img:<id>" trocadas pelo conteúdo real. */
export function resolverImagens(obj) {
  return JSON.parse(JSON.stringify(obj).replace(/"img:([\w-]+)"/g, (_, id) => JSON.stringify(imgCache.get(id) || "")));
}

/** Professora: envia imagem de questão. Retorna a referência "img:<id>". */
export async function enviarImagem(file) {
  const data = await imagemParaTexto(file, { max: DEMO ? 600 : 900, qualidade: 0.78 });
  if (DEMO) return data;
  const { fs, F } = await fb();
  const ref = await F.addDoc(F.collection(fs, "imagens"), { data, criado_em: F.serverTimestamp() });
  imgCache.set(ref.id, data);
  return `img:${ref.id}`;
}

// ============================================================
// MODO DEMONSTRAÇÃO
// ============================================================
const K = { hw: "demo_homeworks_v1", ent: "demo_entregas_v1", tent: "demo_tentativas_v1" };
const svg = (emoji, bg) => "data:image/svg+xml;utf8," + encodeURIComponent(
  `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 200 150'><rect width='200' height='150' fill='${bg}'/><text x='100' y='98' font-size='70' text-anchor='middle'>${emoji}</text></svg>`);

function demoSeed() {
  const mk = (tipo, enunciado, fonte) => {
    const q = { id: uuid(), tipo, enunciado, fonte };
    return { ...q, ...compilar(q) };
  };
  return [{
    id: uuid(), titulo: "My Daily Routine", nivel: "Básico", conteudo: "Unit 4 – Daily Routine",
    instrucoes: "Read each question carefully. Good luck!", publicado: true,
    atualizado_em: new Date().toISOString(),
    questoes: [
      mk("multipla", "What time do you usually wake up?", { opcoes: ["At night", "At 7 a.m.", "Yesterday"], correta: 1 }),
      mk("completar", "", { texto: "I [wake up] at 7 and I [brush] my teeth. I [don't|do not] drink coffee." }),
      mk("figura", "Which picture shows breakfast?", { imagens: [{ url: svg("🍳", "#f6e5e1"), legenda: "" }, { url: svg("🌙", "#ece7e0"), legenda: "" }, { url: svg("🚌", "#f6e5e1"), legenda: "" }], correta: 0 }),
      mk("associar", "Match the verbs with the activities.", { pares: [{ a: "take", b: "a shower" }, { a: "have", b: "breakfast" }, { a: "go", b: "to work" }] }),
      mk("vf", "We use “at” before times: at 7 o’clock.", { valor: true }),
      mk("ordenar", "Put the words in order.", { frase: "She goes to school by bus" }),
      mk("escrita", "Describe your morning routine in 3 sentences.", {}),
    ],
  }, {
    id: uuid(), titulo: "Present Simple – Practice", nivel: "Iniciante", conteudo: "Unit 2 – Present Simple",
    instrucoes: "", publicado: false, atualizado_em: new Date(Date.now() - 864e5).toISOString(),
    questoes: [mk("multipla", "He ___ English.", { opcoes: ["speak", "speaks", "speaking"], correta: 1 })],
  }];
}
const demoGet = () => { try { return JSON.parse(store.get(K.hw)) || null; } catch { return null; } };
const demoAll = () => { let l = demoGet(); if (!l) { l = demoSeed(); demoSave(l); } return l; };
const demoSave = (l) => store.set(K.hw, JSON.stringify(l));
const demoEnt = () => { try { return JSON.parse(store.get(K.ent)) || []; } catch { return []; } };
const pub = (q) => ({ id: q.id, tipo: q.tipo, enunciado: q.enunciado, dados: q.dados });
const resumo = (h) => ({ id: h.id, titulo: h.titulo, nivel: h.nivel, conteudo: h.conteudo, instrucoes: h.instrucoes, audio: h.audio || null, transcricao: h.transcricao || "", listening: midiaListening(h),
  publicado: h.publicado, atualizado_em: h.atualizado_em, total: h.questoes.length });

// ============================================================
// API
// ============================================================

// O Firestore não aceita "lista dentro de lista" (ex.: lacunas com várias
// respostas aceitas). Por isso cada gabarito é guardado como texto (JSON).
const gabParaBanco = (g) => JSON.stringify(g || {});
export const gabDoBanco = (v) => { if (typeof v !== "string") return v || {}; try { return JSON.parse(v); } catch { return {}; } };

const meta = (id, h) => ({
  id, titulo: h.titulo, nivel: h.nivel, conteudo: h.conteudo, instrucoes: h.instrucoes || "",
  audio: h.audio || null, transcricao: h.transcricao || "", listening: midiaListening(h),
  publicado: !!h.publicado, atualizado_em: iso(h.atualizado_em) || new Date(0).toISOString(),
  total: h.total ?? (h.questoes || []).length,
});

/** Professora: todos os homeworks (resumo). */
export async function listarTodos() {
  if (DEMO) return demoAll().map(resumo).sort((a, b) => b.atualizado_em.localeCompare(a.atualizado_em));
  const l = await listaComCopia("homeworks", (d) => meta(d.id, d.data())); // só o resumo fica no aparelho (sem as questões)
  return l.sort((a, b) => b.atualizado_em.localeCompare(a.atualizado_em));
}

/** Professora: homework completo, com gabarito (para editar). */
export async function carregarParaEditar(id) {
  if (DEMO) {
    const h = demoAll().find((x) => x.id === id);
    if (!h) throw new Error("Homework não encontrado.");
    return structuredClone(h);
  }
  const { fs, F } = await fb();
  const [h, g] = await Promise.all([F.getDoc(F.doc(fs, "homeworks", id)), F.getDoc(F.doc(fs, "gabaritos", id))]);
  if (!h.exists()) throw new Error("Homework não encontrado.");
  const resp = g.exists() ? g.data().respostas || {} : {};
  const questoes = (h.data().questoes || []).map((q) => ({ ...q, gabarito: gabDoBanco(resp[q.id]) }));
  await carregarImagens(questoes);
  return { ...meta(id, h.data()), questoes };
}

/** Professora: salva homework + questões (já compiladas). Retorna o id. */
export async function salvar(hw, questoes) {
  if (DEMO) {
    const l = demoAll();
    const id = hw.id || uuid();
    const qs = questoes.map((q) => ({ ...q, id: q.id || uuid() }));
    const novo = { ...hw, id, questoes: qs, atualizado_em: new Date().toISOString() };
    const i = l.findIndex((x) => x.id === id);
    if (i >= 0) l[i] = novo; else l.unshift(novo);
    demoSave(l);
    return id;
  }
  const { fs, F } = await fb();
  const ref = hw.id ? F.doc(fs, "homeworks", hw.id) : F.doc(F.collection(fs, "homeworks"));
  const qs = questoes.map((q) => ({ ...q, id: q.id || uuid() }));
  const batch = F.writeBatch(fs);
  batch.set(ref, {
    titulo: hw.titulo, nivel: hw.nivel, conteudo: hw.conteudo, instrucoes: hw.instrucoes || "",
    ...(hw.audio ? { audio: hw.audio, transcricao: hw.transcricao || "" } : {}),
    publicado: !!hw.publicado, total: qs.length, atualizado_em: F.serverTimestamp(),
    questoes: qs.map(({ id, tipo, enunciado, dados }) => ({ id, tipo, enunciado: enunciado || "", dados: dados || {} })),
  });
  batch.set(F.doc(fs, "gabaritos", ref.id), {
    respostas: Object.fromEntries(qs.map((q) => [q.id, gabParaBanco(q.gabarito)])),
  });
  await batch.commit();
  return ref.id;
}

export async function publicar(id, publicado) {
  if (DEMO) {
    const l = demoAll();
    const h = l.find((x) => x.id === id);
    if (h) { h.publicado = publicado; h.atualizado_em = new Date().toISOString(); }
    return demoSave(l);
  }
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "homeworks", id), { publicado, atualizado_em: F.serverTimestamp() });
}

export async function excluir(id) {
  if (DEMO) return demoSave(demoAll().filter((x) => x.id !== id));
  const { fs, F } = await fb();
  const batch = F.writeBatch(fs);
  batch.delete(F.doc(fs, "homeworks", id));
  batch.delete(F.doc(fs, "gabaritos", id));
  await batch.commit();
  await tirarDaCopia("homeworks", id);
}

/** Professora: cópia em rascunho. */
export async function duplicar(id) {
  const h = await carregarParaEditar(id);
  return salvar(
    { titulo: `${h.titulo} (cópia)`, nivel: h.nivel, conteudo: h.conteudo, instrucoes: h.instrucoes, audio: h.audio, transcricao: h.transcricao, publicado: false },
    h.questoes.map(({ tipo, enunciado, dados, gabarito }) => ({ id: uuid(), tipo, enunciado, dados, gabarito }))
  );
}

// ---------- Aluno ----------

const resultadoId = (hw, uid) => `${hw}_${uid}`;
const entregaResumo = (r) => r && {
  nota: r.nota ?? null, pendente_correcao: !!r.pendente_correcao, nota_professora: r.nota_professora ?? null,
  comentario: r.comentario || "", enviado_em: iso(r.enviado_em),
};

/** Aluno: homeworks publicados liberados para o nível dele + minhas últimas notas. */
export async function listarPublicados(nivelAluno) {
  const permitidos = niveisPermitidos(nivelAluno);
  if (DEMO) {
    const ent = demoEnt();
    return demoAll().filter((h) => h.publicado && permitidos.includes(h.nivel))
      .map((h) => ({ ...resumo(h), entrega: ent.find((e) => e.homework_id === h.id) || null }));
  }
  const { auth, fs, F } = await fb();
  const uid = auth.currentUser.uid;
  const col = F.collection(fs, "homeworks");
  const pub = F.where("publicado", "==", true);
  // com nível definido: uma busca por nível liberado (as regras do banco conferem cada uma)
  const buscas = permitidos.length < NIVEIS.length
    ? permitidos.map((n) => F.getDocs(F.query(col, pub, F.where("nivel", "==", n))))
    : [F.getDocs(F.query(col, pub))];
  const [rs, ...partes] = await Promise.all([
    F.getDocs(F.query(F.collection(fs, "resultados"), F.where("aluno", "==", uid))),
    ...buscas,
  ]);
  const last = Object.fromEntries(rs.docs.map((d) => [d.data().hw, entregaResumo(d.data())]));
  return partes.flatMap((h) => h.docs).map((d) => ({ ...meta(d.id, d.data()), entrega: last[d.id] || null }))
    .sort((a, b) => a.conteudo.localeCompare(b.conteudo) || a.titulo.localeCompare(b.titulo));
}

/** Aluno: um homework para fazer (sem gabarito). */
export async function carregarParaFazer(id) {
  if (DEMO) {
    const h = demoAll().find((x) => x.id === id && x.publicado);
    if (!h) throw new Error("Homework indisponível.");
    return { ...resumo(h), questoes: h.questoes.map(pub), entrega: demoEnt().find((e) => e.homework_id === id) || null };
  }
  const { auth, fs, F } = await fb();
  const [h, r] = await Promise.all([
    F.getDoc(F.doc(fs, "homeworks", id)),
    // a última nota é só informativa: se falhar, o homework abre do mesmo jeito
    F.getDoc(F.doc(fs, "resultados", resultadoId(id, auth.currentUser.uid))).catch(() => null),
  ]);
  if (!h.exists() || !h.data().publicado) throw new Error("Homework indisponível.");
  const questoes = h.data().questoes || [];
  await carregarImagens(questoes);
  // último envio completo (respostas + o que acertou), para "Fazer de novo" manter o que já está certo
  let ultima = null;
  if (r?.exists() && r.data().entrega) {
    try {
      const e = await F.getDoc(F.doc(fs, "entregas", r.data().entrega));
      if (e.exists()) ultima = { respostas: e.data().respostas || {}, detalhes: e.data().detalhes || [], correcao: e.data().correcao || null, enviado_em: iso(e.data().enviado_em) };
    } catch { /* sem o último envio, abre em branco */ }
  }
  // o último envio ainda não foi corrigido: mostra a correção mais recente que a teacher fez neste homework
  if (ultima && !ultima.correcao) {
    try {
      const q = await F.getDocs(F.query(F.collection(fs, "entregas"), F.where("aluno", "==", auth.currentUser.uid), F.where("hw", "==", id)));
      const c = q.docs.map((d) => d.data()).filter((x) => x.correcao && Object.keys(x.correcao).length)
        .sort((a, b) => String(iso(b.enviado_em)).localeCompare(String(iso(a.enviado_em))))[0];
      if (c) ultima.anterior = { correcao: c.correcao, respostas: c.respostas || {}, comentario: c.comentario || "", nota_professora: c.nota_professora ?? null, enviado_em: iso(c.enviado_em) };
    } catch { /* sem a correção anterior */ }
  }
  return { ...meta(id, h.data()), questoes: resolverImagens(questoes), entrega: r?.exists() ? entregaResumo(r.data()) : null, ultima };
}

// ---------- Rascunho: respostas salvas enquanto o aluno faz (vale em qualquer aparelho) ----------
const rascunhoId = (hw, uid) => `${hw}_${uid}`;
const KR = (hw) => `ispeak_rascunho_${hw}`;
export async function lerRascunho(hw) {
  let local = null;
  try { local = JSON.parse(localStorage.getItem(KR(hw))); } catch {}
  if (DEMO) return local;
  try {
    const { auth, fs, F } = await fb();
    const d = await F.getDoc(F.doc(fs, "rascunhos", rascunhoId(hw, auth.currentUser.uid)));
    const nuvem = d.exists() ? { respostas: JSON.parse(d.data().respostas || "{}"), em: iso(d.data().atualizado_em) || "" } : null;
    // fica com o mais recente
    if (local && (!nuvem || String(local.em) > String(nuvem.em))) return local;
    return nuvem;
  } catch { return local; }
}
export async function salvarRascunho(hw, respostas) {
  const item = { respostas, em: new Date().toISOString() };
  try { localStorage.setItem(KR(hw), JSON.stringify(item)); } catch {}
  if (DEMO) return;
  const { auth, fs, F } = await fb();
  const uid = auth.currentUser.uid;
  await F.setDoc(F.doc(fs, "rascunhos", rascunhoId(hw, uid)), { hw, aluno: uid, respostas: JSON.stringify(respostas), atualizado_em: F.serverTimestamp() });
}
export async function apagarRascunho(hw) {
  try { localStorage.removeItem(KR(hw)); } catch {}
  if (DEMO) return;
  try { const { auth, fs, F } = await fb(); await F.deleteDoc(F.doc(fs, "rascunhos", rascunhoId(hw, auth.currentUser.uid))); } catch {}
}

/** Aluno: envia respostas. Depois do envio o gabarito é liberado e a nota é calculada. */
export async function enviarRespostas(id, respostas) {
  if (DEMO) {
    const h = demoAll().find((x) => x.id === id);
    const res = corrigirLocal(h.questoes, respostas);
    const tent = (() => { try { return JSON.parse(store.get(K.tent)) || []; } catch { return []; } })();
    tent.unshift({ id: uuid(), hw: id, aluno: "demo-aluno", respostas, nota: res.nota, pendente_correcao: res.pendente,
      detalhes: res.detalhes.map(({ id: q, pontos }) => ({ id: q, pontos })), enviado_em: new Date().toISOString() });
    store.set(K.tent, JSON.stringify(tent));
    const ent = demoEnt().filter((e) => e.homework_id !== id);
    ent.unshift({ homework_id: id, nota: res.nota, pendente_correcao: res.pendente, enviado_em: new Date().toISOString() });
    store.set(K.ent, JSON.stringify(ent));
    return res;
  }
  const { auth, fs, F } = await fb();
  const uid = auth.currentUser.uid;
  const entRef = F.doc(F.collection(fs, "entregas"));
  const resRef = F.doc(fs, "resultados", resultadoId(id, uid));

  // 1. guarda as respostas (isso libera o gabarito para este aluno)
  const b1 = F.writeBatch(fs);
  b1.set(entRef, { hw: id, aluno: uid, respostas, nota: null, pendente_correcao: null, detalhes: null, enviado_em: F.serverTimestamp() });
  b1.set(resRef, { hw: id, aluno: uid, entrega: entRef.id, nota: null, pendente_correcao: null, enviado_em: F.serverTimestamp() }, { merge: true });
  await b1.commit();

  // 2. corrige com o gabarito
  const [h, g] = await Promise.all([F.getDoc(F.doc(fs, "homeworks", id)), F.getDoc(F.doc(fs, "gabaritos", id))]);
  const resp = g.data().respostas || {};
  const questoes = (h.data().questoes || []).map((q) => ({ ...q, gabarito: gabDoBanco(resp[q.id]) }));
  const res = corrigirLocal(questoes, respostas);

  // 3. grava a nota
  const b2 = F.writeBatch(fs);
  // na entrega fica só a pontuação de cada questão (o gabarito já está em gabaritos/)
  b2.update(entRef, { nota: res.nota, pendente_correcao: res.pendente, detalhes: res.detalhes.map(({ id, pontos }) => ({ id, pontos })) });
  b2.update(resRef, { nota: res.nota, pendente_correcao: res.pendente });
  await b2.commit();
  await carregarImagens(res.detalhes);
  return resolverImagens(res);
}

// usado pela área "Meus Alunos" no modo demonstração
export const demo = {
  homeworks: () => demoAll(),
  tentativas: () => { try { return JSON.parse(store.get(K.tent)) || []; } catch { return []; } },
};

// ---------- Correção da professora (respostas escritas) ----------
/** Valor de cada avaliação da professora numa questão escrita. */
export const AVALIACAO = { certo: 1, parcial: 0.5, errado: 0 };

/** Valor (0 a 1) de uma questão escrita corrigida: a nota que a professora deu (0 a 10) ou a avaliação. */
export function pontosDaCorrecao(c) {
  const n = Number(c?.p);
  if (c?.p !== undefined && c?.p !== null && c?.p !== "" && Number.isFinite(n)) return Math.min(10, Math.max(0, n)) / 10;
  return AVALIACAO[c?.r] ?? 0;
}

/** Nota final: questões automáticas + escritas avaliadas pela professora (0 a 10, uma casa). */
export function notaComCorrecao(detalhes, correcao) {
  let soma = 0, total = 0;
  for (const d of detalhes || []) {
    if (d.pontos === null || d.pontos === undefined) {
      const c = correcao?.[d.id];
      if (c && c.r in AVALIACAO) { soma += pontosDaCorrecao(c); total++; }
    } else { soma += Number(d.pontos) || 0; total++; }
  }
  return total ? Math.round((soma / total) * 100) / 10 : null;
}

/** Aluno: homeworks corrigidos pela teacher (para o sininho). */
export async function minhasCorrecoes() {
  if (DEMO) return [];
  const { auth, fs, F } = await fb();
  const uid = auth.currentUser?.uid;
  if (!uid) return [];
  const snap = await F.getDocs(F.query(F.collection(fs, "entregas"), F.where("aluno", "==", uid)));
  // só homework com resposta escrita que a teacher corrigiu (a correção automática não avisa)
  const escritas = (e) => (e.detalhes || []).filter((x) => x.pontos === null || x.pontos === undefined).map((x) => x.id);
  const todas = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .filter((e) => e.pendente_correcao === true && e.correcao && escritas(e).some((q) => e.correcao[q]?.r));
  // um aviso por homework: o da correção mais recente
  const porHw = {};
  for (const e of todas) {
    const t = iso(e.visto_em) || iso(e.enviado_em) || "";
    if (!porHw[e.hw] || t > porHw[e.hw].t) porHw[e.hw] = { e, t };
  }
  const feitas = Object.values(porHw).map((x) => x.e);
  const titulos = {};
  await Promise.all([...new Set(feitas.map((e) => e.hw))].map(async (h) => {
    try { const d = await F.getDoc(F.doc(fs, "homeworks", h)); titulos[h] = d.exists() ? d.data().titulo : null; } catch { titulos[h] = null; }
  }));
  return feitas.filter((e) => titulos[e.hw]).map((e) => ({
    id: e.id, hw: e.hw, titulo: titulos[e.hw], nota: e.nota_professora ?? e.nota ?? null,
    publicado_em: iso(e.visto_em) || iso(e.enviado_em),
  }));
}

/** Professora: um envio completo (respostas, detalhes, correção) + o homework com as questões. */
export async function carregarEntrega(id) {
  const { fs, F } = await fb();
  const e = await F.getDoc(F.doc(fs, "entregas", id));
  if (!e.exists()) throw new Error("Envio não encontrado.");
  const ent = { id: e.id, ...e.data(), enviado_em: iso(e.data().enviado_em) };
  const hw = await carregarParaEditar(ent.hw);
  return { entrega: ent, homework: hw };
}

/** Professora: grava a correção das respostas escritas; vira a nota do aluno e some das pendências. */
export async function salvarCorrecao(entrega, correcao, comentario) {
  const nota = notaComCorrecao(entrega.detalhes, correcao);
  const { fs, F } = await fb();
  const b = F.writeBatch(fs);
  b.update(F.doc(fs, "entregas", entrega.id), { correcao, nota_professora: nota, comentario: comentario || "", visto: true, visto_em: F.serverTimestamp() });
  // o resumo do aluno (última nota daquele homework) só muda se este for o último envio
  const resId = resultadoId(entrega.hw, entrega.aluno);
  const r = await F.getDoc(F.doc(fs, "resultados", resId)).catch(() => null);
  if (r?.exists() && r.data().entrega === entrega.id) b.update(F.doc(fs, "resultados", resId), { nota_professora: nota, comentario: comentario || "", pendente_correcao: false });
  await b.commit();
  return nota;
}
