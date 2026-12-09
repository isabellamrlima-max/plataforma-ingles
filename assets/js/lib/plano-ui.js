// ============================================================
// Campos do plano de cobrança (por pacote ou mensal), usados no
// pré-cadastro e no Financeiro. Marcação gerada aqui, com um prefixo.
// ============================================================
import { mesAtual } from "./mensal-api.js";

export function camposPlanoHtml(px) {
  return `
    <div class="field plano-campos" id="${px}-plano">
      <span class="lbl">Cobrança</span>
      <div class="seg plano-seg" role="radiogroup" aria-label="Cobrança">
        <label><input type="radio" name="${px}-cob" value="pacote" checked><span>Por pacote</span></label>
        <label><input type="radio" name="${px}-cob" value="mensal"><span>Mensal</span></label>
      </div>
      <small class="hint" id="${px}-cob-hint">Paga por pacote de aulas (4, 8…). Cada aula dada desconta do pacote.</small>
    </div>
    <div class="plano-mensal" id="${px}-mensal" hidden>
      <div class="row3">
        <div class="field"><label for="${px}-valor">Mensalidade (R$)</label><input class="input" id="${px}-valor" type="number" min="0" step="0.01" inputmode="decimal" placeholder="0,00"></div>
        <div class="field"><label for="${px}-dia">Vence todo dia</label><input class="input" id="${px}-dia" type="number" min="1" max="31" step="1" inputmode="numeric" value="10"></div>
        <div class="field"><label for="${px}-aulas">Aulas por mês</label><input class="input" id="${px}-aulas" type="number" min="1" max="60" step="1" inputmode="numeric" value="4"></div>
      </div>
      <div class="field"><label for="${px}-inicio">Cobrar a partir de</label><input class="input" id="${px}-inicio" type="month"></div>
    </div>`;
}

export function ligarPlano(px) {
  const atualizar = () => {
    const mensal = document.querySelector(`input[name="${px}-cob"]:checked`)?.value === "mensal";
    document.getElementById(`${px}-mensal`).hidden = !mensal;
    document.getElementById(`${px}-cob-hint`).textContent = mensal
      ? "Paga um valor fixo por mês, independente da quantidade de aulas. O Financeiro mostra se está em dia e o vencimento."
      : "Paga por pacote de aulas (4, 8…). Cada aula dada desconta do pacote.";
  };
  document.querySelectorAll(`input[name="${px}-cob"]`).forEach((r) => r.addEventListener("change", atualizar));
  atualizar();
  return atualizar;
}

export function preencherPlano(px, pl = {}) {
  const mensal = pl.cobranca === "mensal";
  document.querySelector(`input[name="${px}-cob"][value="${mensal ? "mensal" : "pacote"}"]`).checked = true;
  document.getElementById(`${px}-valor`).value = mensal ? pl.valor : "";
  document.getElementById(`${px}-dia`).value = mensal ? pl.dia : 10;
  document.getElementById(`${px}-aulas`).value = mensal ? pl.aulas : 4;
  document.getElementById(`${px}-inicio`).value = mensal ? pl.inicio : mesAtual();
  document.querySelectorAll(`input[name="${px}-cob"]`).forEach((r) => r.dispatchEvent(new Event("change")));
}

/** Lê o plano do formulário. Devolve { plano } ou { erro }. */
export function lerPlano(px) {
  const cob = document.querySelector(`input[name="${px}-cob"]:checked`)?.value || "pacote";
  if (cob !== "mensal") return { plano: { cobranca: "pacote" } };
  const valor = Number(String(document.getElementById(`${px}-valor`).value).replace(",", "."));
  const dia = Number(document.getElementById(`${px}-dia`).value);
  const aulas = Number(document.getElementById(`${px}-aulas`).value);
  const inicio = document.getElementById(`${px}-inicio`).value || mesAtual();
  if (!(valor > 0)) return { erro: "Informe o valor da mensalidade." };
  if (!(dia >= 1 && dia <= 31)) return { erro: "Informe o dia do vencimento (1 a 31)." };
  if (!(aulas >= 1)) return { erro: "Informe quantas aulas por mês." };
  return { plano: { cobranca: "mensal", valor, dia, aulas, inicio } };
}
