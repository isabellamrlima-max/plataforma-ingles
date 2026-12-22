// ============================================================
// RELATÓRIOS — faturamento por competência (o mês a que o valor pertence)
// • Pacote: o valor inteiro entra no mês em que o pacote começa (vence no dia de início)
// • Mensalidade: entra no mês dela (vence no dia combinado)
// Cada cobrança: paga (em dia ou com atraso), em atraso (venceu e não foi paga) ou a vencer.
// Alunos sem app (empresa) não entram: não têm cobrança no app.
// ============================================================
import { listarPacotes } from "./financeiro-api.js";
import { planosDosAlunos, listarMensalidades, situacaoMensal, somarMes } from "./mensal-api.js";
import { hojeTexto } from "./agenda-api.js";

const dia = (iso) => (iso ? String(iso).slice(0, 10) : "");
const diasEntre = (a, b) => Math.round((new Date(b + "T12:00:00") - new Date(a + "T12:00:00")) / 864e5);

/** Todas as cobranças, com competência, vencimento e situação. */
export async function cobrancas(hoje = hojeTexto()) {
  const [pacotes, planos, mensalidades] = await Promise.all([listarPacotes(), planosDosAlunos().catch(() => ({})), listarMensalidades().catch(() => [])]);
  const ext = (u) => String(u).startsWith("ext_");
  const out = [];
  for (const p of pacotes) {
    if (ext(p.aluno) || !p.inicio) continue;
    out.push({ uid: p.aluno, tipo: "pacote", desc: `Pacote de ${p.aulas} aula${p.aulas === 1 ? "" : "s"}`, comp: p.inicio.slice(0, 7), venc: p.inicio, valor: Number(p.valor) || 0, pago: !!p.pago, pago_em: dia(p.pago_em) });
  }
  for (const [uid, x] of Object.entries(planos)) {
    if (x.plano?.cobranca !== "mensal" || ext(uid)) continue;
    const sit = situacaoMensal(x.plano, mensalidades.filter((m) => m.aluno === uid), [], hoje);
    for (const l of sit.linhas) out.push({ uid, tipo: "mensal", desc: "Mensalidade", comp: l.mes, venc: l.venc, valor: Number(l.valor) || 0, pago: l.pago, pago_em: dia(l.pago_em) });
  }
  for (const c of out) {
    c.sit = c.pago ? (c.pago_em && c.pago_em > c.venc ? "pago_atraso" : "pago") : hoje > c.venc ? "atraso" : "a_vencer";
    c.diasAtraso = c.sit === "atraso" ? diasEntre(c.venc, hoje) : c.sit === "pago_atraso" ? diasEntre(c.venc, c.pago_em) : 0;
  }
  return out.sort((a, b) => a.venc.localeCompare(b.venc));
}

/** Somas de um mês (competência) e o que entrou de fato no mês (pela data do pagamento). */
export function resumoMes(lista, mes) {
  const doMes = lista.filter((c) => c.comp === mes);
  const soma = (f) => doMes.filter(f).reduce((s, c) => s + c.valor, 0);
  return {
    mes, itens: doMes,
    faturado: soma(() => true),
    recebido: soma((c) => c.pago),
    pagoAtraso: soma((c) => c.sit === "pago_atraso"),
    atraso: soma((c) => c.sit === "atraso"),
    aVencer: soma((c) => c.sit === "a_vencer"),
    entrouNoMes: lista.filter((c) => c.pago && c.pago_em.slice(0, 7) === mes).reduce((s, c) => s + c.valor, 0),
  };
}

/** Os últimos n meses (do mais antigo ao atual), cada um com o resumo. */
export function ultimosMeses(lista, ate, n = 12) {
  const r = [];
  for (let i = n - 1; i >= 0; i--) r.push(resumoMes(lista, somarMes(ate, -i)));
  return r;
}
