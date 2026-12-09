// ============================================================
// ALUNO MENSAL — paga um valor fixo por mês, sem contar aulas.
//
// O plano de cobrança fica no convite (pré-cadastro), que a professora
// pode alterar a qualquer momento:
//   convites/<chave>: { ..., cobranca: "pacote"|"mensal", mensal_valor, mensal_dia (vencimento),
//                        mensal_aulas (aulas por mês), mensal_inicio "AAAA-MM", uid (depois do 1º acesso) }
// Cada mês pago fica em mensalidades/<uid>_<AAAA-MM>:
//   { aluno, mes "AAAA-MM", valor, pago, pago_em, aviso_pagamento }
// "Em dia": todos os meses cujo vencimento já passou estão pagos.
// ============================================================
import { DEMO, store } from "./core.js";
import { fb, iso } from "./firebase.js";
import { hojeTexto } from "./agenda-api.js";

const KEY = "demo_mensalidades_v1";
const demoList = () => { try { return JSON.parse(store.get(KEY)) || []; } catch { return []; } };
const demoSave = (l) => store.set(KEY, JSON.stringify(l));

const pad = (n) => String(n).padStart(2, "0");
export const mesAtual = () => hojeTexto().slice(0, 7);
export const somarMes = (m, n) => { const [y, mm] = m.split("-").map(Number); const d = new Date(y, mm - 1 + n, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
const ultimoDia = (m) => { const [y, mm] = m.split("-").map(Number); return new Date(y, mm, 0).getDate(); };
/** Data de vencimento de um mês ("AAAA-MM-DD"); dia 31 vira o último dia em meses menores. */
export const vencimento = (m, dia) => `${m}-${pad(Math.min(Number(dia) || 10, ultimoDia(m)))}`;
export const nomeMes = (m) => { const [y, mm] = m.split("-").map(Number); return new Date(y, mm - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); };
export const nomeMesCurto = (m) => { const [y, mm] = m.split("-").map(Number); return new Date(y, mm - 1, 1).toLocaleDateString("pt-BR", { month: "short" }).replace(".", ""); };

/** Plano a partir do convite (sem plano = por pacote, como sempre foi). */
export function planoDe(c) {
  if (!c || c.cobranca !== "mensal") return { cobranca: "pacote" };
  return {
    cobranca: "mensal",
    valor: Number(c.mensal_valor) || 0,
    dia: Number(c.mensal_dia) || 10,
    aulas: Number(c.mensal_aulas) || 4,
    inicio: c.mensal_inicio || mesAtual(),
  };
}
/** Campos do plano para gravar no convite. */
export function camposPlano(pl) {
  if (pl.cobranca !== "mensal") return { cobranca: "pacote", mensal_valor: null, mensal_dia: null, mensal_aulas: null, mensal_inicio: null };
  return {
    cobranca: "mensal",
    mensal_valor: Math.round(Number(pl.valor) * 100) / 100,
    mensal_dia: Math.min(Math.max(Math.round(Number(pl.dia)) || 10, 1), 31),
    mensal_aulas: Math.min(Math.max(Math.round(Number(pl.aulas)) || 4, 1), 60),
    mensal_inicio: pl.inicio || mesAtual(),
  };
}

// ---------- Plano ----------
export async function salvarPlano(conviteId, pl) {
  const campos = camposPlano(pl);
  if (DEMO) return;
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "convites", conviteId), campos);
}

/** Professora: { uid: { conviteId, plano } } de todos os alunos que já entraram. */
export async function planosDosAlunos() {
  if (DEMO) return {};
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.query(F.collection(fs, "convites"), F.where("papel", "==", "aluno")));
  const r = {};
  snap.docs.forEach((d) => { const c = d.data(); if (c.uid) r[c.uid] = { conviteId: d.id, plano: planoDe(c), email: c.email }; });
  return r;
}

/** Aluno: o próprio plano (lido do convite que ele usou). */
export async function meuPlano(uid) {
  if (DEMO) return { cobranca: "pacote" };
  const { fs, F } = await fb();
  const perfil = await F.getDoc(F.doc(fs, "perfis", uid));
  const chave = perfil.exists() ? perfil.data().convite : null;
  if (!chave) return { cobranca: "pacote" };
  const c = await F.getDoc(F.doc(fs, "convites", chave));
  return planoDe(c.exists() ? c.data() : null);
}

