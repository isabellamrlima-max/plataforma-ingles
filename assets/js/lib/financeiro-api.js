// ============================================================
// FINANCEIRO — pacotes de aulas de cada aluno.
// Coleção pacotes/<id>: { aluno, aulas, valor, inicio "AAAA-MM-DD", pago, pago_em, obs }
//
// O consumo NÃO é gravado: é calculado a partir da Agenda. Cada aula marcada
// como "dada" ou "falta" gasta 1 aula, na ordem das datas, do pacote mais antigo
// que ainda tem saldo. Assim, desfazer uma aula dada devolve a aula ao pacote.
// Aulas além de todos os pacotes ficam como "sem pacote" (o aluno está devendo).
// ============================================================
import { DEMO, store } from "./core.js";
import { fb, iso } from "./firebase.js";
import { minhaAgenda, aulasConsumidas, CONSOME, hojeTexto } from "./agenda-api.js";
import { planosDosAlunos, listarMensalidades, meuPlano, mensalidadesDoAluno, situacaoMensal } from "./mensal-api.js";

export const PACOTES_SUGERIDOS = [4, 8, 12];
export const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// ---------- Modo demonstração ----------
const KEY = "demo_pacotes_v1";
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36));
const demoSeed = () => [{ id: "p1", aluno: "demo-aluno", aulas: 8, valor: 480, inicio: hojeTexto().slice(0, 8) + "01", pago: true, pago_em: null, obs: "", criado_em: "2026-12-01T12:00:00Z" }];
const demoList = () => { try { return JSON.parse(store.get(KEY)) || demoSeed(); } catch { return demoSeed(); } };
const demoSave = (l) => store.set(KEY, JSON.stringify(l));

const daBase = (d) => {
  const a = d.data();
  return { id: d.id, aluno: a.aluno, aulas: a.aulas, valor: a.valor || 0, inicio: a.inicio, pago: !!a.pago, pago_em: iso(a.pago_em), aviso_pagamento: iso(a.aviso_pagamento), obs: a.obs || "", criado_em: iso(a.criado_em) || "" };
};
const ordemPacote = (a, b) => a.inicio.localeCompare(b.inicio) || String(a.criado_em).localeCompare(String(b.criado_em));
const ordemAula = (a, b) => a.data.localeCompare(b.data) || a.hora.localeCompare(b.hora);

// ---------- Leitura ----------
export async function listarPacotes() {
  if (DEMO) return demoList().sort(ordemPacote);
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.collection(fs, "pacotes"));
  return snap.docs.map(daBase).sort(ordemPacote);
}

export async function pacotesDoAluno(uid) {
  if (DEMO) return demoList().filter((p) => p.aluno === uid).sort(ordemPacote);
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.query(F.collection(fs, "pacotes"), F.where("aluno", "==", uid)));
  return snap.docs.map(daBase).sort(ordemPacote);
}

// ---------- Escrita (professora) ----------
export async function salvarPacote({ id, aluno, aulas, valor, inicio, pago, obs }) {
  const dados = { aluno, aulas: Math.round(Number(aulas)), valor: Math.round(Number(valor) * 100) / 100, inicio, pago: !!pago, obs: (obs || "").trim() };
  if (DEMO) {
    const l = demoList();
    const i = l.findIndex((x) => x.id === id);
    if (i >= 0) l[i] = { ...l[i], ...dados, pago_em: dados.pago ? l[i].pago_em || new Date().toISOString() : null };
    else l.push({ id: uuid(), ...dados, pago_em: dados.pago ? new Date().toISOString() : null, criado_em: new Date().toISOString() });
    return demoSave(l);
  }
  const { fs, F } = await fb();
  if (id) {
    const antes = (await F.getDoc(F.doc(fs, "pacotes", id))).data();
    await F.updateDoc(F.doc(fs, "pacotes", id), {
      ...dados,
      pago_em: dados.pago ? antes?.pago_em || F.serverTimestamp() : null,
      atualizado_em: F.serverTimestamp(),
    });
  } else {
    await F.addDoc(F.collection(fs, "pacotes"), {
      ...dados, pago_em: dados.pago ? F.serverTimestamp() : null, criado_em: F.serverTimestamp(), atualizado_em: F.serverTimestamp(),
    });
  }
}

