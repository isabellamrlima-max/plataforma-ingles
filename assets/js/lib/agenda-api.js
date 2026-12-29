// ============================================================
// AGENDA — aulas marcadas semana a semana (sem horário fixo).
// Coleção agenda/<id>: { data "AAAA-MM-DD", hora "HH:MM", duracao (min),
//   alunos [uid], local, obs, status "agendada"|"cancelada"|"realizada",
//   conteudo_id (aula registrada em Conteúdos, quando dada),
//   documentos [id] (só a ligação: o arquivo fica uma vez na biblioteca de Documentos) }
// A professora cria e altera; cada aluno só lê as aulas dele.
// ============================================================
import { DEMO, store } from "./core.js";
import { fb } from "./firebase.js";

export const STATUS = { agendada: "Agendada", cancelada: "Cancelada", realizada: "Dada", falta: "Falta" };
/** Status que gastam uma aula do pacote: dada, ou falta / aviso em cima da hora. */
export const CONSOME = ["realizada", "falta"];
export const DURACOES = [30, 45, 60, 90, 120];

// ---------- Datas (sempre no fuso do aparelho, sem hora) ----------
const pad = (n) => String(n).padStart(2, "0");
export const paraTexto = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const deTexto = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
export const hojeTexto = () => paraTexto(new Date());
export const somarDias = (s, n) => { const d = deTexto(s); d.setDate(d.getDate() + n); return paraTexto(d); };
/** Segunda-feira da semana de uma data. */
export const segundaDe = (s) => { const d = deTexto(s); return somarDias(s, -((d.getDay() + 6) % 7)); };
/** Fim da aula como "HH:MM". */
export const horaFim = (hora, min) => { const [h, m] = hora.split(":").map(Number); const t = h * 60 + m + Number(min || 0); return `${pad(Math.floor(t / 60) % 24)}:${pad(t % 60)}`; };
const ordenar = (l) => l.sort((a, b) => a.data.localeCompare(b.data) || a.hora.localeCompare(b.hora));

// ---------- Modo demonstração ----------
const KEY = "demo_agenda_v1";
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36));
const demoSeed = () => {
  const h = hojeTexto();
  return [
    { id: "g1", data: h, hora: "14:00", duracao: 60, alunos: ["demo-aluno"], local: "https://meet.google.com/", obs: "", status: "agendada", conteudo_id: null },
    { id: "g2", data: h, hora: "16:00", duracao: 60, alunos: ["demo-pedro"], local: "", obs: "", status: "agendada", conteudo_id: null },
    { id: "g3", data: somarDias(h, 2), hora: "19:00", duracao: 60, alunos: ["demo-aluno"], local: "", obs: "", status: "agendada", conteudo_id: null },
  ];
};
const demoList = () => { try { return JSON.parse(store.get(KEY)) || demoSeed(); } catch { return demoSeed(); } };
const demoSave = (l) => store.set(KEY, JSON.stringify(l));

const daBase = (d) => {
  const a = d.data();
  return { id: d.id, data: a.data, hora: a.hora, duracao: a.duracao || 60, alunos: a.alunos || [], local: a.local || "", obs: a.obs || "", tema: a.tema || "", status: a.status || "agendada", conteudo_id: a.conteudo_id || null, origem: a.origem || "agenda",
    confirmacoes: a.confirmacoes || {}, documentos: Array.isArray(a.documentos) ? a.documentos : [] };
};
const limparDocs = (l) => [...new Set((l || []).map(String).filter(Boolean))].slice(0, 10);
const limpar = ({ data, hora, duracao, alunos, local, obs, tema, status }) => ({
  data, hora, duracao: Number(duracao) || 60, alunos: [...new Set(alunos)], local: (local || "").trim(), obs: (obs || "").trim(),
  ...((tema || "").trim() ? { tema: tema.trim().slice(0, 200) } : {}), status: status || "agendada",
});

/** Professora: aulas entre duas datas (inclusive). */
/** A Agenda mudou: avisa o Google Agenda (vai na hora se a permissão estiver válida; senão fica pendente). */
const avisarGoogle = () => { import("./gcal.js").then((g) => g.agendaMudou()).catch(() => {}); };

