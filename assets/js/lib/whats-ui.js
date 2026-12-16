// ============================================================
// WhatsApp semiautomático: janela com um botão por aluno que abre o
// WhatsApp com a mensagem pronta. A professora só aperta enviar.
// tipo: "agendada" | "confirmar" | "link"
// ============================================================
import { renderAvatar, toast, getProfile } from "./core.js";
import { LINK_TIPS } from "../config.js";
import { esc, icon } from "./questoes.js";
import { mensagens, linkDaAula, lerSala, numeroWhats } from "./rotina-api.js";

/** Abre o WhatsApp com a mensagem pronta e deixa a professora escolher a conversa (aluno ou grupo). */
const linkEscolher = (texto) => `https://wa.me/?text=${encodeURIComponent(texto)}`;

export const ICONE_WHATS = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.8-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3c-.2.3-.9.9-.9 2.2s1 2.6 1.1 2.7c.1.2 1.9 2.9 4.6 4.1 1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.4-.3z"/></svg>`;
const TITULOS = { agendada: "Avisar que a aula foi agendada", confirmar: "Pedir confirmação", link: "Enviar o link da aula" };

let dlg = null;
function montar() {
  if (dlg) return dlg;
  dlg = document.createElement("dialog");
  dlg.className = "sheet whats-dlg";
  dlg.innerHTML = `
    <div class="sheet-head">
      <div><span class="eyebrow">WhatsApp</span><h2 class="wd-title"></h2></div>
      <button class="icon-x" type="button" data-close aria-label="Fechar">${icon("x")}</button>
    </div>
    <div class="pv-body">
      <span class="lbl">Mensagem</span>
      <p class="whats-previa wd-previa"></p>
      <div class="whats-lista wd-lista" style="margin-top:14px"></div>
      <p class="hint wd-dica" style="margin-top:12px">“Abrir conversa” abre o WhatsApp do aluno com a mensagem pronta (sem telefone no cadastro: “Escolher conversa”). É só apertar enviar. “Copiar” copia o texto para colar onde quiser.</p>
    </div>`;
  document.body.appendChild(dlg);
  dlg.querySelector("[data-close]").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  return dlg;
}

/** Abre a janela para a aula `aula`. alunos = lista básica com nome e telefone. */
export async function abrirWhats(aula, alunos, tipo = "agendada") {
  const d = montar();
  const quem = aula.alunos.map((uid) => alunos.find((a) => a.id === uid) || { id: uid, nome: "Aluno" });
  // link: o da aula ("Local ou link") > o link próprio do aluno > o link geral
  let geral = "";
  const linkDe = (a) => linkDaAula(aula, a.sala || geral);
  if (tipo === "link") {
    geral = await lerSala().catch(() => "");
    if (quem.some((a) => !linkDe(a))) { toast("Cadastre o link do Teams do aluno (ou o link geral) na Agenda, em “Sala Teams”."); return; }
  }
  // aluno sem app confirma pelo próprio WhatsApp (Sim / Não), sem link do app
  const ext = (a) => String(a.id).startsWith("ext_");
  const fone = tipo === "confirmar" && quem.some(ext) ? ((await getProfile().catch(() => null))?.telefone || "") : "";
  const texto = (a) => (tipo === "link" ? mensagens.link(a, aula, linkDe(a))
    : tipo === "confirmar" && ext(a) ? mensagens.confirmarWhats(a, aula, fone, fone && LINK_TIPS ? LINK_TIPS.replace(/\/$/, "") : "") : mensagens[tipo](a, aula));
  d.querySelector(".wd-title").textContent = TITULOS[tipo];
  d.querySelector(".wd-previa").textContent = texto(quem[0]);
  d.querySelector(".wd-lista").innerHTML = quem.map((a) => {
    const num = numeroWhats(a.telefone);
    const url = num ? `https://wa.me/${num}?text=${encodeURIComponent(texto(a))}` : linkEscolher(texto(a));
    const conf = aula.confirmacoes?.[a.id];
    return `<div class="whats-row">
      <span class="avatar sm" data-av="${esc(a.id)}"></span>
      <span class="nome"><b>${esc(a.nome)}</b><small>${conf ? (conf === "confirmada" ? "confirmou ✓" : "pediu para remarcar") : num ? esc(a.telefone) : "sem telefone: escolha a conversa"}</small></span>
      <span class="whats-acoes">
        <button class="act" type="button" data-copiar="${esc(a.id)}">${icon("copy")}Copiar</button>
        <a class="btn-whats" href="${esc(url)}" target="_blank" rel="noopener">${ICONE_WHATS}${num ? "Abrir conversa" : "Escolher conversa"}</a>
      </span>
    </div>`;
  }).join("");
  d.querySelectorAll("[data-av]").forEach((el) => { const a = quem.find((x) => x.id === el.dataset.av); if (a) renderAvatar(el, a); });
  d.querySelectorAll("[data-copiar]").forEach((b) => b.addEventListener("click", async () => {
    const a = quem.find((x) => x.id === b.dataset.copiar);
    try { await navigator.clipboard.writeText(texto(a)); toast("Mensagem copiada. Cole no grupo ou na conversa."); }
    catch { toast("Não deu para copiar. Use “Escolher conversa”."); }
  }));
  d.showModal();
}
