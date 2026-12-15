import { requireRole, logout, toast, friendlyError, registerSW, setTitle, setUnsaved } from "../lib/core.js";
import { listarPosts, salvarPost, alternarPublicado, excluirPost, enviarImagem, imgSrc, formatarTexto, ehLinkValido, TIPOS_POST } from "../lib/mural-api.js";
import { esc, icon } from "../lib/questoes.js";
import { instalarComentarios } from "../lib/comentarios-ui.js";
import { sincronizarAlunos } from "../lib/comunidade-api.js";
import { listarAlunosBasico } from "../lib/alunos-api.js";
import { ICONE_WHATS } from "../lib/whats-ui.js";

let comentariosUi = null;
const abertos = new Set(); // publicações com o texto todo à mostra

setTitle("Tips e Avisos");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("professora");

let posts = [];
let filtro = "";
let editando = null;     // post em edição
let tipo = "tip";
let arquivo = null;      // imagem nova escolhida (ainda não enviada)
let imagemAtual = null;  // "img:<id>" já salva

const dataBr = (s) => (s ? new Date(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).replace(".", "") : "");

function setTipo(t) {
  tipo = t;
  document.querySelectorAll(".seg-btn").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.tipo === t)));
  document.querySelector(".tip-only").hidden = t !== "tip";
  $("tipo-hint").textContent = t === "tip"
    ? "Uma dica que fica no mural de Tips até você tirar."
    : "Um recado que aparece em destaque na página inicial dos alunos até você tirar.";
  $("p-titulo").placeholder = t === "tip" ? "Ex.: 5 podcasts para treinar o listening" : "Ex.: Recesso de fim de ano";
}

function mostrarImagem(src) {
  $("p-img-prev").hidden = !src;
  if (src) $("p-img-prev").src = src;
  $("p-img-rm").hidden = !src;
  $("img-label").textContent = src ? "Trocar imagem" : "Escolher imagem";
}

function render() {
  const lista = posts.filter((x) => !filtro || x.tipo === filtro);
  $("count").textContent = posts.length ? `${lista.length} de ${posts.length}` : "";
  $("list").innerHTML = lista.length ? lista.map((x) => `
    <article id="post-${esc(x.id)}" class="post-card ${x.tipo} ${x.publicado ? "" : "is-draft"} ${editando?.id === x.id ? "is-editing" : ""}">
      <div class="post-top">
        <span class="post-kind ${x.tipo}">${icon(x.tipo === "aviso" ? "megaphone" : "bulb")}${TIPOS_POST[x.tipo]}</span>
        <span class="hint">${x.publicado ? dataBr(x.publicado_em || x.criado_em) : "Rascunho · não visível"}</span>
      </div>
      <h3 class="post-title">${esc(x.titulo)}</h3>
      ${x.imagem ? `<img class="post-img" src="${esc(imgSrc(x.imagem))}" alt="">` : ""}
      ${x.texto ? `<div class="post-text ${abertos.has(x.id) ? "" : "clamp"}">${formatarTexto(x.texto)}</div>
        ${x.texto.length > 160 || x.texto.split("\n").length > 3 ? `<button type="button" class="ver-mais" data-mais="${x.id}">${abertos.has(x.id) ? "Ver menos" : "Ver texto completo"}</button>` : ""}` : ""}
      ${x.link ? `<a class="post-link" href="${esc(x.link)}" target="_blank" rel="noopener">${icon("link")}${esc(x.link_texto || x.link)}</a>` : ""}
      <div class="hw-actions">
        <button class="act primary" type="button" data-edit="${x.id}">${icon("edit")}Editar</button>
        <button class="act" type="button" data-pub="${x.id}">${x.publicado ? "Ocultar" : "Publicar"}</button>
        <button class="act act-whats" type="button" data-whats="${x.id}">${ICONE_WHATS}WhatsApp</button>
        <button class="act danger" type="button" data-del="${x.id}">${icon("trash")}Excluir</button>
      </div>
      ${x.tipo === "tip" && x.publicado ? `<section class="cmts" data-cmts="${esc(x.id)}" aria-label="Comentários dos alunos"></section>` : ""}
    </article>`).join("")
    : `<div class="empty"><strong>${posts.length ? "Nada neste filtro" : "Nenhuma publicação ainda"}</strong>${posts.length ? "Escolha “Todos”." : "Escreva a primeira dica ou aviso no formulário."}</div>`;
  comentariosUi?.montar();
}

async function carregar() {
  try { posts = await listarPosts(); } catch (err) { posts = []; toast(friendlyError(err)); }
  render();
}

function limpar() {
  editando = null; arquivo = null; imagemAtual = null;
  $("f-post").reset();
  $("p-pub").checked = true;
  setTipo("tip");
  mostrarImagem(null);
  $("t-form").textContent = "Nova publicação";
  $("p-save").textContent = "Publicar";
  $("p-cancel").hidden = true;
  $("p-alert").className = "alert";
  setUnsaved(false);
  render();
}

