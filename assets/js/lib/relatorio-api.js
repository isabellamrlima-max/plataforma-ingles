// ============================================================
// RELATÓRIO MENSAL DO ALUNO — aulas, faltas, temas, homework e Boards do mês.
// Funciona para a professora (qualquer aluno) e para o próprio aluno.
// ============================================================
import { DEMO } from "./core.js";
import { fb, iso } from "./firebase.js";
import { minhaAgenda } from "./agenda-api.js";
import { minhasAulas } from "./aulas-api.js";
import { folhasDoAluno, daAula } from "./folhas-api.js";

async function entregasDoAluno(uid) {
  if (DEMO) return [];
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.query(F.collection(fs, "entregas"), F.where("aluno", "==", uid)));
  return snap.docs.map((d) => ({ id: d.id, ...d.data(), enviado_em: iso(d.data().enviado_em) }));
}
async function titulosHomework(ids) {
  if (DEMO || !ids.length) return {};
  const { fs, F } = await fb();
  const r = {};
  await Promise.all(ids.map(async (id) => {
    try { const d = await F.getDoc(F.doc(fs, "homeworks", id)); if (d.exists()) r[id] = d.data().titulo; } catch { /* sem acesso */ }
  }));
  return r;
}

/** mes = "AAAA-MM" */
export async function dadosRelatorio(uid, mes) {
  const [agenda, aulas, folhas, entregas] = await Promise.all([
    minhaAgenda(uid, { todas: true }), minhasAulas(uid), folhasDoAluno(uid).catch(() => []), entregasDoAluno(uid).catch(() => []),
  ]);
  const doMes = (d) => String(d || "").slice(0, 7) === mes;
  const porConteudo = Object.fromEntries(aulas.map((a) => [a.id, a]));
  const aulasMes = agenda.filter((g) => doMes(g.data) && g.status !== "agendada").map((g) => ({
    ...g, tema: g.conteudo_id ? porConteudo[g.conteudo_id] : null, boards: folhas.filter((f) => daAula(f, g.id)),
  })).sort((a, b) => a.data.localeCompare(b.data) || a.hora.localeCompare(b.hora));
  // registros de Minhas Aulas sem item na agenda (antigos)
  const ligados = new Set(agenda.map((g) => g.conteudo_id).filter(Boolean));
  aulas.filter((a) => doMes(a.data) && !ligados.has(a.id)).forEach((a) => aulasMes.push({ id: a.id, data: a.data, hora: "", status: "realizada", tema: a, boards: [] }));
  const envios = entregas.filter((e) => doMes(e.enviado_em));
  const notas = envios.map((e) => e.nota_professora ?? e.nota).filter((n) => typeof n === "number");
  const titulos = await titulosHomework([...new Set(envios.map((e) => e.hw))]);
  return {
    mes,
    aulas: aulasMes,
    dadas: aulasMes.filter((a) => a.status === "realizada").length,
    faltas: aulasMes.filter((a) => a.status === "falta").length,
    canceladas: aulasMes.filter((a) => a.status === "cancelada").length,
    envios: envios.map((e) => ({ ...e, titulo: titulos[e.hw] || "Homework", nota: e.nota_professora ?? e.nota })).sort((a, b) => String(a.enviado_em).localeCompare(String(b.enviado_em))),
    media: notas.length ? Math.round((notas.reduce((s, n) => s + n, 0) / notas.length) * 10) / 10 : null,
    boards: folhas.filter((f) => doMes(f.data)),
  };
}
