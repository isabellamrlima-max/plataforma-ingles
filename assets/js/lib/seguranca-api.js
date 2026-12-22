// ============================================================
// SEGURANÇA DA CONTA DA TEACHER — aviso de login em aparelho novo e "Sair de todos os aparelhos".
// Quem decide e manda o e-mail é o servidor (functions/seguranca.js).
// ============================================================
import { DEMO, store } from "./core.js";
import { fb, chamarFuncao } from "./firebase.js";

const ID = "ispeak-aparelho", FEITO = "ispeak-aparelho-login";
/** Código aleatório deste navegador (não identifica a pessoa). */
function codigo() {
  let id = store.get(ID);
  if (!/^[a-f0-9]{32}$/.test(id || "")) {
    id = [...crypto.getRandomValues(new Uint8Array(16))].map((n) => n.toString(16).padStart(2, "0")).join("");
    store.set(ID, id);
  }
  return id;
}
const horaDoLogin = async (user) => Math.floor(new Date((await user.getIdTokenResult()).authTime).getTime() / 1000);

export async function sessaoVale(user, desde) {
  try { return (await horaDoLogin(user)) >= Number(desde); }
  catch (err) { return err?.code === "auth/network-request-failed"; } // sem internet não derruba; login cancelado, sim
}
/** Uma vez por login. Se falhar, tenta de novo na próxima página. */
export async function registrarAparelho(p) {
  if (DEMO) return;
  const user = (await fb()).auth.currentUser; if (!user) return;
  const marca = `${p.id}:${await horaDoLogin(user)}`;
  if (store.get(FEITO) === marca) return;
  const app = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  await chamarFuncao("registrarAparelho", { id: codigo(), app });
  store.set(FEITO, marca);
}
export const sairDeTodos = () => chamarFuncao("sairDeTodosAparelhos", { id: codigo() });
