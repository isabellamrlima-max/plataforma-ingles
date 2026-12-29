// ============================================================
// PENDÊNCIAS DA PROFESSORA — tudo o que ainda precisa de um toque.
// Calculado na hora a partir da Agenda, Minhas Aulas, Boards,
// Financeiro e Homework (nada é gravado).
// ============================================================
import { alunosNovos, cadastrosRecentes } from "./aluno-novo.js";
import { fb } from "./firebase.js";
import { DEMO } from "./core.js";
import { listarPeriodo, aulasConsumidas, hojeTexto, somarDias } from "./agenda-api.js";
import { listarAulas } from "./aulas-api.js";
import { todasAsFolhas } from "./folhas-api.js";
import { resumoGeral } from "./financeiro-api.js";
import { listarTodos } from "./homework-api.js";
import { listarEnvios, entregasPorAlunoHw, situacao } from "./envios-api.js";
import { aniversariosHoje } from "./aniversarios-api.js";

/** Homework enviado (fora da aula) com prazo vencido e ainda não feito. */
async function enviosAtrasados(hoje) {
  if (DEMO) return [];
  const [envios, ent] = await Promise.all([listarEnvios(), entregasPorAlunoHw()]);
  const out = [];
  for (const e of envios) {
    if (!e.prazo || e.prazo >= hoje) continue;
    for (const uid of e.alunos) for (const h of e.homeworks) {
      if (situacao(e, uid, h.id, ent, hoje).st === "atrasado") out.push({ envio: e.id, uid, hw: h.id, titulo: h.titulo, prazo: e.prazo, criado_em: e.criado_em });
    }
  }
  return out.sort((a, b) => a.prazo.localeCompare(b.prazo));
}

const minutosAgora = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
/** A aula de hoje já terminou? (conta em minutos: aula que passa da meia-noite termina amanhã) */
const terminou = (g) => { const [h, m] = g.hora.split(":").map(Number); return h * 60 + m + Number(g.duracao || 60) <= minutosAgora(); };

/** Homeworks feitos (últimos 30 dias) que a professora ainda não marcou como "visto".
 *  Todo homework é autocorrigido: aqui é só para ela saber quem fez. */
async function homeworksFeitos() {
  if (DEMO) return [];
  const { fs, F } = await fb();
  const desde = new Date(Date.now() - 30 * 86400000);
  const [snap, hws] = await Promise.all([
    F.getDocs(F.query(F.collection(fs, "entregas"), F.where("enviado_em", ">=", desde))),
    listarTodos().catch(() => []),
  ]);
  const hw = Object.fromEntries(hws.map((h) => [h.id, h]));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .filter((e) => !e.visto && !(e.pendente_correcao && !e.correcao && e.nota_professora == null))
    .map((e) => ({ ...e, titulo: hw[e.hw]?.titulo || "Homework", listening: hw[e.hw]?.listening || null, nota_final: e.nota_professora ?? e.nota ?? null }))
    .sort((a, b) => (b.enviado_em?.toMillis?.() || 0) - (a.enviado_em?.toMillis?.() || 0));
}

/** Homeworks com resposta escrita que a professora ainda não corrigiu (sem limite de data). */
async function aCorrigir() {
  if (DEMO) return [];
  const { fs, F } = await fb();
  const [snap, hws] = await Promise.all([
    F.getDocs(F.query(F.collection(fs, "entregas"), F.where("pendente_correcao", "==", true))),
    listarTodos().catch(() => []),
  ]);
  const hw = Object.fromEntries(hws.map((h) => [h.id, h]));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .filter((e) => !e.correcao && e.nota_professora == null)
    .map((e) => ({ ...e, titulo: hw[e.hw]?.titulo || "Homework", listening: hw[e.hw]?.listening || null }))
    .sort((a, b) => (a.enviado_em?.toMillis?.() || 0) - (b.enviado_em?.toMillis?.() || 0));
}

/** A professora viu o homework feito: some das pendências. */
export async function marcarVisto(ids) {
  if (DEMO || !ids.length) return;
  const { fs, F } = await fb();
  const b = F.writeBatch(fs);
  for (const id of ids) b.update(F.doc(fs, "entregas", id), { visto: true, visto_em: F.serverTimestamp() });
  await b.commit();
}

export async function calcularPendencias() {
  const hoje = hojeTexto();
  let [agenda, consumidas, aulas, folhas, fin, feitos, corrigir, atrasados, aniversarios, recentes] = await Promise.all([
    listarPeriodo(somarDias(hoje, -60), somarDias(hoje, 30)),
    aulasConsumidas(),
    listarAulas(),
    todasAsFolhas(),
    resumoGeral(),
    homeworksFeitos().catch(() => []),
    aCorrigir().catch(() => []),
    enviosAtrasados(hoje).catch(() => []),
    aniversariosHoje().catch(() => []),
    cadastrosRecentes().catch(() => ({ perfis: [], convites: [] })),
  ]);
  const temTema = new Set(aulas.map((a) => a.id));
  // aulas só de alunos sem app (empresa): acontecem fora do app — não geram pendência
  const soExternos = (g) => (g.alunos || []).length > 0 && g.alunos.every((u) => String(u).startsWith("ext_"));
  agenda = agenda.filter((g) => !soExternos(g));
  consumidas = consumidas.filter((g) => !soExternos(g));
  const porAluno = fin.porAluno;
  const grupos = {
    // aluno fazendo aniversário hoje (até a teacher tirar o aviso)
    aniversarios,
    // aula que já passou e ninguém marcou como dada ou falta
    encerrar: agenda.filter((g) => g.status === "agendada" && (g.data < hoje || (g.data === hoje && terminou(g)))),
    // aluno pediu para remarcar (pela confirmação)
    remarcar: agenda.filter((g) => g.status === "agendada" && g.data >= hoje && Object.values(g.confirmacoes || {}).includes("remarcar")),
    // aluno que acabou de chegar: falta nível, pacote ou a primeira aula (ou o convite está parado)
    novos: alunosNovos(recentes, { porAluno, aulas: [...agenda, ...consumidas] }),
    // falta não tem tema: não entra aqui
    semTema: consumidas.filter((g) => g.status !== "falta" && (!g.conteudo_id || !temTema.has(g.conteudo_id))),
    // Board aberto de aula que já passou (vale a data atual da aula na Agenda: remarcada não conta)
    boards: folhas.filter((f) => {
      if (f.concluida || f.importado || f.preparada) return false; // só separado (nunca iniciado na aula) não é pendência
      const g = f.aula && agenda.find((x) => x.id === f.aula);
      return (g ? g.data : f.data) < hoje && !(g && g.status === "cancelada");
    }),
    pix: Object.entries(porAluno).filter(([, r]) => r.emAnalise?.length).map(([uid, r]) => ({ uid, r })),
    pagamentos: Object.entries(porAluno).filter(([, r]) => r.pendente && !r.emAnalise?.length).map(([uid, r]) => ({ uid, r })),
    renovar: Object.entries(porAluno).filter(([, r]) => !r.mensal && !r.pendente
      && r.situacao === "acabou").map(([uid, r]) => ({ uid, r })), // só quando o pacote acabou de fato
    corrigir,
    atrasados,
    feitos,
  };
  const total = Object.values(grupos).reduce((s, l) => s + l.length, 0);
  return { grupos, total, porAluno, agenda };
}
