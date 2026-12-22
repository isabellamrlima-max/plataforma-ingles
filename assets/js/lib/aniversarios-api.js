// ============================================================
// ANIVERSÁRIOS — aluno fazendo aniversário hoje aparece nas Pendências e no sininho da teacher,
// com o botão para parabenizar pelo WhatsApp e o de tirar o aviso (vale só para este ano).
// ============================================================
import { fb } from "./firebase.js";
import { DEMO } from "./core.js";
import { hojeTexto } from "./agenda-api.js";
import { linkWhats } from "./rotina-api.js";

const DOC = ["config", "aniversarios"];
const ano = () => hojeTexto().slice(0, 4);
const bissexto = (a) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
/** Faz aniversário hoje? (quem nasceu em 29/02 comemora em 28/02 nos anos que não são bissextos) */
export function fazHoje(nasc, hoje = hojeTexto()) {
  const m = String(nasc || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return false;
  const md = `${m[2]}-${m[3]}`, h = hoje.slice(5);
  return md === h || (md === "02-29" && h === "02-28" && !bissexto(Number(hoje.slice(0, 4))));
}
const idade = (nasc, hoje = hojeTexto()) => Number(hoje.slice(0, 4)) - Number(String(nasc).slice(0, 4));

async function dispensados() {
  if (DEMO) return {};
  const { fs, F } = await fb();
  const d = await F.getDoc(F.doc(fs, ...DOC)).catch(() => null);
  return d?.exists() ? d.data().dispensados || {} : {};
}

/** Alunos fazendo aniversário hoje (sem os que a teacher já tirou do aviso este ano). */
export async function aniversariosHoje() {
  if (DEMO) return [];
  const { fs, F } = await fb();
  const [snap, fora] = await Promise.all([
    F.getDocs(F.query(F.collection(fs, "perfis"), F.where("papel", "==", "aluno"))),
    dispensados(),
  ]);
  const hoje = hojeTexto();
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }))
    .filter((a) => fazHoje(a.data_nascimento, hoje) && fora[a.id] !== ano())
    .map((a) => ({ uid: a.id, nome: a.nome || "Aluno", idade: idade(a.data_nascimento, hoje), telefone: a.telefone || "" }))
    .sort((a, b) => a.nome.localeCompare(b.nome));
}

/** Tira o aviso de aniversário deste aluno (até o ano que vem). */
export async function dispensarAniversario(uid) {
  if (DEMO) return;
  const { fs, F } = await fb();
  await F.setDoc(F.doc(fs, ...DOC), { dispensados: { [uid]: ano() }, atualizado_em: F.serverTimestamp() }, { merge: true });
}

/** Mensagem de parabéns e o link do WhatsApp (direto para o aluno, se tiver o número). */
export function parabens(a) {
  const primeiro = String(a.nome).trim().split(/\s+/)[0];
  const texto = `Happy birthday, ${primeiro}! 🎂🎉\nWishing you an amazing year, full of happiness and achievements — and lots of English, of course! 😊\nParabéns pelo seu dia! Um abraço da Teacher Isabella 💕`;
  return linkWhats(a.telefone, texto) || `https://wa.me/?text=${encodeURIComponent(texto)}`;
}
