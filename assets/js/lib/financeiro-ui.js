// ============================================================
// Peças visuais do financeiro (usadas pela professora e pelo aluno).
// ============================================================
import { brl } from "./financeiro-api.js";
import { deTexto } from "./agenda-api.js";
import { esc } from "./questoes.js";
import { nomeMes, nomeMesCurto } from "./mensal-api.js";

export const dataBr = (s) => (s ? deTexto(s.slice(0, 10)).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "");
export const diaMes = (s) => deTexto(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });

/** Barra com uma casinha por aula (até 24) ou contínua. */
export function barra(p) {
  if (p.aulas <= 24) {
    return `<div class="pk-cells" style="--n:${p.aulas}" aria-hidden="true">${Array.from({ length: p.aulas }, (_, i) => {
      const a = p.consumidas[i];
      return `<i class="${a ? (a.status === "falta" ? "miss" : "used") : ""}"></i>`;
    }).join("")}</div>`;
  }
  return `<div class="pk-bar" aria-hidden="true"><i style="width:${Math.round((p.usadas / p.aulas) * 100)}%"></i></div>`;
}

export function seloPagamento(p) {
  return p.pago ? `<span class="tag pub">Pago</span>` : `<span class="tag bad">Pagamento pendente</span>`;
}

/**
 * Cartão do pacote atual a partir do resumo de um aluno.
 * opts.aluno = true muda os textos para o aluno ("fale com a profa").
 */
/** Cartão do aluno mensal: em dia ou em atraso, vencimento e aulas do mês. */
export function cartaoMensal(r, { aluno = false } = {}) {
  const pl = r.plano;
  const st = r.emDia
    ? `<span class="tag pub">Em dia</span>`
    : `<span class="tag bad">Em atraso · ${r.atrasadas.map((l) => nomeMesCurto(l.mes)).join(", ")}</span>`;
  return `<div class="pk-card ${r.pendente ? "is-pending" : ""}">
    <div class="pk-top">
      <div class="pk-count"><b>${brl(pl.valor)}</b><span>por mês</span></div>
      ${st}
    </div>
    <p class="pk-meta">Mensal · vence todo dia ${pl.dia}${aluno ? "" : ` · ${pl.aulas} aula(s) por mês`}</p>
    <p class="pk-meta">${r.emDia ? `Próximo vencimento: <b>${dataBr(r.proximo)}</b>` : `Vencida desde <b>${dataBr(r.atrasadas[0].venc)}</b>${r.atrasadas.length > 1 ? ` · ${r.atrasadas.length} meses` : ""}`}
      · ${aluno ? `Aulas que você já teve neste mês: <b>${r.aulasMes}</b>` : `Aulas neste mês: <b>${r.aulasMes} de ${pl.aulas}</b>`}</p>
    ${r.pendente && aluno && !r.emAnalise.length ? `<p class="pk-warn">Mensalidade em atraso. Faça contato com a teacher Isabella.</p>` : ""}
    ${!aluno && r.emAnalise.length ? `<p class="pk-warn info">Aluno informou o pagamento de ${nomeMes(r.emAnalise[0].mes)} em ${dataBr(r.emAnalise[0].aviso_pagamento)}. Confira no banco e toque em “Marcar como pago”.</p>` : ""}
  </div>`;
}

export function cartaoAtual(r, { aluno = false } = {}) {
  if (r?.mensal) return cartaoMensal(r, { aluno });
  if (!r || r.situacao === "sem") {
    return `<div class="pk-card is-empty">
      <strong>Nenhum pacote ativo</strong>
      <p class="hint">${aluno ? "Fale com a teacher Isabella para começar seu pacote de aulas." : "Crie o primeiro pacote deste aluno."}</p>
    </div>`;
  }
  const p = r.atual;
  // aulas dadas sem nenhum pacote criado ainda
  if (!p) {
    return `<div class="pk-card is-pending">
      <strong>Nenhum pacote ativo</strong>
      <p class="pk-warn">${r.semPacote.length} aula(s) dada(s) sem pacote${aluno ? ". Fale com a teacher Isabella." : " — crie um pacote."}</p>
    </div>`;
  }
  const avisos = [];
  if (r.semPacote.length) avisos.push(`<p class="pk-warn">${r.semPacote.length} aula(s) dada(s) além do pacote${aluno ? ". Fale com a teacher Isabella para renovar." : " — crie um novo pacote."}</p>`);
  else if (r.situacao === "acabou") avisos.push(`<p class="pk-warn soft">Pacote concluído${aluno ? ". Fale com a teacher Isabella para renovar." : " — hora de renovar."}</p>`);
  return `<div class="pk-card ${r.pendente ? "is-pending" : ""}">
    <div class="pk-top">
      <div class="pk-count"><b>${p.restantes}</b><span>aula${p.restantes === 1 ? "" : "s"} restante${p.restantes === 1 ? "" : "s"}</span></div>
      ${seloPagamento(p)}
    </div>
    ${barra(p)}
    <p class="pk-meta">${p.usadas} de ${p.aulas} aulas usadas · desde ${dataBr(p.inicio)} · ${brl(p.valor)}</p>
    ${avisos.join("")}
    ${aluno && !p.pago ? (p.aviso_pagamento
      ? `<p class="pk-warn soft">Pagamento informado. Aguardando a confirmação da teacher.</p>`
      : `<a class="btn btn-primary pk-pay" href="aluno-financeiro.html#pix">Pagar ${brl(p.valor)} com Pix</a>`) : ""}
    ${!aluno && r.emAnalise?.length ? `<p class="pk-warn info">Aluno informou o pagamento em ${dataBr(r.emAnalise[0].aviso_pagamento)}. Confira no banco e toque em “Marcar como pago”.</p>` : ""}
  </div>`;
}

