// ============================================================
// ACESSOS — cada vez que o aluno abre o app fica registrado (dia, hora e aparelho).
// Só a teacher lê (Relatórios). Uma vez por abertura: trocar de página não conta de novo.
// ============================================================
import { fb } from "./firebase.js";
import { DEMO } from "./core.js";

const CHAVE = "ispeak-acesso-registrado";
export function aparelho() {
  const ua = navigator.userAgent || "";
  if (/iPad|Tablet/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) return "tablet";
  if (/Mobi|iPhone|Android/i.test(ua)) return "celular";
  return "computador";
}
/** Aluno: registra esta abertura do app (uma vez por sessão). */
export async function registrarAcesso(p) {
  if (DEMO || p?.papel !== "aluno") return;
  try { if (sessionStorage.getItem(CHAVE) === p.id) return; sessionStorage.setItem(CHAVE, p.id); } catch {}
  const { fs, F } = await fb();
  const app = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  await F.addDoc(F.collection(fs, "acessos"), { uid: p.id, em: F.serverTimestamp(), aparelho: aparelho(), app });
}
const daBase = (d) => { const a = d.data(); return { id: d.id, uid: a.uid, em: a.em?.toDate ? a.em.toDate().toISOString() : String(a.em || ""), aparelho: a.aparelho || "", app: !!a.app }; };
/** Teacher: acessos entre duas datas (Date). */
export async function acessosEntre(de, ate) {
  if (DEMO) return [];
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.query(F.collection(fs, "acessos"), F.where("em", ">=", de), F.where("em", "<", ate)));
  return snap.docs.map(daBase).sort((a, b) => b.em.localeCompare(a.em));
}
/** Teacher: o último acesso de cada aluno (dos últimos 12 meses). */
export async function ultimosAcessos() {
  const l = await acessosEntre(new Date(Date.now() - 365 * 864e5), new Date(Date.now() + 864e5));
  const r = {};
  for (const a of l) if (!r[a.uid]) r[a.uid] = a;
  return r;
}
