// ============================================================
// WhatsApp semiautomático: janela com um botão por aluno que abre o
// WhatsApp com a mensagem pronta. A professora só aperta enviar.
// tipo: "agendada" | "confirmar" | "link"
// ============================================================
import { renderAvatar, toast } from "./core.js";
import { esc, icon } from "./questoes.js";
import { mensagens, linkDaAula, lerSala } from "./rotina-api.js";
import { LINK_BOARD } from "../config.js";

/** Link curto do Board do aluno (com prévia no WhatsApp); sem o domínio, o endereço do próprio app. */
export const linkBoard = (id) => LINK_BOARD ? `${LINK_BOARD.replace(/\/$/, "")}/${encodeURIComponent(id)}` : new URL(`folha.html?id=${encodeURIComponent(id)}`, location.href).href;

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
      <span class="lbl wd-lbl">Mensagem</span>
      <p class="whats-previa wd-previa"></p>
      <div class="whats-lista wd-lista" style="margin-top:14px"></div>
      <p class="hint wd-dica" style="margin-top:12px">“Escolher conversa” abre o WhatsApp com a mensagem pronta: escolha o grupo ou a pessoa e aperte enviar. “Copiar” copia o texto para colar onde quiser.</p>
    </div>`;
  document.body.appendChild(dlg);
  dlg.querySelector("[data-close]").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  return dlg;
}

/** Mostra a mensagem pronta; sem ninguém para receber, esconde a prévia e a dica. */
function previa(d, texto) {
  d.querySelector(".wd-previa").textContent = texto;
  for (const c of [".wd-lbl", ".wd-previa", ".wd-dica"]) d.querySelector(c).hidden = !texto;
}

/** Abre a janela para a aula `aula`. alunos = lista básica com nome e telefone. */
export async function abrirWhats(aula, alunos, tipo = "agendada") {
  const d = montar();
  const quem = aula.alunos.map((uid) => alunos.find((a) => a.id === uid) || { id: uid, nome: "Aluno" });
  // link: o da aula ("Local ou link") > o link próprio do aluno > o link geral
  let geral = "";
  const linkDe = (a) => linkDaAula(aula, a.sala || geral);
  // aluno sem app confirma pelo próprio WhatsApp (Sim / Não), sem link do app
  const ext = (a) => String(a.id).startsWith("ext_");
  // link da aula: aluno do app recebe o link do Board dele (lá ele entra na aula ao vivo);
  // aluno sem app continua recebendo o link do Teams
  const boardDe = {};
  const falta = {}; // quem ainda não pode receber: { motivo, url, botao } — os outros da turma recebem normalmente
  if (tipo === "link") {
    if (quem.some((a) => !ext(a))) {
      const { todasAsFolhas, daAula, boardAtivo } = await import("./folhas-api.js");
      const fs = await todasAsFolhas().catch(() => null);
      if (!fs) { toast("Não consegui carregar os Boards. Confira a internet e tente de novo."); return; }
      const daqui = fs.filter((f) => daAula(f, aula.id) && !f.importado)
        .sort((x, y) => (y.aula === aula.id) - (x.aula === aula.id)); // o Board desta aula antes do que veio de outra
      for (const a of quem) if (!ext(a)) {
        const meus = daqui.filter((f) => f.aluno === a.id);
        boardDe[a.id] = meus.find(boardAtivo) || null;
        if (!boardDe[a.id]) falta[a.id] = meus[0]
          ? { motivo: "o Board desta aula já foi concluído: reabra para enviar", url: `folha.html?id=${encodeURIComponent(meus[0].id)}`, botao: "Abrir Board" }
          : { motivo: "ainda não tem Board nesta aula", url: `prof-materiais.html?aula=${encodeURIComponent(aula.id)}`, botao: "Usar Board" };
      }
    }
    if (quem.some(ext)) {
      geral = await lerSala().catch(() => "");
      for (const a of quem) if (ext(a) && !linkDe(a)) falta[a.id] = { motivo: "falta o link do Teams: cadastre em “Sala Teams”", url: "prof-agenda.html", botao: "Abrir Agenda" };
    }
  }
  const texto = (a) => (tipo === "link" ? (boardDe[a.id] ? mensagens.board(boardDe[a.id], linkBoard(boardDe[a.id].id)) : mensagens.link(a, aula, linkDe(a)))
    : tipo === "confirmar" && ext(a) ? mensagens.confirmarWhats(a, aula) : mensagens[tipo](a, aula));
  d.querySelector(".wd-title").textContent = TITULOS[tipo];
  const pronto = quem.find((a) => !falta[a.id]);
  previa(d, pronto ? texto(pronto) : "");
  d.querySelector(".wd-lista").innerHTML = quem.map((a) => {
    const f = falta[a.id];
    if (f) return `<div class="whats-row">
      <span class="avatar sm" data-av="${esc(a.id)}"></span>
      <span class="nome"><b>${esc(a.nome)}</b><small>${esc(f.motivo)}</small></span>
      <span class="whats-acoes"><a class="act primary" href="${esc(f.url)}">${esc(f.botao)}</a></span>
    </div>`;
    const url = linkEscolher(texto(a)); // sempre escolher a conversa: a teacher manda nos grupos
    const conf = aula.confirmacoes?.[a.id];
    return `<div class="whats-row">
      <span class="avatar sm" data-av="${esc(a.id)}"></span>
      <span class="nome"><b>${esc(a.nome)}</b><small>${conf ? (conf === "confirmada" ? "confirmou ✓" : "pediu para remarcar") : "mensagem com o nome do aluno"}</small></span>
      <span class="whats-acoes">
        <button class="act" type="button" data-copiar="${esc(a.id)}">${icon("copy")}Copiar</button>
        <a class="btn-whats" href="${esc(url)}" target="_blank" rel="noopener">${ICONE_WHATS}Escolher conversa</a>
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