function editar(id) {
  const x = posts.find((y) => y.id === id);
  if (!x) return;
  editando = x; arquivo = null; imagemAtual = x.imagem;
  setTipo(x.tipo);
  $("p-titulo").value = x.titulo;
  $("p-texto").value = x.texto;
  $("p-link").value = x.link;
  $("p-link-txt").value = x.link_texto;
  $("p-pub").checked = x.publicado;
  mostrarImagem(x.imagem ? imgSrc(x.imagem) : null);
  $("t-form").textContent = `Editar ${TIPOS_POST[x.tipo].toLowerCase()}`;
  $("p-save").textContent = "Salvar";
  $("p-cancel").hidden = false;
  render();
  $("f-post").closest(".panel").scrollIntoView({ behavior: "smooth", block: "start" });
}

if (p) {
  $("logout").addEventListener("click", logout);
  setTipo("tip");
  await carregar();
  comentariosUi = await instalarComentarios(p, $("list")).catch(() => null);
  // veio do sininho (reação numa Tip): destaca a publicação
  const irParaPost = () => {
    const alvo = /^#post-/.test(location.hash) && document.querySelector(location.hash);
    if (alvo) { alvo.classList.add("is-target"); alvo.scrollIntoView({ behavior: "smooth", block: "start" }); }
  };
  irParaPost(); addEventListener("hashchange", irParaPost);
  // cartão público (nome e foto) dos alunos, para o @ funcionar com todos
  listarAlunosBasico().then(sincronizarAlunos).catch(() => {});

  document.querySelectorAll(".seg-btn").forEach((b) => b.addEventListener("click", () => setTipo(b.dataset.tipo)));
  $("f-post").addEventListener("input", () => setUnsaved(true));
  $("p-cancel").addEventListener("click", limpar);
  $("p-img").addEventListener("change", () => {
    const f = $("p-img").files[0];
    if (!f) return;
    if (!f.type.startsWith("image/")) return toast("Escolha um arquivo de imagem.");
    arquivo = f;
    mostrarImagem(URL.createObjectURL(f));
    setUnsaved(true);
  });
  $("p-img-rm").addEventListener("click", () => { arquivo = null; imagemAtual = null; $("p-img").value = ""; mostrarImagem(null); setUnsaved(true); });

  $("f-post").addEventListener("submit", async (e) => {
    e.preventDefault();
    const say = (m) => { $("p-alert").className = "alert err show"; $("p-alert").textContent = m; };
    const titulo = $("p-titulo").value.trim();
    const texto = $("p-texto").value.trim();
    const link = tipo === "tip" ? $("p-link").value.trim() : "";
    if (!titulo) return say("Escreva o título.");
    if (tipo === "aviso" && !texto) return say("Escreva o texto do aviso.");
    if (link && !ehLinkValido(link)) return say("O link precisa começar com https:// (copie do navegador).");
    const btn = $("p-save");
    btn.disabled = true;
    try {
      let imagem = tipo === "tip" ? imagemAtual : null;
      if (tipo === "tip" && arquivo) imagem = await enviarImagem(arquivo);
      await salvarPost({
        id: editando?.id, tipo, titulo, texto, imagem, link,
        link_texto: tipo === "tip" ? $("p-link-txt").value : "", publicado: $("p-pub").checked,
      }, editando);
      toast(editando ? "Publicação atualizada." : $("p-pub").checked ? "Publicado! Os alunos serão avisados pelo sininho." : "Rascunho salvo.");
      limpar();
      await carregar();
    } catch (err) { say(friendlyError(err)); }
    btn.disabled = false;
  });

  $("filtros").addEventListener("click", (e) => {
    const c = e.target.closest(".chip");
    if (!c) return;
    filtro = c.dataset.f;
    $("filtros").querySelectorAll(".chip").forEach((x) => x.setAttribute("aria-pressed", String(x === c)));
    render();
  });

  $("list").addEventListener("click", async (e) => {
    const mais = e.target.closest("[data-mais]");
    if (mais) {
      const id = mais.dataset.mais;
      abertos.has(id) ? abertos.delete(id) : abertos.add(id);
      const txt = mais.previousElementSibling;
      txt.classList.toggle("clamp", !abertos.has(id));
      mais.textContent = abertos.has(id) ? "Ver menos" : "Ver texto completo";
      return;
    }
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.edit) return editar(b.dataset.edit);
    if (b.dataset.whats) {
      const x = posts.find((y) => y.id === b.dataset.whats); if (!x) return;
      const [{ abrirTipWhats }, alunos] = await Promise.all([import("../lib/tip-whats.js"), listarAlunosBasico().catch(() => [])]);
      return abrirTipWhats(x, alunos, (p.nome || "Isabella").split(" ")[0], x.imagem ? imgSrc(x.imagem) : "");
    }
    const x = posts.find((y) => y.id === (b.dataset.pub || b.dataset.del));
    if (!x) return;
    try {
      if (b.dataset.pub) {
        await alternarPublicado(x);
        toast(x.publicado ? "Publicação oculta para os alunos." : "Publicado!");
      } else {
        if (!confirm(`Excluir “${x.titulo}”? Isso não pode ser desfeito.`)) return;
        await excluirPost(x);
        if (editando?.id === x.id) limpar();
        toast("Publicação excluída.");
      }
      await carregar();
    } catch (err) { toast(friendlyError(err)); }
  });
}
