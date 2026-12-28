import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { meuResumo, informarPagamento, avisoPendencia, brl } from "../lib/financeiro-api.js";
import { informarMensalidade, nomeMes } from "../lib/mensal-api.js";
import { cartaoAtual, historico, dataBr } from "../lib/financeiro-ui.js";
import { lerPix, brCode, qrSvg, txidPacote, tipoChave, normalizarChave } from "../lib/pix.js";
import { esc, icon } from "../lib/questoes.js";

setTitle("Financeiro");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("aluno");

/** Mostra a chave parcialmente, como os bancos fazem. */
function chaveMascarada(chave) {
  const c = normalizarChave(chave);
  const t = tipoChave(c);
  if (t === "CPF") return `CPF ***.${c.slice(3, 6)}.${c.slice(6, 9)}-**`;
  if (t === "celular") return `celular (${c.slice(3, 5)}) *****-${c.slice(-4)}`;
  if (t === "e-mail") return `e-mail ${c.replace(/^(.).*(@.*)$/, "$1***$2")}`;
  return t;
}
const horaBr = (s) => new Date(s).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Mensalidade em aberto vira um "pacote" para a caixa do Pix. */
const comoPacote = (l, uid) => ({ id: `${uid}_${l.mes}`, mes: l.mes, valor: l.valor, aviso_pagamento: l.aviso_pagamento, rotulo: `Mensalidade de ${nomeMes(l.mes)} · vence ${dataBr(l.venc)}` });

function caixaPix(pac, pix) {
  if (pac.aviso_pagamento) {
    return `<section class="pix-box is-sent" id="pix">
      <div class="pix-head"><span class="eyebrow">Pagamento informado</span><strong>${brl(pac.valor)}</strong></div>
      <p class="pix-ok">${icon("check")}Você avisou que pagou em ${horaBr(pac.aviso_pagamento)}. A teacher Isabella vai conferir e confirmar.</p>
    </section>`;
  }
  if (!pix?.chave) {
    return `<section class="pix-box" id="pix"><p class="hint">O pagamento por Pix ainda não está disponível. Faça contato com a teacher Isabella.</p></section>`;
  }
  const codigo = brCode({ chave: pix.chave, nome: pix.nome, cidade: pix.cidade, valor: pac.valor, txid: txidPacote(pac.id) });
  return `<section class="pix-box" id="pix" data-pac="${esc(pac.id)}" ${pac.mes ? `data-mes="${esc(pac.mes)}" data-valor="${pac.valor}"` : ""}>
    <div class="pix-head">
      <span class="eyebrow">Pagar com Pix</span>
      <strong>${brl(pac.valor)}</strong>
      <small>${pac.rotulo ? esc(pac.rotulo) : `Pacote de ${pac.aulas} aulas · início ${dataBr(pac.inicio)}`}</small>
    </div>
    <div class="pix-qr" role="img" aria-label="QR Code Pix de ${brl(pac.valor)}">${qrSvg(codigo)}</div>
    <ol class="pix-steps">
      <li>Abra o app do seu banco e escolha <b>Pix → Ler QR Code</b> ou <b>Pix Copia e Cola</b>.</li>
      <li>O valor já vem preenchido. Confira o recebedor: <b>${esc(pix.nome)}</b> · <span class="nowrap">${esc(chaveMascarada(pix.chave))}</span>.</li>
      <li>Depois de pagar, toque em <b>Já paguei</b>.</li>
    </ol>
    <label class="pix-label" for="pix-code-${esc(pac.id)}">Pix Copia e Cola</label>
    <textarea class="input pix-code" id="pix-code-${esc(pac.id)}" readonly rows="3">${esc(codigo)}</textarea>
    <div class="pix-actions">
      <button class="btn btn-soft" type="button" data-copy>${icon("copy")}Copiar código</button>
      <button class="btn btn-primary" type="button" data-paguei>${icon("check")}Já paguei</button>
    </div>
  </section>`;
}

async function render() {
  let r = null, pix = null;
  try { [r, pix] = await Promise.all([meuResumo(p.id), lerPix().catch(() => null)]); } catch (err) { toast(friendlyError(err)); }
  const pagar = !r ? [] : r.mensal ? (r.aberta ? [comoPacote(r.aberta, p.id)] : []) : r.naoPagos;
  $("sub").textContent = r?.mensal ? "Sua mensalidade." : "Seu pacote de aulas.";
  $("hist-title").textContent = r?.mensal ? "Histórico de mensalidades" : "Histórico de pacotes";
  $("atual").innerHTML = cartaoAtual(r, { aluno: true })
    + pagar.map((pac) => caixaPix(pac, pix)).join("")
    + (r?.mensal
      ? `<p class="hint fin-rule">Você paga um valor fixo por mês. Faltas ou avisos em cima da hora contam como aula dada; aulas desmarcadas com antecedência podem ser reagendadas.</p>`
      : `<p class="hint fin-rule">Cada aula dada é descontada do pacote. Faltas ou avisos em cima da hora também contam como aula dada; aulas desmarcadas com antecedência podem ser reagendadas.</p>`);
  $("hist").innerHTML = historico(r);
}

if (p) {
  $("logout").addEventListener("click", logout);
  await render();
  if (location.hash === "#pix") document.getElementById("pix")?.scrollIntoView({ behavior: "smooth" });

  $("atual").addEventListener("click", async (e) => {
    const box = e.target.closest(".pix-box");
    if (!box) return;
    if (e.target.closest("[data-copy]")) {
      const ta = box.querySelector(".pix-code");
      try { await navigator.clipboard.writeText(ta.value); }
      catch { ta.select(); document.execCommand("copy"); }
      toast("Código Pix copiado. Cole no app do seu banco.");
      return;
    }
    const b = e.target.closest("[data-paguei]");
    if (!b) return;
    if (!confirm("Confirma que você já fez o Pix? A teacher Isabella vai conferir o pagamento.")) return;
    b.disabled = true;
    try {
      if (box.dataset.mes) await informarMensalidade(p.id, box.dataset.mes, Number(box.dataset.valor));
      else await informarPagamento(box.dataset.pac);
      toast("Obrigado! Pagamento informado à teacher Isabella.");
      await render();
      avisoPendencia(p);
    } catch (err) { b.disabled = false; toast(friendlyError(err)); }
  });
}
