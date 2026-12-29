// ============================================================
// SELO "🎧 Listening" NAS TELAS DO ALUNO — as listas de homework da aula e dos enviados guardam só id e título.
// A tela já aparece com <span data-selo-hw="id"></span>; aqui o selo entra depois, sem segurar a página.
// O resultado fica no aparelho por um dia, para não perguntar ao banco a cada visita.
// ============================================================
import { DEMO, store } from "./core.js";
import { fb } from "./firebase.js";
import { esc, midiaListening, seloListening } from "./questoes.js";

const K = "ispeak-listening", DIA = 24 * 3600e3;
export const vagaDoSelo = (id) => `<span data-selo-hw="${esc(id)}"></span>`;

/** conhecidos = homeworks que a página já carregou (com .listening): não precisam ser buscados. */
export async function pintarSelos(root = document, conhecidos = []) {
  const vagas = [...root.querySelectorAll("[data-selo-hw]")];
  if (!vagas.length) return;
  const agora = Date.now(), sabe = Object.fromEntries(conhecidos.map((h) => [h.id, midiaListening(h) || ""]));
  let guardado = {};
  try { guardado = JSON.parse(store.get(K)) || {}; } catch {}
  const midia = (id) => sabe[id] ?? (agora - (guardado[id]?.em || 0) < DIA ? guardado[id].m : undefined);
  const faltam = [...new Set(vagas.map((v) => v.dataset.seloHw))].filter((id) => midia(id) === undefined);
  if (faltam.length && !DEMO) {
    const { fs, F } = await fb();
    await Promise.all(faltam.map(async (id) => {
      try { const d = await F.getDoc(F.doc(fs, "homeworks", id)); if (d.exists()) guardado[id] = { em: agora, m: midiaListening(d.data()) || "" }; } catch { /* sem acesso: fica sem selo */ }
    }));
    store.set(K, JSON.stringify(guardado));
  }
  vagas.forEach((v) => { const s = seloListening(midia(v.dataset.seloHw)); if (s) v.outerHTML = s; });
}