export async function marcarPago(id, pago = true) {
  if (DEMO) {
    const l = demoList();
    const p = l.find((x) => x.id === id);
    if (p) Object.assign(p, { pago, pago_em: pago ? new Date().toISOString() : null }, pago ? {} : { aviso_pagamento: null });
    return demoSave(l);
  }
  const { fs, F } = await fb();
  const ch = { pago, pago_em: pago ? F.serverTimestamp() : null, atualizado_em: F.serverTimestamp() };
  if (!pago) ch.aviso_pagamento = null;
  await F.updateDoc(F.doc(fs, "pacotes", id), ch);
}

/** Aluno: avisa que pagou (Pix). A professora confere e confirma. */
export async function informarPagamento(id) {
  if (DEMO) {
    const l = demoList();
    const p = l.find((x) => x.id === id);
    if (p) p.aviso_pagamento = new Date().toISOString();
    return demoSave(l);
  }
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "pacotes", id), { aviso_pagamento: F.serverTimestamp() });
}

export async function excluirPacote(id) {
  if (DEMO) return demoSave(demoList().filter((x) => x.id !== id));
  const { fs, F } = await fb();
  await F.deleteDoc(F.doc(fs, "pacotes", id));
}

// ---------- Cálculo ----------
/**
 * Distribui as aulas consumidas de UM aluno pelos pacotes dele.
 * Devolve { pacotes:[{...p, usadas, restantes, consumidas:[]}], atual, semPacote:[], pendente, situacao }
 * situacao: "sem" (nunca teve pacote) | "ativo" | "acabou" (usou tudo) | "devendo" (aulas além do pacote)
 */
export function distribuir(pacotes, aulas) {
  const ps = [...pacotes].sort(ordemPacote).map((p) => ({ ...p, usadas: 0, restantes: p.aulas, consumidas: [] }));
  const semPacote = [];
  let i = 0;
  for (const a of [...aulas].filter((x) => CONSOME.includes(x.status)).sort(ordemAula)) {
    while (i < ps.length && ps[i].usadas >= ps[i].aulas) i++;
    if (i < ps.length) { ps[i].consumidas.push(a); ps[i].usadas++; ps[i].restantes--; }
    else semPacote.push(a);
  }
  const atual = ps.find((p) => p.restantes > 0) || ps[ps.length - 1] || null;
  const naoPagos = ps.filter((p) => !p.pago);
  const situacao = semPacote.length ? "devendo" : !ps.length ? "sem" : atual.restantes > 0 ? "ativo" : "acabou";
  return {
    pacotes: ps,
    atual,
    semPacote,
    naoPagos,
    aReceber: naoPagos.reduce((s, p) => s + p.valor, 0),
    // aluno avisou que pagou e espera a confirmação da professora
    emAnalise: naoPagos.filter((p) => p.aviso_pagamento),
    pendente: naoPagos.length > 0 || semPacote.length > 0,
    situacao,
  };
}

/** Professora: resumo de todos os alunos, { uid: resumo } */
export async function resumoGeral() {
  const [pacotes, aulas, planos, mensalidades] = await Promise.all([
    listarPacotes(), aulasConsumidas(), planosDosAlunos().catch(() => ({})), listarMensalidades().catch(() => []),
  ]);
  const ext = (u) => String(u).startsWith("ext_"); // aluno sem app: sem pacote nem cobrança
  const uids = new Set([...pacotes.map((p) => p.aluno), ...aulas.flatMap((a) => a.alunos), ...Object.keys(planos)].filter((u) => !ext(u)));
  const out = {};
  for (const uid of uids) {
    const pl = planos[uid]?.plano;
    const minhas = aulas.filter((a) => a.alunos.includes(uid));
    // aluno mensal: paga por mês, as aulas não descontam de pacote
    out[uid] = pl?.cobranca === "mensal"
      ? { ...situacaoMensal(pl, mensalidades.filter((m) => m.aluno === uid), minhas), conviteId: planos[uid].conviteId }
      : { ...distribuir(pacotes.filter((p) => p.aluno === uid), minhas), conviteId: planos[uid]?.conviteId || null };
  }
  return { porAluno: out, pacotes, planos, mensalidades };
}

/**
 * Professora: dos alunos informados, quem NÃO tem aula disponível no pacote
 * (sem pacote, pacote acabado ou já com aulas além do pacote). Devolve os uids.
 */
