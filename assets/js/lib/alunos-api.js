// ============================================================
// MEUS ALUNOS — dados para a professora acompanhar cada aluno:
// perfil, nível, e todas as tentativas de homework com acertos e erros.
// ============================================================
import { DEMO, store } from "./core.js";
import { fb, iso, chamarFuncao } from "./firebase.js";
import { gabDoBanco, carregarImagens, resolverImagens, demo } from "./homework-api.js";
import { midiaListening } from "./questoes.js";

const media = (l) => (l.length ? Math.round((l.reduce((a, b) => a + b, 0) / l.length) * 10) / 10 : null);

/** Resumo de cada tentativa: nota final (da professora, se houver), acertos. */
function resumoTentativa(t) {
  const auto = (t.detalhes || []).filter((d) => d.pontos !== null && d.pontos !== undefined);
  return {
    acertos: auto.filter((d) => d.pontos >= 1).length,
    automaticas: auto.length,
    notaFinal: t.nota_professora ?? t.nota ?? null,
  };
}

function estatisticas(tentativas) {
  const notas = tentativas.map((t) => resumoTentativa(t).notaFinal).filter((n) => n !== null);
  const ultima = tentativas.map((t) => t.enviado_em).filter(Boolean).sort().at(-1) || null;
  return { envios: tentativas.length, media: media(notas), ultimo: ultima,
    pendentes: tentativas.filter((t) => !t.visto && t.enviado_em && Date.now() - new Date(t.enviado_em) < 30 * 86400000).length };
}

// ---------- Modo demonstração ----------
const DEMO_ALUNOS = [
  { id: "demo-aluno", nome: "Ana Souza", email: "ana@exemplo.com", nivel: "Intermediário", telefone: "(11) 98765-4321", data_nascimento: "2008-03-15", criado_em: "2026-09-02T12:00:00Z", avatar_url: null },
  { id: "demo-pedro", nome: "Pedro Lima", email: "pedro@exemplo.com", nivel: null, telefone: null, data_nascimento: "2010-07-02", criado_em: "2026-10-10T12:00:00Z", avatar_url: null },
];
const demoNiveis = () => { try { return JSON.parse(store.get("demo_niveis")) || {}; } catch { return {}; } };
const demoAluno = (a) => ({ ...a, nivel: a.id in demoNiveis() ? demoNiveis()[a.id] : a.nivel });

// ============================================================