/** Lista de pacotes (histórico), do mais novo para o mais antigo. */
export function historico(r, { acoes = false } = {}) {
  if (r?.mensal) {
    return r.linhas.length ? r.linhas.map((l) => `
      <div class="pk-row ${!l.pago && l.vencido ? "is-over" : ""}">
        <div class="pk-row-head"><strong>${nomeMes(l.mes)} · ${brl(l.valor)}</strong>
          ${l.pago ? `<span class="tag pub">Pago</span>` : l.aviso_pagamento ? `<span class="tag">Pagamento informado</span>` : l.vencido ? `<span class="tag bad">Em atraso</span>` : `<span class="tag">A vencer</span>`}</div>
        <p class="pk-meta">Vencimento ${dataBr(l.venc)}${l.pago && l.pago_em ? ` · pago em ${dataBr(l.pago_em)}` : ""}</p>
        ${acoes ? `<div class="hw-actions">${l.pago
          ? `<button class="act" type="button" data-mes="${l.mes}" data-valor="${l.valor}" data-v="0">Marcar como não pago</button>`
          : `<button class="act" type="button" data-mes="${l.mes}" data-valor="${l.valor}" data-v="1">Marcar como pago</button>`}</div>` : ""}
      </div>`).join("") : `<p class="hint">Nenhuma mensalidade ainda.</p>`;
  }
  if (!r?.pacotes.length) return `<p class="hint">Nenhum pacote ainda.</p>`;
  const extra = r.semPacote.length ? `<div class="pk-row is-over">
      <div class="pk-row-head"><strong>Aulas sem pacote</strong><span class="tag bad">${r.semPacote.length} aula(s)</span></div>
      <div class="pk-dates">${r.semPacote.map((a) => `<span class="${a.status === "falta" ? "miss" : ""}">${diaMes(a.data)}</span>`).join("")}</div>
    </div>` : "";
  return extra + [...r.pacotes].reverse().map((p) => `
    <div class="pk-row">
      <div class="pk-row-head">
        <strong>${p.aulas} aulas · ${brl(p.valor)}</strong>
        ${seloPagamento(p)}
      </div>
      <p class="pk-meta">Início ${dataBr(p.inicio)} · ${p.usadas} de ${p.aulas} usadas${p.restantes ? ` · ${p.restantes} restante(s)` : " · concluído"}${p.pago && p.pago_em ? ` · pago em ${dataBr(p.pago_em)}` : ""}${p.obs ? ` · ${esc(p.obs)}` : ""}</p>
      ${p.consumidas.length ? `<div class="pk-dates" aria-label="Aulas consumidas">${p.consumidas.map((a) => `<span class="${a.status === "falta" ? "miss" : ""}" title="${a.status === "falta" ? "Falta" : "Aula dada"}">${diaMes(a.data)}</span>`).join("")}</div>` : ""}
      ${acoes ? `<div class="hw-actions">
        <button class="act" type="button" data-pago="${p.id}" data-v="${p.pago ? "0" : "1"}">${p.pago ? "Marcar como pendente" : "Marcar como pago"}</button>
        <button class="act primary" type="button" data-edit="${p.id}">Editar</button>
        <button class="act danger" type="button" data-del="${p.id}">Excluir</button>
      </div>` : ""}
    </div>`).join("");
}
