// ============================================================
// PENDÊNCIAS DA PROFESSORA — tudo o que ainda precisa de um toque.
// Calculado na hora a partir da Agenda, Minhas Aulas, Boards,
// Financeiro e Homework (nada é gravado).
// ============================================================
import { fb } from "./firebase.js";
import { DEMO } from "./core.js";
import { listarPeriodo, aulasConsumidas, hojeTexto, somarDias } from "./agenda-api.js";
import { listarAulas } from "./aulas-api.js";
import { todasAsFolhas } from "./folhas-api.js";
import { resumoGeral } from "./financeiro-api.js";

const minutosAgora = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
/** A aula de hoje já terminou? (conta em minutos: aula que passa da meia-noite termina amanhã) */
const terminou = (g) => { const [h, m] = g.hora.split(":").map(Number); return h * 60 + m + Number(g.duracao || 60) <= minutosAgora(); };

/** Homeworks com resposta escrita esperando a nota da professora. */
async function aCorrigir() {
  if (DEMO) return [];
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.query(F.collection(fs, "entregas"), F.where("pendente_correcao", "==", true)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((e) => e.nota_professora == null);
}

export async function calcularPendencias() {
  const hoje = hojeTexto();
  const [agenda, consumidas, aulas, folhas, fin, corrigir] = await Promise.all([
    listarPeriodo(somarDias(hoje, -60), somarDias(hoje, 30)),
    aulasConsumidas(),
    listarAulas(),
    todasAsFolhas(),
    resumoGeral(),
    aCorrigir().catch(() => []),
  ]);
  const temTema = new Set(aulas.map((a) => a.id));
  const porAluno = fin.porAluno;
  const grupos = {
    // aula que já passou e ninguém marcou como dada ou falta
    encerrar: agenda.filter((g) => g.status === "agendada" && (g.data < hoje || (g.data === hoje && terminou(g)))),
    // aluno pediu para remarcar (pela confirmação)
    remarcar: agenda.filter((g) => g.status === "agendada" && g.data >= hoje && Object.values(g.confirmacoes || {}).includes("remarcar")),
    semTema: consumidas.filter((g) => !g.conteudo_id || !temTema.has(g.conteudo_id)),
    boards: folhas.filter((f) => !f.concluida && !f.importado && f.data < hoje),
    pix: Object.entries(porAluno).filter(([, r]) => r.emAnalise?.length).map(([uid, r]) => ({ uid, r })),
    pagamentos: Object.entries(porAluno).filter(([, r]) => r.pendente && !r.emAnalise?.length).map(([uid, r]) => ({ uid, r })),
    renovar: Object.entries(porAluno).filter(([, r]) => !r.mensal && !r.pendente
      && (r.situacao === "acabou" || (r.atual && r.atual.restantes <= 1 && r.atual.restantes < r.atual.aulas))).map(([uid, r]) => ({ uid, r })),
    corrigir,
  };
  const total = Object.values(grupos).reduce((s, l) => s + l.length, 0);
  return { grupos, total, porAluno, agenda };
}