/** Lista de alunos com estatísticas de homework. */
export async function listarAlunos() {
  if (DEMO) {
    const tent = demo.tentativas();
    return DEMO_ALUNOS.map(demoAluno).map((a) => ({ ...a, ...estatisticas(tent.filter((t) => t.aluno === a.id)) }));
  }
  const { fs, F } = await fb();
  const [perfis, entregas] = await Promise.all([
    F.getDocs(F.query(F.collection(fs, "perfis"), F.where("papel", "==", "aluno"))),
    F.getDocs(F.collection(fs, "entregas")),
  ]);
  const porAluno = {};
  entregas.docs.forEach((d) => {
    const t = d.data();
    (porAluno[t.aluno] ||= []).push({ ...t, enviado_em: iso(t.enviado_em) });
  });
  return perfis.docs
    .map((d) => {
      const p = d.data();
      return { id: d.id, nome: p.nome, email: p.email, nivel: p.nivel ?? null, avatar_url: p.avatar_url || null,
        criado_em: iso(p.criado_em), ...estatisticas(porAluno[d.id] || []) };
    })
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Um aluno: perfil + todas as tentativas, cada uma com as questões, as respostas dele e o gabarito. */
export async function carregarAluno(uid) {
  if (DEMO) {
    const a = DEMO_ALUNOS.map(demoAluno).find((x) => x.id === uid);
    if (!a) throw new Error("Aluno não encontrado.");
    const hws = Object.fromEntries(demo.homeworks().map((h) => [h.id, h]));
    const tentativas = demo.tentativas().filter((t) => t.aluno === uid).map((t) => {
      const h = hws[t.hw];
      return { ...t, ...resumoTentativa(t), homework: h ? { titulo: h.titulo, nivel: h.nivel, conteudo: h.conteudo, listening: midiaListening(h) } : null,
        questoes: h ? h.questoes : [] };
    });
    return { aluno: a, tentativas, ...estatisticas(tentativas) };
  }
  const { fs, F } = await fb();
  const [perfil, entregas] = await Promise.all([
    F.getDoc(F.doc(fs, "perfis", uid)),
    F.getDocs(F.query(F.collection(fs, "entregas"), F.where("aluno", "==", uid))),
  ]);
  if (!perfil.exists()) throw new Error("Aluno não encontrado.");
  const p = perfil.data();

  const lista = entregas.docs.map((d) => ({ id: d.id, ...d.data(), enviado_em: iso(d.data().enviado_em) }))
    .sort((a, b) => String(b.enviado_em).localeCompare(String(a.enviado_em)));

  // busca cada homework e gabarito uma única vez
  const ids = [...new Set(lista.map((t) => t.hw))];
  const hw = {};
  await Promise.all(ids.map(async (id) => {
    const [h, g] = await Promise.all([F.getDoc(F.doc(fs, "homeworks", id)), F.getDoc(F.doc(fs, "gabaritos", id))]);
    if (!h.exists()) return;
    const resp = g.exists() ? g.data().respostas || {} : {};
    hw[id] = { ...h.data(), questoes: (h.data().questoes || []).map((q) => ({ ...q, gabarito: gabDoBanco(resp[q.id]) })) };
  }));
  await carregarImagens(Object.values(hw).map((h) => h.questoes));

  const tentativas = lista.map((t) => {
    const h = hw[t.hw];
    return { ...t, ...resumoTentativa(t),
      homework: h ? { titulo: h.titulo, nivel: h.nivel, conteudo: h.conteudo, listening: midiaListening(h) } : null,
      questoes: h ? resolverImagens(h.questoes) : [] };
  });
  return {
    aluno: { id: uid, nome: p.nome, email: p.email, telefone: p.telefone, data_nascimento: p.data_nascimento,
      nivel: p.nivel ?? null, avatar_url: p.avatar_url || null, criado_em: iso(p.criado_em) },
    tentativas, ...estatisticas(tentativas),
  };
}

/** Define o nível do aluno (null = sem nível: todos os homeworks liberados). */
export const NIVEIS = ["Iniciante", "Básico", "Intermediário", "Avançado"];
/** Subiu de nível? (de um nível para outro mais alto — sem nível não conta) */
export const subiuDeNivel = (de, para) => NIVEIS.indexOf(de) >= 0 && NIVEIS.indexOf(para) > NIVEIS.indexOf(de);
export async function definirNivel(uid, nivel, anterior = undefined) {
  if (DEMO) { const n = demoNiveis(); n[uid] = nivel; store.set("demo_niveis", JSON.stringify(n)); return; }
  const { fs, F } = await fb();
  // subiu de nível: o aluno vê o aviso "Level up" uma vez, ao entrar no app
  const aviso = anterior !== undefined && subiuDeNivel(anterior, nivel);
  await F.updateDoc(F.doc(fs, "perfis", uid), { nivel: nivel || null, ...(aviso ? { nivel_anterior: anterior, nivel_aviso: true } : { nivel_aviso: false }) });
}
/** Aluno: fechou o aviso de nível (não aparece mais). */
export async function vistoAvisoNivel(uid) {
  if (DEMO) return;
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "perfis", uid), { nivel_aviso: false });
}

