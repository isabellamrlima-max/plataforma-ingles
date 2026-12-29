// ============================================================
// CORREÇÃO — a professora avalia as respostas escritas de um homework:
// certo / parcialmente certo / errado em cada uma, com correção opcional.
// ============================================================
import { carregarEntrega, salvarCorrecao, notaComCorrecao, AVALIACAO } from "./homework-api.js";
import { esc, seloListening } from "./questoes.js";
import { toast, friendlyError } from "./core.js";

const OPCOES = [["certo", "Certo"], ["parcial", "Parcialmente certo"], ["errado", "Errado"]];
const nota = (n) => String(n).replace(".", ",");

function dialogo() {
  let d = document.getElementById("dlg-correcao");
  if (d) return d;
  d = document.createElement("dialog");
  d.className = "sheet";
  d.id = "dlg-correcao";
  d.innerHTML = `<form class="sheet-form" novalidate>
    <div class="sheet-head">
      <div><span class="eyebrow" id="cr-eyebrow">Homework</span><h2 id="cr-title">Corrigir</h2></div>
      <button class="icon-x" type="button" data-cr-close aria-label="Fechar"><svg aria-hidden="true"><use href="assets/icons/sprite.svg#x"/></svg></button>
    </div>
    <div class="pv-body form" id="cr-body"><p class="hint">Carregando…</p></div>
    <div class="sheet-foot">
      <span class="cr-nota" id="cr-nota"></span>
      <button class="btn btn-soft" type="button" data-cr-close>Cancelar</button>
      <button class="btn btn-primary" type="submit" id="cr-save">Salvar correção</button>
    </div>
  </form>`;
  document.body.append(d);
  d.querySelectorAll("[data-cr-close]").forEach((b) => b.addEventListener("click", () => d.close()));
  return d;
}

/** Abre a correção do envio `entregaId`. Resolve true quando salva. */
export async function abrirCorrecao(entregaId, nomeAluno = "") {
  const d = dialogo();
  const body = d.querySelector("#cr-body");
  body.innerHTML = `<p class="hint">Carregando…</p>`;
  d.querySelector("#cr-nota").textContent = "";
  d.showModal();
  let dados;
  try { dados = await carregarEntrega(entregaId); }
  catch (err) { body.innerHTML = `<div class="alert err show">${esc(friendlyError(err))}</div>`; return false; }
  const { entrega, homework } = dados;
  const escritas = homework.questoes.filter((q) => (entrega.detalhes || []).some((x) => x.id === q.id && (x.pontos === null || x.pontos === undefined)));
  d.querySelector("#cr-eyebrow").textContent = nomeAluno ? `Homework de ${nomeAluno}` : "Homework";
  d.querySelector("#cr-title").innerHTML = `${esc(homework.titulo)} ${seloListening(homework)}`;
  const ant = entrega.correcao || {};
  const auto = (entrega.detalhes || []).filter((x) => x.pontos !== null && x.pontos !== undefined);
  const acertos = auto.reduce((s, x) => s + (Number(x.pontos) || 0), 0);
  body.innerHTML = `
    ${auto.length ? `<p class="hint">Questões automáticas: ${String(Math.round(acertos * 10) / 10).replace(".", ",")} de ${auto.length} certas. Falta avaliar ${escritas.length === 1 ? "a resposta escrita" : `as ${escritas.length} respostas escritas`}.</p>` : ""}
    ${escritas.map((q, i) => {
      const r = entrega.respostas?.[q.id];
      const c = ant[q.id] || {};
      return `<fieldset class="cr-q" data-q="${esc(q.id)}">
        <legend>Questão escrita ${escritas.length > 1 ? i + 1 : ""}</legend>
        <p class="cr-enunciado">${esc(q.enunciado || "")}</p>
        <div class="cr-resp">${r ? esc(String(r)) : `<i class="hint">Em branco</i>`}</div>
        <div class="cr-opts" role="radiogroup" aria-label="Avaliação">
          ${OPCOES.map(([v, t]) => `<label class="cr-opt cr-${v}"><input type="radio" name="cr-${esc(q.id)}" value="${v}" ${c.r === v || (!c.r && !r && v === "errado") ? "checked" : ""}><span>${t}</span></label>`).join("")}
        </div>
        <label class="cr-pts-l">Nota desta questão <span class="opt-label">(0 a 10)</span>
          <input class="input cr-pts" type="number" inputmode="decimal" min="0" max="10" step="0.5" data-pts
            value="${c.p != null ? esc(String(c.p)) : c.r ? AVALIACAO[c.r] * 10 : !r ? 0 : ""}" placeholder="—"></label>
        <label class="cr-obs-l">Correção <span class="opt-label">(opcional)</span>
          <textarea class="input textarea" rows="2" maxlength="1000" data-obs placeholder="Ex.: “I sometimes go to work.” — sometimes, não “simetimes”.">${esc(c.obs || "")}</textarea></label>
      </fieldset>`;
    }).join("") || `<p class="hint">Este envio não tem resposta escrita.</p>`}
    <div class="field"><label for="cr-com">Comentário geral <span class="opt-label">(opcional)</span></label>
      <textarea class="input textarea" id="cr-com" rows="2" maxlength="1000" placeholder="Um recado para o aluno sobre este homework">${esc(entrega.comentario || "")}</textarea></div>
    <div class="alert" id="cr-alert" role="alert"></div>`;
  const ler = () => Object.fromEntries(escritas.map((q) => {
    const fs = body.querySelector(`.cr-q[data-q="${CSS.escape(q.id)}"]`);
    const r = fs.querySelector("input:checked")?.value || null;
    const obs = fs.querySelector("[data-obs]").value.trim();
    const v = fs.querySelector("[data-pts]").value.replace(",", ".").trim();
    const p = v === "" ? null : Math.min(10, Math.max(0, Math.round(Number(v) * 10) / 10));
    return [q.id, { r, ...(p !== null && Number.isFinite(p) ? { p } : {}), ...(obs ? { obs } : {}) }];
  }));
  const previa = () => {
    const c = ler();
    const n = Object.values(c).every((x) => x.r) ? notaComCorrecao(entrega.detalhes, c) : null;
    d.querySelector("#cr-nota").textContent = n == null ? "" : `Nota: ${nota(n)}`;
  };
  // escolher Certo / Parcial / Errado sugere a nota (10 / 5 / 0); ela pode mudar
  body.addEventListener("change", (e) => {
    if (e.target.matches(".cr-opts input")) e.target.closest(".cr-q").querySelector("[data-pts]").value = AVALIACAO[e.target.value] * 10;
    previa();
  });
  body.addEventListener("input", (e) => { if (e.target.matches("[data-pts]")) previa(); });
  previa();
  return new Promise((resolve) => {
    d.onclose = () => resolve(false);
    d.querySelector("form").onsubmit = async (e) => {
      e.preventDefault();
      const c = ler();
      if (Object.values(c).some((x) => !x.r)) {
        const a = body.querySelector("#cr-alert"); a.className = "alert err show"; a.textContent = "Marque Certo, Parcialmente certo ou Errado em cada resposta.";
        return;
      }
      const b = d.querySelector("#cr-save"); b.disabled = true;
      try {
        const n = await salvarCorrecao(entrega, c, body.querySelector("#cr-com").value.trim());
        d.onclose = null; d.close();
        toast(`Correção salva${n != null ? ` · nota ${nota(n)}` : ""}.`);
        resolve(true);
      } catch (err) { toast(friendlyError(err)); }
      finally { b.disabled = false; }
    };
  });
}