/** Envia o Board de cada aluno (a cópia dele) pelo WhatsApp. folhas = Boards dos alunos (um por linha). */
export function abrirBoardWhats(folhas) {
  const d = montar();
  const lista = (folhas || []).filter((f) => f && f.aluno);
  if (!lista.length) { toast("Nenhum Board de aluno para enviar."); return; }
  const texto = (f) => mensagens.board(f, linkBoard(f.id));
  d.querySelector(".wd-title").textContent = lista.length > 1 ? "Enviar os Boards" : "Enviar o Board";
  previa(d, texto(lista[0]));
  d.querySelector(".wd-lista").innerHTML = lista.map((f) => `<div class="whats-row">
      <span class="avatar sm" data-av="${esc(f.aluno)}"></span>
      <span class="nome"><b>${esc(f.aluno_nome || "Aluno")}</b><small>${esc(f.titulo)}</small></span>
      <span class="whats-acoes">
        <button class="act" type="button" data-copiar="${esc(f.id)}">${icon("copy")}Copiar</button>
        <a class="btn-whats" href="${esc(linkEscolher(texto(f)))}" target="_blank" rel="noopener">${ICONE_WHATS}Escolher conversa</a>
      </span>
    </div>`).join("");
  d.querySelectorAll("[data-av]").forEach((el) => { const f = lista.find((x) => x.aluno === el.dataset.av); if (f) renderAvatar(el, { id: f.aluno, nome: f.aluno_nome || "Aluno" }); });
  d.querySelectorAll("[data-copiar]").forEach((b) => b.addEventListener("click", async () => {
    const f = lista.find((x) => x.id === b.dataset.copiar);
    try { await navigator.clipboard.writeText(texto(f)); toast("Mensagem copiada. Cole no grupo ou na conversa."); }
    catch { toast("Não deu para copiar. Use “Escolher conversa”."); }
  }));
  d.showModal();
}
