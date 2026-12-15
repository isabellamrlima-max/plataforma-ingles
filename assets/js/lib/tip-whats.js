// ============================================================
// Enviar uma Tip (ou aviso) pelo WhatsApp: mensagem pronta e editável,
// para um grupo (escolhe a conversa) ou para cada aluno (com o nome dele).
// A teacher só aperta enviar no WhatsApp.
// ============================================================
import { renderAvatar, toast } from "./core.js";
import { esc, icon } from "./questoes.js";
import { ICONE_WHATS } from "./whats-ui.js";
import { FIREBASE_CONFIG } from "../config.js";

/** Link para compartilhar: o WhatsApp mostra a prévia com o título e a foto da Tip, e o toque leva à Tip no app. */
export const linkCompartilhar = (id) => FIREBASE_CONFIG?.projectId
  ? `https://southamerica-east1-${FIREBASE_CONFIG.projectId}.cloudfunctions.net/tip/${encodeURIComponent(id)}`
  : `${SITE}aluno-tips.html#post-${id}`;

const SITE = "https://ispeakbyisabella.com.br/";
const primeiro = (n) => String(n || "").trim().split(/\s+/)[0] || "";

/** Telefone do cadastro → número para o wa.me (Brasil: acrescenta 55). */
export function numeroWhats(tel) {
  let d = String(tel || "").replace(/\D/g, "");
  if (!d) return "";
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 10 || d.length === 11) d = "55" + d;
  return d.length >= 12 && d.length <= 15 ? d : "";
}

// "Assistir à cena de Friends" → "assista à cena de Friends" (convite no imperativo)
const IMPERATIVO = { assistir: "assista", ver: "veja", ouvir: "ouça", escutar: "escute", ler: "leia", jogar: "jogue", fazer: "faça", praticar: "pratique", acessar: "acesse", baixar: "baixe", conferir: "confira" };
function conviteDoLink(t) {
  const txt = String(t || "").trim();
  if (!txt) return "";
  const [v, ...resto] = txt.split(/\s+/);
  const imp = IMPERATIVO[v.toLowerCase()];
  return imp ? [imp, ...resto].join(" ") : `confira: ${txt}`;
}

/** Texto da mensagem (sem saudação): convite curto e o link — o conteúdo fica no app. */
export function mensagemTip(post, teacher = "Isabella") {
  const link = post.publicado ? linkCompartilhar(post.id) : `${SITE}aluno-tips.html#post-${post.id}`;
  const titulo = String(post.titulo || "").trim();
  if (post.tipo === "aviso") return `📣 Tem aviso novo da Teacher ${teacher} no app${titulo ? `: *${titulo}*` : ""}.\n\nVeja aqui 👉 ${link}`;
  const extra = post.link ? conviteDoLink(post.link_texto) || "veja o conteúdo da Tip" : "";
  return `Check out this week’s tip: *${titulo}*\n${link}\nTire suas dúvidas${extra ? `, ${extra}` : ""} e participe do desafio da semana.\nHope you enjoy it!`;
}

