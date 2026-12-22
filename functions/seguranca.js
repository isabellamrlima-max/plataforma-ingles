// ============================================================
// SEGURANÇA DA CONTA DA TEACHER — aparelhos conhecidos e "Sair de todos os aparelhos".
// seguranca/<uid> { aparelhos: { <código>: { nome, em } } } — só o servidor lê e grava.
// perfis/<uid>.sessoes_desde (segundos): login feito antes disso não vale mais (o app e as regras conferem).
// ============================================================
/** Logins feitos antes de o aviso existir: o aparelho entra na lista sem e-mail. */
export const INICIO = 1797971927;
const MAX = 30;

/** "Chrome no Windows", "Safari no iPhone (app instalado)"… a partir do que o navegador informa. */
export function nomeAparelho(ua = "", app = false) {
  const nav = /Edg(A|iOS)?\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox|FxiOS/.test(ua) ? "Firefox"
    : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) || /iPhone|iPad/.test(ua) ? "Safari" : "Navegador";
  const onde = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "celular ou tablet Android" : /Windows/.test(ua) ? "Windows"
    : /Macintosh/.test(ua) ? "Mac ou iPad" : /CrOS/.test(ua) ? "Chromebook" : /Linux/.test(ua) ? "Linux" : "aparelho desconhecido";
  return `${nav} no ${onde}${app ? " (app instalado)" : ""}`;
}
export const codigoValido = (id) => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);
/** Este login ainda vale? (auth_time do login × último "Sair de todos os aparelhos") */
export const sessaoVale = (perfil, authTime) => Number(authTime || 0) >= Number(perfil?.sessoes_desde || 0);

/** Guarda o aparelho; se for novo, avisa ANTES de guardar (se o e-mail falhar, tenta de novo na próxima página). */
export async function registrarAparelho({ db, uid, id, nome, authTime, avisar, agora = Date.now() }) {
  const ref = db.collection("seguranca").doc(uid);
  const ap = (await ref.get()).data()?.aparelhos || {};
  const novo = !Object.hasOwn(ap, id) && Number(authTime) >= INICIO;
  if (novo) await avisar(nome);
  const lista = Object.entries({ ...ap, [id]: { nome, em: agora } }).sort((a, b) => b[1].em - a[1].em).slice(0, MAX);
  await ref.set({ aparelhos: Object.fromEntries(lista) });
  return { novo };
}

/** Derruba todos os logins, esquece os aparelhos (menos este) e desliga os avisos no celular deles. */
export async function sairDeTodos({ db, auth, uid, id = null }) {
  await auth.revokeRefreshTokens(uid);
  const desde = Math.floor(new Date((await auth.getUser(uid)).tokensValidAfterTime).getTime() / 1000);
  const ref = db.collection("seguranca").doc(uid);
  const este = id ? (await ref.get()).data()?.aparelhos?.[id] : null;
  const b = db.batch();
  b.update(db.collection("perfis").doc(uid), { sessoes_desde: desde });
  b.set(ref, { aparelhos: este ? { [id]: este } : {} });
  b.delete(db.collection("push").doc(uid));
  await b.commit();
  return { desde };
}