export async function listarPeriodo(ini, fim) {
  if (DEMO) return ordenar(demoList().filter((a) => a.data >= ini && a.data <= fim));
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.query(F.collection(fs, "agenda"), F.where("data", ">=", ini), F.where("data", "<=", fim)));
  return ordenar(snap.docs.map(daBase));
}

export async function obterItem(id) {
  if (DEMO) return demoList().find((a) => a.id === id) || null;
  const { fs, F } = await fb();
  const d = await F.getDoc(F.doc(fs, "agenda", id));
  return d.exists() ? daBase(d) : null;
}

/** Mudou o dia ou o horário: "confirmada" e "preciso remarcar" eram do horário antigo e deixam de valer. */
const respostasDoNovoHorario = (antes, dados) =>
  antes && (antes.data !== dados.data || antes.hora !== dados.hora) && Object.keys(antes.confirmacoes || {}).length ? { confirmacoes: {} } : {};

/** Cria (sem id) ou altera uma aula da agenda. Devolve o id. */
async function _salvarItem(item) {
  const dados = limpar(item);
  if (DEMO) {
    const l = demoList();
    const i = l.findIndex((x) => x.id === item.id);
    const id = i >= 0 ? item.id : uuid();
    if (i >= 0) l[i] = { ...l[i], ...dados, ...respostasDoNovoHorario(l[i], dados), ...(item.tema !== undefined ? { tema: dados.tema || "" } : {}) };
    else l.push({ id, ...dados, conteudo_id: null, documentos: limparDocs(item.documentos) });
    demoSave(l);
    return id;
  }
  const { fs, F } = await fb();
  if (item.id) {
    // tema apagado no formulário: grava vazio (senão o antigo ficaria)
    const tema = item.tema !== undefined ? { tema: dados.tema || "" } : {};
    const ref = F.doc(fs, "agenda", item.id), antes = (await F.getDoc(ref)).data();
    await F.updateDoc(ref, { ...dados, ...tema, ...respostasDoNovoHorario(antes, dados), atualizado_em: F.serverTimestamp() });
    // aula remarcada: os Boards desta aula acompanham a nova data e hora
    try {
      const fl = await F.getDocs(F.query(F.collection(fs, "folhas"), F.where("aula", "==", item.id)));
      await Promise.all(fl.docs.filter((d) => d.data().data !== dados.data || d.data().hora !== dados.hora)
        .map((d) => F.updateDoc(d.ref, { data: dados.data, hora: dados.hora })));
    } catch { /* as Pendências também conferem pela Agenda */ }
    return item.id;
  }
  const docs = limparDocs(item.documentos);
  const ref = await F.addDoc(F.collection(fs, "agenda"), { ...dados, ...(docs.length ? { documentos: docs } : {}), conteudo_id: null, criado_em: F.serverTimestamp(), atualizado_em: F.serverTimestamp() });
  return ref.id;
}

/** Muda só o status (e, se for "dada", guarda qual registro de Conteúdos). */
async function _definirStatus(id, status, conteudo_id = null, obs = undefined) {
  if (DEMO) {
    const l = demoList();
    const a = l.find((x) => x.id === id);
    if (a) Object.assign(a, { status, conteudo_id: conteudo_id ?? a.conteudo_id ?? null }, obs !== undefined ? { obs } : {});
    return demoSave(l);
  }
  const { fs, F } = await fb();
  const ch = { status, atualizado_em: F.serverTimestamp() };
  if (conteudo_id) ch.conteudo_id = conteudo_id;
  if (obs !== undefined) ch.obs = String(obs).slice(0, 500);
  await F.updateDoc(F.doc(fs, "agenda", id), ch);
  // aula dada com tema adiantado: libera para o aluno
  if (status === "realizada") {
    try {
      const cid = conteudo_id || (await F.getDoc(F.doc(fs, "agenda", id))).data()?.conteudo_id;
      if (cid) await (await import("./aulas-api.js")).liberarPlanejamento(cid);
    } catch { /* segue: a teacher pode encerrar de novo */ }
  }
}

/**
 * Aula registrada direto em Conteúdos: entra na Agenda já como dada,
 * para descontar do pacote e aparecer nas aulas concluídas do aluno.
 */