// ---------- Mensalidades ----------
const daBase = (d) => { const a = d.data(); return { id: d.id, aluno: a.aluno, mes: a.mes, valor: a.valor || 0, pago: !!a.pago, pago_em: iso(a.pago_em), aviso_pagamento: iso(a.aviso_pagamento) }; };
export async function listarMensalidades() {
  if (DEMO) return demoList();
  const { fs, F } = await fb();
  return (await F.getDocs(F.collection(fs, "mensalidades"))).docs.map(daBase);
}
export async function mensalidadesDoAluno(uid) {
  if (DEMO) return demoList().filter((x) => x.aluno === uid);
  const { fs, F } = await fb();
  return (await F.getDocs(F.query(F.collection(fs, "mensalidades"), F.where("aluno", "==", uid)))).docs.map(daBase);
}
/** Professora: marca (ou desmarca) um mês como pago. */
export async function marcarMesPago(uid, mes, valor, pago = true) {
  if (DEMO) {
    const l = demoList().filter((x) => !(x.aluno === uid && x.mes === mes));
    l.push({ id: `${uid}_${mes}`, aluno: uid, mes, valor, pago, pago_em: pago ? new Date().toISOString() : null, aviso_pagamento: null });
    return demoSave(l);
  }
  const { fs, F } = await fb();
  await F.setDoc(F.doc(fs, "mensalidades", `${uid}_${mes}`), {
    aluno: uid, mes, valor: Number(valor) || 0, pago, pago_em: pago ? F.serverTimestamp() : null, aviso_pagamento: null,
  });
}
/** Aluno: avisa que pagou o mês por Pix. */
export async function informarMensalidade(uid, mes, valor) {
  if (DEMO) {
    const l = demoList().filter((x) => !(x.aluno === uid && x.mes === mes));
    l.push({ id: `${uid}_${mes}`, aluno: uid, mes, valor, pago: false, pago_em: null, aviso_pagamento: new Date().toISOString() });
    return demoSave(l);
  }
  const { fs, F } = await fb();
  await F.setDoc(F.doc(fs, "mensalidades", `${uid}_${mes}`), { aluno: uid, mes, valor: Number(valor) || 0, pago: false, aviso_pagamento: F.serverTimestamp() });
}

// ---------- Situação ----------
/**
 * Resumo de um aluno mensal: em dia ou em atraso, próximo vencimento e aulas do mês.
 * aulas = aulas dadas/faltas da agenda do aluno.
 */
export function situacaoMensal(plano, mensalidades, aulas, hoje = hojeTexto()) {
  const porMes = Object.fromEntries(mensalidades.map((m) => [m.mes, m]));
  const atual = hoje.slice(0, 7);
  const meses = [];
  for (let m = plano.inicio; m <= atual && meses.length < 120; m = somarMes(m, 1)) meses.push(m);
  const linhas = meses.map((m) => {
    const reg = porMes[m];
    const venc = vencimento(m, plano.dia);
    return { mes: m, venc, valor: reg?.valor || plano.valor, pago: !!reg?.pago, pago_em: reg?.pago_em || null,
      aviso_pagamento: reg?.pago ? null : reg?.aviso_pagamento || null, vencido: hoje > venc };
  });
  const atrasadas = linhas.filter((l) => l.vencido && !l.pago);
  // o mês a pagar agora: o atrasado mais antigo; senão o mês atual, se ainda não pago
  const aberta = atrasadas[0] || linhas.find((l) => l.mes === atual && !l.pago) || null;
  const proximo = aberta ? aberta.venc : vencimento(somarMes(atual, 1), plano.dia);
  const doMes = aulas.filter((a) => a.data.slice(0, 7) === atual && ["realizada", "falta"].includes(a.status)).length;
  const emAnalise = linhas.filter((l) => !l.pago && l.aviso_pagamento);
  return {
    mensal: true, plano, linhas: linhas.reverse(), atrasadas, aberta, proximo, aulasMes: doMes,
    emDia: !atrasadas.length,
    pendente: atrasadas.length > 0,
    aReceber: atrasadas.reduce((s, l) => s + l.valor, 0),
    emAnalise, naoPagos: [], semPacote: [], pacotes: [], atual: null,
    situacao: atrasadas.length ? "atraso" : "em_dia",
  };
}