/** Lista simples de alunos (nome, foto, nível) — sem estatísticas. */
export async function listarAlunosBasico() {
  if (DEMO) return DEMO_ALUNOS.map(demoAluno);
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.query(F.collection(fs, "perfis"), F.where("papel", "==", "aluno")));
  return snap.docs.map((d) => ({ id: d.id, nome: d.data().nome, email: d.data().email, nivel: d.data().nivel ?? null, avatar_url: d.data().avatar_url || null, telefone: d.data().telefone || null, usuario: d.data().usuario || null }))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
}

// ============================================================
// LIMPAR HISTÓRICO / EXCLUIR ALUNO (professora)
// ============================================================
/** Quantos registros o aluno tem em cada parte (para a tela de confirmação). */
export async function contarHistorico(uid) {
  if (DEMO) return { homework: 0, aulas: 0, financeiro: 0 };
  const { fs, F } = await fb();
  const q = (col, campo, op = "==") => F.getDocs(F.query(F.collection(fs, col), F.where(campo, op, uid)));
  const [ent, ag, au, pac] = await Promise.all([
    q("entregas", "aluno"), q("agenda", "alunos", "array-contains"), q("aulas", "alunos", "array-contains"), q("pacotes", "aluno"),
  ]);
  return { homework: ent.size, aulas: ag.size + au.size, financeiro: pac.size };
}

/** Aplica operações em lotes (o Firestore aceita até 500 por lote). */
async function emLotes(ops) {
  const { fs, F } = await fb();
  for (let i = 0; i < ops.length; i += 400) {
    const b = F.writeBatch(fs);
    ops.slice(i, i + 400).forEach((op) => op(b));
    await b.commit();
  }
}

/**
 * Apaga o histórico do aluno. partes = { homework, aulas, financeiro }.
 * Aulas em grupo não são apagadas: o aluno só é tirado da lista daquela aula.
 */
export async function limparHistorico(uid, { homework = false, aulas = false, financeiro = false } = {}) {
  if (DEMO) return { apagados: 0 };
  const { fs, F } = await fb();
  const ops = [];
  const q = (col, campo, op = "==") => F.getDocs(F.query(F.collection(fs, col), F.where(campo, op, uid)));
  if (homework) {
    const [ent, res, ras] = await Promise.all([q("entregas", "aluno"), q("resultados", "aluno"), q("rascunhos", "aluno")]);
    [...ent.docs, ...res.docs, ...ras.docs].forEach((d) => ops.push((b) => b.delete(d.ref)));
  }
  if (aulas) {
    const [ag, au] = await Promise.all([q("agenda", "alunos", "array-contains"), q("aulas", "alunos", "array-contains")]);
    // folhas (cópias de materiais) do aluno, com o que foi escrito nelas
    const { excluirFolhasDe } = await import("./folhas-api.js");
    await excluirFolhasDe("aluno", uid);
    [...ag.docs, ...au.docs].forEach((d) => {
      const resto = (d.data().alunos || []).filter((x) => x !== uid);
      ops.push((b) => (resto.length ? b.update(d.ref, { alunos: resto, atualizado_em: F.serverTimestamp() }) : b.delete(d.ref)));
    });
  }
  if (financeiro) {
    const [pac, men] = await Promise.all([q("pacotes", "aluno"), q("mensalidades", "aluno")]);
    [...pac.docs, ...men.docs].forEach((d) => ops.push((b) => b.delete(d.ref)));
  }
  await emLotes(ops);
  if (aulas) await (await import("./copia-local.js")).esquecerCopia("aulas");
  return { apagados: ops.length };
}

/**
 * Exclui o aluno por completo. O histórico sai daqui; o resto (login, avisos no celular, cartão com
 * nome e foto, @, acessos, comentários, convite e, por último, o perfil) sai pelo servidor.
 * Se falhar no meio, o perfil continua lá e é só tentar de novo.
 */
export async function excluirAluno(uid) {
  if (DEMO) return;
  await limparHistorico(uid, { homework: true, aulas: true, financeiro: true });
  await chamarFuncao("excluirAlunoTudo", { uid }, 120000);
}