async function _registrarDada({ data, hora, alunos, conteudo_id, duracao = 60 }) {
  const dados = { ...limpar({ data, hora, duracao, alunos, local: "", obs: "", status: "realizada" }), conteudo_id, origem: "conteudos" };
  if (DEMO) { const l = demoList(); const id = uuid(); l.push({ id, ...dados }); demoSave(l); return id; }
  const { fs, F } = await fb();
  const ref = await F.addDoc(F.collection(fs, "agenda"), { ...dados, criado_em: F.serverTimestamp(), atualizado_em: F.serverTimestamp() });
  return ref.id;
}

/** Aluno: confirma a aula ("confirmada") ou pede para remarcar ("remarcar"). Só mexe na própria resposta. */
export async function responderConfirmacao(id, uid, resposta) {
  if (DEMO) { const l = demoList(); const a = l.find((x) => x.id === id); if (a) a.confirmacoes = { ...(a.confirmacoes || {}), [uid]: resposta }; return demoSave(l); }
  const { fs, F } = await fb();
  const ref = F.doc(fs, "agenda", id);
  const atual = (await F.getDoc(ref)).data()?.confirmacoes || {};
  await F.updateDoc(ref, { confirmacoes: { ...atual, [uid]: resposta } });
}

/** Teacher: o pedido para remarcar já foi resolvido. Tira só esses pedidos; quem confirmou continua confirmado. */
export async function resolverPedido(id) {
  const semPedidos = (c) => Object.fromEntries(Object.entries(c || {}).filter(([, v]) => v !== "remarcar"));
  if (DEMO) { const l = demoList(); const a = l.find((x) => x.id === id); if (a) a.confirmacoes = semPedidos(a.confirmacoes); return demoSave(l); }
  const { fs, F } = await fb();
  const ref = F.doc(fs, "agenda", id);
  await F.updateDoc(ref, { confirmacoes: semPedidos((await F.getDoc(ref)).data()?.confirmacoes), atualizado_em: F.serverTimestamp() });
}

/** Troca os documentos ligados à aula (ids da biblioteca). As outras gravações da aula não mexem neles. */
export async function definirDocumentos(id, lista) {
  const documentos = limparDocs(lista);
  if (DEMO) { const l = demoList(); const a = l.find((x) => x.id === id); if (a) a.documentos = documentos; demoSave(l); return documentos; }
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "agenda", id), { documentos, atualizado_em: F.serverTimestamp() });
  return documentos;
}

/** Em quantas aulas um documento está (para avisar antes de excluir). */
export async function aulasComDocumento(idDoc) {
  if (DEMO) return demoList().filter((a) => a.documentos?.includes(idDoc)).length;
  const { fs, F } = await fb();
  return (await F.getDocs(F.query(F.collection(fs, "agenda"), F.where("documentos", "array-contains", idDoc)))).size;
}

/** Tira a ligação com o registro de Conteúdos (que foi excluído). */
export async function desligarConteudo(id) {
  if (DEMO) { const l = demoList(); const a = l.find((x) => x.id === id); if (a) a.conteudo_id = null; return demoSave(l); }
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "agenda", id), { conteudo_id: null, atualizado_em: F.serverTimestamp() });
}

async function _excluirItem(id) {
  if (DEMO) return demoSave(demoList().filter((x) => x.id !== id));
  const { fs, F } = await fb();
  await F.deleteDoc(F.doc(fs, "agenda", id));
}

/**
 * Copia as aulas (não canceladas) da semana anterior para a semana que começa em `segunda`.
 * Não duplica o que já existe no mesmo dia e horário. Devolve quantas foram criadas.
 */
async function _copiarSemanaAnterior(segunda) {
  const origem = await listarPeriodo(somarDias(segunda, -7), somarDias(segunda, -1));
  const destino = await listarPeriodo(segunda, somarDias(segunda, 6));
  const ja = new Set(destino.map((a) => `${a.data} ${a.hora} ${[...a.alunos].sort().join(",")}`));
  const novas = origem
    .filter((a) => a.status !== "cancelada")
    .map((a) => ({ ...a, id: null, data: somarDias(a.data, 7), status: "agendada" }))
    .filter((a) => !ja.has(`${a.data} ${a.hora} ${[...a.alunos].sort().join(",")}`));
  if (DEMO) {
    const l = demoList();
    novas.forEach((a) => l.push({ ...limpar(a), id: uuid(), conteudo_id: null }));
    demoSave(l);
    return novas.length;
  }
  if (!novas.length) return 0;
  const { fs, F } = await fb();
  const b = F.writeBatch(fs);
  novas.forEach((a) => b.set(F.doc(F.collection(fs, "agenda")), { ...limpar(a), conteudo_id: null, criado_em: F.serverTimestamp(), atualizado_em: F.serverTimestamp() }));
  await b.commit();
  return novas.length;
}

