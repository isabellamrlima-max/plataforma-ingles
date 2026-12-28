// ============================================================
// ALUNO NOVO — o passo a passo de quem está chegando:
//   1. convite (Pré-cadastro)  2. mensagem no WhatsApp
//   3. primeiro acesso (o aluno cria a conta)
//   4. nível, pacote (ou mensal) e primeira aula
// O que faltar aparece em Pendências → "Aluno novo".
// Usado por: prof-convites.js, pendencias-api.js e prof-pendencias.js
// ============================================================
import { DEMO, store } from "./core.js";
import { fb, iso } from "./firebase.js";

const DIAS_ALUNO = 60;  // depois disso não é mais "aluno novo"
const DIAS_CONVITE = 30; // convite mais velho que isso: não cobra mais
const ESPERA = 3;       // convite parado: só avisa depois de 3 dias
const DIA = 864e5;

/** Página de entrada já aberta em "Primeiro acesso". */
export const linkPrimeiroAcesso = () => new URL("./#primeiro-acesso", location.href).href;

/** Mensagem do convite (sem a data de nascimento: o aluno sabe a dele). */
export const mensagemConvite = ({ email }) =>
  `Hello! 👋 Que bom ter você nas aulas de inglês!\nSua conta no ISpeak já pode ser criada:\n\n1. Abra ${linkPrimeiroAcesso()}\n2. Digite o e-mail ${email} e a sua data de nascimento\n3. Escolha a sua senha\n\nÉ lá que ficam as aulas, os Boards e o homework. Qualquer dúvida, me chame! — Teacher Isabella`;

const mensagemLembrete = ({ email }) =>
  `Hello! 👋 Vi que a sua conta no ISpeak ainda não foi criada. É rapidinho:\n\n1. Abra ${linkPrimeiroAcesso()}\n2. Digite o e-mail ${email} e a sua data de nascimento\n3. Escolha a sua senha\n\nSe algo não funcionar, me chame! — Teacher Isabella`;

const whats = (texto) => `https://wa.me/?text=${encodeURIComponent(texto)}`;
export const whatsConvite = (c) => whats(mensagemConvite(c));
export const whatsLembrete = (c) => whats(mensagemLembrete(c));

// ---------- "Tirar da lista" (vale neste aparelho) ----------
const FORA = "ispeak_novos_fora"; // { id: até quando (ms) }
const lerFora = () => { try { return JSON.parse(store.get(FORA)) || {}; } catch { return {}; } };
export function tirarDosNovos(id, dias = DIAS_ALUNO) {
  const agora = Date.now();
  const f = Object.fromEntries(Object.entries(lerFora()).filter(([, ate]) => ate > agora));
  f[id] = agora + dias * DIA;
  store.set(FORA, JSON.stringify(f));
}

/** O que já está pronto para este aluno. r = resumo do Financeiro; aulas = aulas da Agenda. */
export function passosDoAluno(aluno, r, aulas) {
  return {
    nivel: aluno.nivel || "",
    plano: r?.mensal ? "Mensal" : r?.pacotes?.length ? "Pacote" : "",
    aula: aulas.some((a) => a.status !== "cancelada" && (a.alunos || []).includes(aluno.id)),
  };
}

/** Lê só os cadastros recentes (perfis e convites). */
export async function cadastrosRecentes() {
  if (DEMO) return { perfis: [], convites: [] };
  const { fs, F } = await fb();
  const ler = async (colecao, dias) => {
    const snap = await F.getDocs(F.query(F.collection(fs, colecao), F.where("criado_em", ">=", new Date(Date.now() - dias * DIA))));
    return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => x.papel === "aluno").map((x) => ({ ...x, criado_em: iso(x.criado_em) }));
  };
  const [perfis, convites] = await Promise.all([ler("perfis", DIAS_ALUNO), ler("convites", DIAS_CONVITE)]);
  return { perfis, convites };
}

/**
 * Pendências → "Aluno novo": quem criou a conta há pouco e ainda está sem nível, pacote ou aula,
 * e os convites parados (o aluno não entrou).
 */
export function alunosNovos({ perfis, convites }, { porAluno, aulas }) {
  const agora = Date.now();
  const fora = lerFora();
  const visivel = (x) => !(fora[x.id] > agora);
  const alunos = perfis.filter(visivel).map((a) => ({ tipo: "aluno", id: a.id, nome: a.nome || a.email, desde: a.criado_em, passos: passosDoAluno(a, porAluno[a.id], aulas) }))
    .filter((a) => !a.passos.nivel || !a.passos.plano || !a.passos.aula);
  const parados = convites.filter((c) => visivel(c) && !c.usado_em)
    .map((c) => ({ tipo: "convite", id: c.id, email: c.email, dias: Math.floor((agora - new Date(c.criado_em)) / DIA) }))
    .filter((c) => c.dias >= ESPERA);
  return [...alunos.sort((a, b) => String(b.desde).localeCompare(String(a.desde))), ...parados.sort((a, b) => b.dias - a.dias)];
}
