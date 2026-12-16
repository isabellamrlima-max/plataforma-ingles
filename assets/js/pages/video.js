// Janela separada do vídeo: a pessoa usa o app na outra janela sem sair da chamada.
import { requireRole } from "../lib/core.js";
import { chamarFuncao } from "../lib/firebase.js";
import { ligarChamada } from "../lib/video-ui.js";

const caixa = document.getElementById("caixa");
const folha = new URLSearchParams(location.search).get("folha") || "";
const msg = (t) => { caixa.innerHTML = `<p class="vp-msg">${t}</p>`; };
const p = await requireRole(null);
if (p) {
  try {
    const r = await chamarFuncao("entrarNaAula", { folha });
    await ligarChamada(caixa, r.url, {
      prof: p.papel === "professora", folha,
      aoFim: () => { msg("A chamada terminou. Pode fechar esta janela."); setTimeout(() => window.close(), 1500); },
    });
  } catch (err) { msg(err?.message || "Não foi possível abrir o vídeo."); }
}
