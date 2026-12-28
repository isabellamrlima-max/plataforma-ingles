import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { postsPublicados, imgSrc, formatarTexto } from "../lib/mural-api.js";
import { esc, icon } from "../lib/questoes.js";
import { instalarComentarios } from "../lib/comentarios-ui.js";

setTitle("Tips e Avisos");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("aluno");
const dataBr = (s) => (s ? new Date(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" }) : "");

if (p) {
  $("logout").addEventListener("click", logout);
  let posts = [];
  try { posts = await postsPublicados(); } catch (err) { toast(friendlyError(err)); }
  const avisos = posts.filter((x) => x.tipo === "aviso");
  const tips = posts.filter((x) => x.tipo === "tip");

  $("sec-avisos").hidden = !avisos.length;
  $("avisos").innerHTML = avisos.map((x) => `
    <article class="aviso-card" id="post-${esc(x.id)}">
      <span class="aviso-ico">${icon("megaphone")}</span>
      <div><small>${dataBr(x.publicado_em)}</small><h3>${esc(x.titulo)}</h3><div class="post-text">${formatarTexto(x.texto)}</div></div>
    </article>`).join("");

  $("list").innerHTML = tips.length ? tips.map((x) => `
    <article class="post-card tip" id="post-${esc(x.id)}">
      <div class="post-top"><span class="post-kind tip">${icon("bulb")}Tip</span><span class="hint">${dataBr(x.publicado_em)}</span></div>
      <h3 class="post-title">${esc(x.titulo)}</h3>
      ${x.imagem ? `<img class="post-img" src="${esc(imgSrc(x.imagem))}" alt="" loading="lazy">` : ""}
      ${x.texto ? `<div class="post-text">${formatarTexto(x.texto)}</div>` : ""}
      ${x.link ? `<a class="btn btn-soft post-link-btn" href="${esc(x.link)}" target="_blank" rel="noopener">${icon("link")}${esc(x.link_texto || "Abrir link")}</a>` : ""}
      <section class="cmts" data-cmts="${esc(x.id)}" aria-label="Comentários"></section>
    </article>`).join("")
    : `<div class="empty"><strong>Nenhuma Tip ainda</strong>Quando a teacher publicar uma Tip, ela aparece aqui e o sininho avisa você.</div>`;

  if (tips.length) instalarComentarios(p, $("list")).catch(() => {});

  // Veio do sininho: destaca a publicação
  const irParaPost = () => {
    const alvo = /^#post-/.test(location.hash) && document.querySelector(location.hash);
    if (alvo) { alvo.classList.add("is-target"); alvo.scrollIntoView({ behavior: "smooth", block: "start" }); }
  };
  irParaPost(); addEventListener("hashchange", irParaPost);
}