/** Imagem da Tip como arquivo (para compartilhar junto com o texto). */
async function arquivoDaImagem(src) {
  if (!src) return null;
  try {
    const b = await (await fetch(src)).blob();
    const ext = (b.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
    return new File([b], `tip-da-semana.${ext}`, { type: b.type || "image/jpeg" });
  } catch { return null; }
}

let dlg = null;
function montar() {
  if (dlg) return dlg;
  dlg = document.createElement("dialog");
  dlg.className = "sheet whats-dlg";
  dlg.innerHTML = `
    <div class="sheet-head">
      <div><span class="eyebrow">WhatsApp</span><h2 class="tw-title">Enviar pelo WhatsApp</h2></div>
      <button class="icon-x" type="button" data-close aria-label="Fechar">${icon("x")}</button>
    </div>
    <div class="pv-body">
      <p class="alert warn show tw-oculta" hidden>Esta publicação está <b>oculta</b>: os alunos não conseguem abrir o link até você publicá-la.</p>
      <div class="tw-img" hidden>
        <img alt="Imagem da Tip">
        <div>
          <b>Com a imagem da Tip</b>
          <small class="tw-img-dica">Abre o compartilhar do celular: escolha o WhatsApp e a conversa ou grupo. A imagem vai com o texto como legenda.</small>
          <button class="btn-whats tw-share" type="button">${ICONE_WHATS}Enviar com a imagem</button>
          <a class="act tw-baixar" download="tip-da-semana.jpg" href="#" hidden>${icon("download")}Baixar imagem</a>
        </div>
      </div>
      <label class="lbl" for="tw-texto">Mensagem <small class="hint">(pode editar antes de enviar)</small></label>
      <textarea id="tw-texto" class="tw-texto" rows="9"></textarea>
      <div class="tw-grupo">
        <a class="btn-whats tw-ir" href="#" target="_blank" rel="noopener">${ICONE_WHATS}<span class="tw-ir-txt">Enviar para um grupo ou conversa</span></a>
        <button class="act" type="button" data-copiar>${icon("copy")}Copiar</button>
      </div>
      <span class="lbl" style="margin-top:18px;display:block">Ou para cada aluno, com o nome</span>
      <input class="tw-busca" type="search" placeholder="Buscar aluno…" aria-label="Buscar aluno">
      <div class="whats-lista tw-lista"></div>
      <p class="hint" style="margin-top:12px">Com telefone no cadastro, “Abrir conversa” já abre o chat do aluno. Sem telefone, você escolhe a conversa no WhatsApp. A mensagem leva só o convite e o link: o texto, as fotos e os comentários ficam no app.</p>
    </div>`;
  document.body.appendChild(dlg);
  dlg.querySelector("[data-close]").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  return dlg;
}

/** Abre a janela para a publicação `post`. alunos = [{id, nome, telefone, avatar_url}]; imagem = endereço da imagem da Tip */
export async function abrirTipWhats(post, alunos, teacher = "Isabella", imagem = "") {
  const d = montar();
  const ta = d.querySelector(".tw-texto");
  const lista = (alunos || []).filter((a) => !String(a.id).startsWith("ext_")).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const enviados = new Set();
  ta.value = mensagemTip(post, teacher);
  d.querySelector(".tw-title").textContent = `${post.tipo === "aviso" ? "Aviso" : "Tip"} pelo WhatsApp`;
  d.querySelector(".tw-oculta").hidden = !!post.publicado;
  d.querySelector(".tw-busca").value = "";
  d.querySelector(".tw-busca").hidden = lista.length < 6;

  const corpo = () => ta.value.trim();
  const paraAluno = (a) => `Oi, ${primeiro(a.nome)}! 👋\n\n${corpo()}`;
  const link = (texto, num = "") => `https://wa.me/${num}?text=${encodeURIComponent(texto)}`;
  const pintarLista = () => {
    const q = d.querySelector(".tw-busca").value.trim().toLowerCase();
    d.querySelector(".tw-lista").innerHTML = lista.filter((a) => !q || a.nome.toLowerCase().includes(q)).map((a) => {
      const num = numeroWhats(a.telefone);
      return `<div class="whats-row ${enviados.has(a.id) ? "is-sent" : ""}">
        <span class="avatar sm" data-av="${esc(a.id)}"></span>
        <span class="nome"><b>${esc(a.nome)}</b><small>${enviados.has(a.id) ? "aberto ✓" : num ? esc(a.telefone) : "sem telefone no cadastro"}</small></span>
        <span class="whats-acoes">
          <a class="btn-whats" data-aluno="${esc(a.id)}" href="${esc(link(paraAluno(a), num))}" target="_blank" rel="noopener">${ICONE_WHATS}${num ? "Abrir conversa" : "Escolher conversa"}</a>
        </span>
      </div>`;
    }).join("") || `<p class="hint">Nenhum aluno encontrado.</p>`;
    d.querySelectorAll(".tw-lista [data-av]").forEach((el) => { const a = lista.find((x) => x.id === el.dataset.av); if (a) renderAvatar(el, a); });
  };
  const atualizar = () => { d.querySelector(".tw-ir").href = link(corpo()); pintarLista(); };
  ta.oninput = () => { d.querySelector(".tw-ir").href = link(corpo()); clearTimeout(ta._t); ta._t = setTimeout(pintarLista, 300); };
  d.querySelector(".tw-busca").oninput = pintarLista;
  d.querySelector(".tw-lista").onclick = (e) => {
    const a = e.target.closest("[data-aluno]"); if (!a) return;
    // o texto pode ter mudado depois de pintar: garante a versão atual
    const al = lista.find((x) => x.id === a.dataset.aluno);
    if (al) a.href = link(paraAluno(al), numeroWhats(al.telefone));
    enviados.add(a.dataset.aluno);
    setTimeout(pintarLista, 50);
  };
  d.querySelector("[data-copiar]").onclick = async () => {
    try { await navigator.clipboard.writeText(corpo()); toast("Mensagem copiada. Cole no grupo ou na conversa."); }
    catch { toast("Não deu para copiar. Use “Enviar para um grupo ou conversa”."); }
  };
  // com imagem: compartilhar do celular (WhatsApp recebe imagem + legenda)
  const bloco = d.querySelector(".tw-img");
  bloco.hidden = !imagem;
  d.querySelector(".tw-ir-txt").textContent = imagem ? "Enviar só o texto" : "Enviar para um grupo ou conversa";
  if (imagem) {
    bloco.querySelector("img").src = imagem;
    const arq = await arquivoDaImagem(imagem);
    const pode = !!(arq && navigator.canShare && navigator.canShare({ files: [arq] }));
    const share = d.querySelector(".tw-share"), baixar = d.querySelector(".tw-baixar");
    share.hidden = !pode;
    baixar.hidden = pode;
    baixar.href = imagem;
    d.querySelector(".tw-img-dica").textContent = pode
      ? "Abre o compartilhar do celular: escolha o WhatsApp e a conversa ou grupo. A imagem vai com o texto como legenda."
      : "Neste aparelho não dá para mandar a imagem direto. Baixe a imagem, anexe no WhatsApp e cole o texto (use “Copiar”).";
    share.onclick = async () => {
      try { await navigator.share({ files: [arq], text: corpo() }); }
      catch (err) { if (err?.name !== "AbortError") toast("Não deu para compartilhar. Baixe a imagem e cole o texto."); }
    };
  }
  atualizar();
  d.showModal();
}
