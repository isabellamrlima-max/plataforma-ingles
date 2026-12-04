import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { meuResumo } from "../lib/financeiro-api.js";
import { cartaoAtual, historico } from "../lib/financeiro-ui.js";

setTitle("Financeiro");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("aluno");

if (p) {
  $("logout").addEventListener("click", logout);
  let r = null;
  try { r = await meuResumo(p.id); } catch (err) { toast(friendlyError(err)); }
  $("atual").innerHTML = cartaoAtual(r, { aluno: true }) +
    `<p class="hint fin-rule">Cada aula dada é descontada do pacote. Faltas ou avisos em cima da hora também contam como aula dada; aulas desmarcadas com antecedência podem ser reagendadas.</p>`;
  $("hist").innerHTML = historico(r);
}
