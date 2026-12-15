// ============================================================
// Enviar uma Tip (ou aviso) pelo WhatsApp: mensagem pronta e editável,
// para um grupo (escolhe a conversa) ou para cada aluno (com o nome dele).
// A teacher só aperta enviar no WhatsApp.
// ============================================================
import { renderAvatar, toast } from "./core.js";
import { esc, icon } from "./questoes.js";
import { ICONE_WHATS } from "./whats-ui.js";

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

/** Texto da mensagem (sem saudação). */
export function mensagemTip(post, teacher = "Isabella") {
  const aviso = post.tipo === "aviso";
  const texto = String(post.texto || "").trim();
  const partes = [
    `${aviso ? "📣" : "💡"} *${aviso ? "Aviso" : "Tip"} da Teacher ${teacher}*`,
    `*${String(post.titulo || "").trim()}*`,
  ];
  if (texto) partes.push("", texto.length > 1200 ? texto.slice(0, 1199) + "…" : texto);
  if (post.link) partes.push("", `🔗 ${post.link_texto ? `${post.link_texto}: ` : ""}${post.link}`);
  partes.push("", `${aviso ? "Veja no app" : "Veja no app, reaja e comente"} 👉 ${SITE}aluno-tips.html#post-${post.id}`);
  return partes.join("\n");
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
      <label class="lbl" for="tw-texto">Mensagem <small class="hint">(pode editar antes de enviar)</small></label>
      <textarea id="tw-texto" class="tw-texto" rows="9"></textarea>
      <div class="tw-grupo">
        <a class="btn-whats tw-ir" href="#" target="_blank" rel="noopener">${ICONE_WHATS}Enviar para um grupo ou conversa</a>
        <button class="act" type="button" data-copiar>${icon("copy")}Copiar</button>
      </div>
      <span class="lbl" style="margin-top:18px;display:block">Ou para cada aluno, com o nome</span>
      <input class="tw-busca" type="search" placeholder="Buscar aluno…" aria-label="Buscar aluno">
      <div class="whats-lista tw-lista"></div>
      <p class="hint" style="margin-top:12px">Com telefone no cadastro, “Abrir conversa” já abre o chat do aluno. Sem telefone, você escolhe a conversa no WhatsApp. Fotos não vão pela mensagem: o aluno vê no app pelo link.</p>
    </div>`;
  document.body.appendChild(dlg);
  dlg.querySelector("[data-close]").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  return dlg;
}

/** Abre a janela para a publicação `post`. alunos = [{id, nome, telefone, avatar_url}] */
export function abrirTipWhats(post, alunos, teacher = "Isabella") {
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
  atualizar();
  d.showModal();
}