/** Aluno: as aulas dele de hoje em diante (inclui canceladas, para ele saber). Com {todas:true}, o histórico inteiro. */
export async function minhaAgenda(uid, { todas = false } = {}) {
  const hoje = hojeTexto();
  if (DEMO) return ordenar(demoList().filter((a) => a.alunos.includes(uid) && (todas || a.data >= hoje)));
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.query(F.collection(fs, "agenda"), F.where("alunos", "array-contains", uid)));
  return ordenar(snap.docs.map(daBase).filter((a) => todas || a.data >= hoje));
}

/** Professora: todas as aulas que já gastaram pacote (dadas e faltas). */
export async function aulasConsumidas() {
  if (DEMO) return ordenar(demoList().filter((a) => CONSOME.includes(a.status)));
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.query(F.collection(fs, "agenda"), F.where("status", "in", CONSOME)));
  return ordenar(snap.docs.map(daBase));
}

// ---------- Levar a aula para o calendário do celular / Google ----------
const carimbo = (data, hora) => `${data.replaceAll("-", "")}T${hora.replace(":", "")}00`;
const ehLink = (s) => /^https?:\/\//i.test(s || "");

export function linkGoogleAgenda(a, titulo = "Aula de inglês – ISpeak") {
  const u = new URL("https://calendar.google.com/calendar/render");
  u.searchParams.set("action", "TEMPLATE");
  u.searchParams.set("text", titulo);
  u.searchParams.set("dates", `${carimbo(a.data, a.hora)}/${carimbo(a.data, horaFim(a.hora, a.duracao))}`);
  u.searchParams.set("ctz", Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo");
  if (a.local) u.searchParams.set(ehLink(a.local) ? "details" : "location", a.local);
  return u.toString();
}

/** Arquivo .ics (Apple, Outlook, Android) com lembrete 30 min antes. */
export function arquivoIcs(a, titulo = "Aula de inglês – ISpeak") {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "America/Sao_Paulo";
  const esc = (s) => String(s).replace(/[\\,;]/g, (c) => "\\" + c).replace(/\n/g, "\\n");
  const linhas = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ISpeak//Agenda//PT",
    "BEGIN:VEVENT",
    `UID:${a.id}@ispeak`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`,
    `DTSTART;TZID=${tz}:${carimbo(a.data, a.hora)}`,
    `DTEND;TZID=${tz}:${carimbo(a.data, horaFim(a.hora, a.duracao))}`,
    `SUMMARY:${esc(titulo)}`,
    a.local ? `${ehLink(a.local) ? "URL" : "LOCATION"}:${esc(a.local)}` : "",
    "BEGIN:VALARM", "TRIGGER:-PT30M", "ACTION:DISPLAY", `DESCRIPTION:${esc(titulo)}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].filter(Boolean);
  return new Blob([linhas.join("\r\n")], { type: "text/calendar" });
}
export { ehLink };

export async function salvarItem(...args) { const r = await _salvarItem(...args); avisarGoogle(); return r; }
export async function definirStatus(...args) { const r = await _definirStatus(...args); avisarGoogle(); return r; }
export async function registrarDada(...args) { const r = await _registrarDada(...args); avisarGoogle(); return r; }
export async function excluirItem(...args) { const r = await _excluirItem(...args); avisarGoogle(); return r; }
export async function copiarSemanaAnterior(...args) { const r = await _copiarSemanaAnterior(...args); avisarGoogle(); return r; }

/** A aula já começou (ou já passou)? Antes disso não aparece "Encerrar" em destaque. */
export function jaComecou(a) {
  const d = new Date(), z = (n) => String(n).padStart(2, "0");
  const hoje = `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
  return a.data < hoje || (a.data === hoje && a.hora <= `${z(d.getHours())}:${z(d.getMinutes())}`);
}