export async function alunosSemPacote(uids) {
  uids = (uids || []).filter((u) => !String(u).startsWith("ext_")); // aluno sem app não tem pacote
  if (!uids.length) return [];
  const { porAluno } = await resumoGeral();
  return uids.filter((uid) => {
    const r = porAluno[uid];
    if (r?.mensal) return false; // mensal não depende de pacote
    return !r || !r.atual || r.atual.restantes < 1 || r.semPacote.length > 0;
  });
}

/**
 * Professora: dos alunos de uma aula da agenda, quem não tem pacote para ela.
 * Aula já dada/falta: precisa estar dentro de um pacote. Aula agendada: precisa de aula disponível.
 */
export async function alunosSemPacoteParaAula(aula) {
  if (!CONSOME.includes(aula.status)) return alunosSemPacote(aula.alunos);
  const { porAluno } = await resumoGeral();
  return aula.alunos.filter((uid) => !String(uid).startsWith("ext_")).filter((uid) => !porAluno[uid]?.mensal && (!porAluno[uid] || porAluno[uid].semPacote.some((x) => x.id === aula.id)));
}

/** Aluno: o próprio resumo. */
export async function meuResumo(uid) {
  const plano = await meuPlano(uid).catch(() => ({ cobranca: "pacote" }));
  if (plano.cobranca === "mensal") {
    const [mens, aulas] = await Promise.all([mensalidadesDoAluno(uid), minhaAgenda(uid, { todas: true })]);
    return situacaoMensal(plano, mens, aulas);
  }
  const [pacotes, aulas] = await Promise.all([pacotesDoAluno(uid), minhaAgenda(uid, { todas: true })]);
  return distribuir(pacotes, aulas);
}

// ---------- Aviso de pendência (topo de todas as páginas do aluno) ----------
/** Lembrete antes de virar pendência (ou null). Pacote na última aula / acabou; mensalidade a até 5 dias do vencimento. */
export function lembretePagamento(r, hoje = hojeTexto()) {
  if (!r) return null;
  if (r.mensal) {
    const a = r.aberta;
    if (!a || a.aviso_pagamento || a.vencido) return null;
    const dias = Math.round((new Date(a.venc + "T12:00") - new Date(hoje + "T12:00")) / 86400000);
    if (dias > 5) return null;
    return `<strong>Sua mensalidade vence ${dias === 0 ? "hoje" : dias === 1 ? "amanhã" : `em ${dias} dias`}.</strong> <a href="aluno-financeiro.html#pix">Pagar com Pix</a>`;
  }
  if (r.situacao === "acabou") return `<strong>Seu pacote de aulas acabou.</strong> <span>Fale com a teacher Isabella para renovar.</span>`;
  if (r.atual && r.atual.restantes === 1 && r.atual.aulas > 1) return `<strong>Seu pacote está na última aula.</strong> <span>Fale com a teacher Isabella para renovar.</span>`;
  return null;
}

export async function avisoPendencia(p) {
  try {
    const r = await meuResumo(p.id);
    document.querySelector(".pay-banner")?.remove();
    const bar = document.querySelector(".topbar");
    const colocar = (el) => (bar ? bar.after(el) : document.body.prepend(el));
    if (!r.pendente) {
      // lembretes gentis: pacote no fim ou mensalidade perto de vencer
      const lembrete = lembretePagamento(r);
      if (lembrete) {
        const el = document.createElement("div");
        el.className = "pay-banner is-soft";
        el.innerHTML = lembrete;
        colocar(el);
      }
      return r;
    }
    const el = document.createElement("div");
    const soAnalise = r.mensal ? r.atrasadas.every((x) => x.aviso_pagamento) : !r.semPacote.length && r.naoPagos.every((x) => x.aviso_pagamento);
    el.className = "pay-banner" + (soAnalise ? " is-waiting" : "");
    el.setAttribute("role", "alert");
    el.innerHTML = r.mensal && !soAnalise
      ? `<strong>Mensalidade em atraso.</strong> <span>Faça contato com a teacher Isabella.</span> <a href="aluno-financeiro.html">Pagar com Pix</a>`
      : soAnalise
      ? `<strong>Pagamento informado.</strong> <span>Aguardando a confirmação da teacher Isabella.</span>`
      : `<strong>Pagamento do pacote em pendência.</strong> <span>Faça contato com a teacher Isabella.</span> <a href="aluno-financeiro.html">${r.naoPagos.length ? "Pagar com Pix" : "Ver detalhes"}</a>`;
    // Abaixo da logo (no topo da tela o iPhone borra o texto, e fica agressivo demais)
    colocar(el);
    return r;
  } catch {
    return null;
  }
}
