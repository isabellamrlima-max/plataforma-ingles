// ============================================================
// COMENTÁRIOS NAS TIPS — como num post do Instagram:
// comentar, responder (fica embaixo do comentário), marcar com @, reagir, editar e excluir.
// A página põe <section class="cmts" data-cmts="<id do post>"></section> em cada Tip
// e chama ui.montar() depois de desenhar a lista.
// ============================================================
import { toast, friendlyError, initials } from "./core.js";
import { esc } from "./questoes.js";
import { ouvirPessoas, ouvirComentarios, apelidos, comentar, reagir, editarComentario, excluirComentario, REACOES, ouvirReacoesPosts, reagirPost } from "./comunidade-api.js";

const VISIVEIS = 2; // comentários principais à mostra antes de "Ver todos"

function quando(s) {
  const d = new Date(s), seg = (Date.now() - d) / 1000;
  if (seg < 60) return "agora";
  if (seg < 3600) return `${Math.floor(seg / 60)} min`;
  if (seg < 86400) return `${Math.floor(seg / 3600)} h`;
  if (seg < 7 * 86400) return `${Math.floor(seg / 86400)} d`;
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
}
const semAcento = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export async function instalarComentarios(perfil, raiz) {
  let pessoas = [], porId = {}, handles = {}, porHandle = {};
  let cmts = [];          // null = sem acesso (regras ainda não publicadas)
  let carregou = false, alvoFeito = false;
  const abertos = new Set();
  let reacoesPosts = {}; // post -> { uid: emoji }
  const rascunhos = new Map(); // post -> { texto, resp: { id, uid } }
  let editando = null;         // { id, texto } — comentário aberto para edição
  const souProf = perfil.papel === "professora";

  const avatar = (uid, nome) => {
    const p = porId[uid];
    return p?.foto ? `<span class="avatar xs cmt-av"><img src="${esc(p.foto)}" alt=""></span>`
      : `<span class="avatar xs cmt-av">${esc(initials(p?.nome || nome || "?"))}</span>`;
  };
  const meuAvatar = () => {
    const f = porId[perfil.id]?.foto || perfil.avatar_url;
    return f ? `<span class="avatar xs cmt-av"><img src="${esc(f)}" alt=""></span>` : `<span class="avatar xs cmt-av">${esc(initials(perfil.nome))}</span>`;
  };
  const nomeCurto = (uid, nome) => {
    const n = String(porId[uid]?.nome || nome || "Aluno").trim().split(/\s+/);
    return n.length > 1 ? `${n[0]} ${n.at(-1)}` : n[0];
  };
  const textoComMencoes = (t) => esc(t).replace(/@([A-Za-z0-9]+)/g, (m, h) => porHandle[h.toLowerCase()] ? `<span class="mencao">@${h}</span>` : m);

  function itemHtml(c, respostas = null) {
    const minha = c.reacoes[perfil.id] || null;
    const vals = Object.values(c.reacoes);
    const prof = porId[c.autor]?.papel === "professora";
    const podeExcluir = c.autor === perfil.id || souProf;
    const podeEditar = c.autor === perfil.id;
    const ed = editando?.id === c.id;
    return `<li class="cmt ${prof ? "is-prof" : ""}" id="c-${esc(c.id)}">
      ${avatar(c.autor, c.autor_nome)}
      <div class="cmt-main">
        <div class="cmt-bubble"><b class="cmt-nome">${esc(nomeCurto(c.autor, c.autor_nome))}</b>${prof ? `<span class="cmt-badge">Teacher</span>` : ""}
          ${ed ? `<form class="cmt-edit" data-edit="${esc(c.id)}">
              <textarea class="cmt-edit-ta" rows="2" maxlength="1000" aria-label="Editar comentário">${esc(editando.texto)}</textarea>
              <div class="cmt-edit-acoes"><small>Esc para cancelar</small>
                <button type="button" class="btn btn-ghost btn-sm" data-edit-cancel>Cancelar</button>
                <button type="submit" class="btn btn-primary btn-sm">Salvar</button></div>
            </form>`
          : `<span class="cmt-txt">${textoComMencoes(c.texto)}</span>`}
          ${vals.length ? `<button type="button" class="cmt-reacoes" data-ver-reac="${esc(c.id)}" aria-label="Ver quem reagiu">${contagemHtml(c.reacoes)}</button>` : ""}</div>
        <div class="cmt-meta">
          <span>${quando(c.criado_em)}${c.editado_em ? ` · <span class="cmt-editado" title="Editado ${esc(new Date(c.editado_em).toLocaleString("pt-BR"))}">editado</span>` : ""}</span>
          <button type="button" data-resp="${esc(c.id)}">Responder</button>
          <button type="button" class="cmt-reagir ${minha ? "on" : ""}" data-reagir="${esc(c.id)}" aria-haspopup="true" aria-label="${minha ? `Sua reação: ${minha}. Mudar` : "Reagir"}">${minha ? `${minha} Reagiu` : "Reagir"}</button>
          ${podeEditar && !ed ? `<button type="button" class="cmt-del" data-editc="${esc(c.id)}">Editar</button>` : ""}
          ${podeExcluir ? `<button type="button" class="cmt-del" data-delc="${esc(c.id)}">Excluir</button>` : ""}
        </div>
        ${respostas ? `<ul class="cmt-replies">${respostas}</ul>` : ""}
      </div>
    </li>`;
  }

  /** "👏 2 ❤️ 1" — cada emoji com o número, do mais usado ao menos. */
  const contagem = (r) => {
    const cont = {}; Object.values(r).forEach((e) => { cont[e] = (cont[e] || 0) + 1; });
    return Object.entries(cont).sort((a, b) => b[1] - a[1] || REACOES.indexOf(a[0]) - REACOES.indexOf(b[0]));
  };
  const contagemHtml = (r) => contagem(r).map(([e, n]) => `<span class="rc">${e}<b>${n}</b></span>`).join("");

  /** Janelinha "quem reagiu": total, abas por emoji e a lista com foto e nome. */
  function verReacoes(r, titulo) {
    let d = document.getElementById("dlg-reacoes");
    if (!d) {
      d = document.createElement("dialog");
      d.id = "dlg-reacoes"; d.className = "sheet reac-dlg";
      d.addEventListener("click", (e) => { if (e.target === d || e.target.closest("[data-rx-close]")) d.close(); });
      document.body.append(d);
    }
    const lista = Object.entries(r).sort(([a], [b]) => (a === perfil.id ? -1 : b === perfil.id ? 1 : nomeCurto(a).localeCompare(nomeCurto(b), "pt-BR")));
    const abas = [["", lista.length], ...contagem(r)];
    const pintar = (filtro) => {
      d.innerHTML = `<div class="sheet-form">
        <div class="sheet-head"><div><span class="eyebrow">${esc(titulo)}</span><h2>${lista.length} ${lista.length === 1 ? "reação" : "reações"}</h2></div>
          <button class="icon-x" type="button" data-rx-close aria-label="Fechar"><svg aria-hidden="true"><use href="assets/icons/sprite.svg#x"/></svg></button></div>
        <div class="rx-abas" role="tablist">${abas.map(([e, n]) => `<button type="button" role="tab" aria-selected="${filtro === e}" class="${filtro === e ? "on" : ""}" data-rx="${e}">${e || "Todas"} <b>${n}</b></button>`).join("")}</div>
        <ul class="rx-lista">${lista.filter(([, e]) => !filtro || e === filtro).map(([u, e]) => `<li>${avatar(u)}<span class="rx-nome">${u === perfil.id ? "Você" : esc(porId[u]?.nome || "Aluno")}${handles[u] ? `<small>@${esc(handles[u])}</small>` : ""}</span><span class="rx-em">${e}</span></li>`).join("")}</ul>
      </div>`;
      d.querySelectorAll("[data-rx]").forEach((b) => b.addEventListener("click", () => pintar(b.dataset.rx)));
    };
    pintar("");
    if (!d.open) d.showModal();
  }

  function pintarReacoesPost(sec) {
    const post = sec.dataset.cmts;
    const box = sec.querySelector(".post-reagir"); if (!box) return;
    const r = reacoesPosts[post] || {};
    const minha = r[perfil.id] || null;
    const total = Object.values(r).length;
    const nomes = Object.keys(r).sort((a, b) => (b === perfil.id) - (a === perfil.id)).map((u) => (u === perfil.id ? "Você" : nomeCurto(u)));
    const quem = total ? (total <= 2 ? nomes.join(" e ") : `${nomes.includes("Você") ? "Você" : nomes[0]} e mais ${total - 1}`) : "";
    box.innerHTML = `
      <button type="button" class="post-reagir-btn ${minha ? "on" : ""}" data-reagir-post="${esc(post)}" aria-haspopup="true">${minha ? `${minha} Reagiu` : `<span aria-hidden="true">☺︎</span> Reagir`}</button>
      ${total ? `<button type="button" class="post-reacoes" data-ver-reac-post="${esc(post)}" aria-label="Ver quem reagiu">${contagemHtml(r)}<span class="rc-quem">· ${esc(quem)}</span></button>` : ""}`;
  }

  function pintarLista(sec) {
    pintarReacoesPost(sec);
    const post = sec.dataset.cmts;
    const lista = sec.querySelector(".cmt-list");
    const head = sec.querySelector(".cmts-head");
    if (cmts === null) { head.innerHTML = ""; lista.innerHTML = `<li class="cmt-vazio">Comentários indisponíveis no momento.</li>`; return; }
    const doPost = cmts.filter((c) => c.post === post).sort((a, b) => a.criado_em.localeCompare(b.criado_em));
    const ids = new Set(doPost.map((c) => c.id));
    const principais = doPost.filter((c) => !c.resposta_a);
    const orfaos = [...new Set(doPost.filter((c) => c.resposta_a && !ids.has(c.resposta_a)).map((c) => c.resposta_a))];
    const respostasDe = (id) => doPost.filter((c) => c.resposta_a === id);
    const threads = [
      ...principais.map((c) => ({ t: c.criado_em, html: itemHtml(c, respostasDe(c.id).map((r) => itemHtml(r)).join("")) })),
      ...orfaos.map((id) => { const rs = respostasDe(id); return { t: rs[0].criado_em, html: `<li class="cmt cmt-apagado"><div class="cmt-main"><div class="cmt-bubble"><i>Comentário excluído</i></div><ul class="cmt-replies">${rs.map((r) => itemHtml(r)).join("")}</ul></div></li>` }; }),
    ].sort((a, b) => a.t.localeCompare(b.t));
    const aberto = abertos.has(post);
    const mostrar = aberto ? threads : threads.slice(-VISIVEIS);
    const total = doPost.length;
    head.innerHTML = total
      ? `<span class="cmts-total">💬 ${total} ${total === 1 ? "comentário" : "comentários"}</span>${threads.length > VISIVEIS ? `<button type="button" class="cmts-ver" data-ver>${aberto ? "Mostrar menos" : `Ver todos os ${total} comentários`}</button>` : ""}`
      : `<span class="cmts-total">Seja o primeiro a comentar ✨</span>`;
    const foco = document.activeElement?.classList.contains("cmt-edit-ta") && lista.contains(document.activeElement)
      ? [document.activeElement.selectionStart, document.activeElement.selectionEnd] : null;
    lista.innerHTML = mostrar.map((x) => x.html).join("");
    const eta = lista.querySelector(".cmt-edit-ta");
    if (eta) { crescer(eta); if (foco) { eta.focus(); eta.setSelectionRange(...foco); } }
  }

  // ---------- formulário de cada post ----------
  function sugestoes(sec, ta) {
    const ul = sec.querySelector(".cmt-sug");
    const antes = ta.value.slice(0, ta.selectionStart);
    const m = antes.match(/(?:^|\s)@([A-Za-z0-9À-ſ]*)$/);
    if (!m) { ul.hidden = true; ul.innerHTML = ""; return; }
    const q = semAcento(m[1]);
    // ordem: com quem eu mais interajo; depois a teacher; depois colegas em ordem alfabética
    const pontos = {};
    for (const c of cmts || []) {
      if (c.autor === perfil.id) [...c.mencoes, c.resposta_para].filter(Boolean).forEach((u) => { pontos[u] = (pontos[u] || 0) + 1; });
      else if (c.mencoes.includes(perfil.id) || c.resposta_para === perfil.id) pontos[c.autor] = (pontos[c.autor] || 0) + 1;
    }
    const op = pessoas.filter((p) => p.id !== perfil.id && (!q || semAcento(handles[p.id]).startsWith(q) || semAcento(p.nome).split(/\s+/).some((w) => w.startsWith(q))))
      .sort((a, b) => (pontos[b.id] || 0) - (pontos[a.id] || 0)
        || (a.papel === "professora" ? -1 : b.papel === "professora" ? 1 : 0)
        || a.nome.localeCompare(b.nome, "pt-BR"))
      .slice(0, 8);
    if (!op.length) {
      ul.innerHTML = pessoas.length ? `<li class="sug-vazio" aria-disabled="true">Ninguém com esse nome</li>` : `<li class="sug-vazio" aria-disabled="true">Lista de colegas indisponível no momento</li>`;
      ul.hidden = false; return;
    }
    ul.innerHTML = op.map((p, i) => `<li role="option" class="${i === 0 ? "on" : ""}" data-h="${esc(handles[p.id])}">${avatar(p.id, p.nome)}<span><b>${esc(p.nome)}</b><small>@${esc(handles[p.id])}</small></span></li>`).join("");
    ul.hidden = false;
  }
  function escolher(sec, ta, h) {
    const pos = ta.selectionStart;
    const antes = ta.value.slice(0, pos).replace(/@([A-Za-z0-9À-ſ]*)$/, `@${h} `);
    ta.value = antes + ta.value.slice(pos);
    ta.setSelectionRange(antes.length, antes.length);
    sec.querySelector(".cmt-sug").hidden = true;
    ta.dispatchEvent(new Event("input", { bubbles: true }));
    ta.focus();
  }
  function crescer(ta) { ta.style.height = "auto"; ta.style.height = Math.min(ta.scrollHeight, 160) + "px"; }

  function pintarResp(sec) {
    const r = rascunhos.get(sec.dataset.cmts)?.resp;
    const box = sec.querySelector(".cmt-resp");
    box.hidden = !r;
    if (r) box.querySelector("b").textContent = nomeCurto(r.uid, r.nome);
  }

  function montarSecao(sec) {
    const post = sec.dataset.cmts;
    if (!sec.querySelector(".cmt-form")) {
      sec.innerHTML = `<div class="post-reagir"></div><div class="cmts-head"></div><ul class="cmt-list"></ul>
        <form class="cmt-form" novalidate>
          <small class="cmt-dica">Dica: digite @ para marcar um colega ou a teacher.</small>
          <div class="cmt-resp" hidden>Respondendo a <b></b><button type="button" data-cancel aria-label="Cancelar resposta">×</button></div>
          <div class="cmt-row">${meuAvatar()}
            <div class="cmt-input"><textarea rows="1" maxlength="1000" placeholder="Comente aqui…" aria-label="Escreva um comentário"></textarea>
              <ul class="cmt-sug" role="listbox" hidden></ul></div>
            <button class="cmt-send" type="submit" disabled>Publicar</button>
          </div>
        </form>`;
      const ta = sec.querySelector(".cmt-form textarea");
      const r = rascunhos.get(post);
      if (r?.texto) { ta.value = r.texto; sec.querySelector(".cmt-send").disabled = false; }
      pintarResp(sec);
    }
    pintarLista(sec);
  }

  // eventos (um só ouvinte para a página toda)
  raiz.addEventListener("input", (e) => {
    const eta = e.target.closest(".cmt-edit-ta");
    if (eta && editando) { editando.texto = eta.value; crescer(eta); return; }
    const ta = e.target.closest(".cmt-form textarea"); if (!ta) return;
    const sec = ta.closest("[data-cmts]");
    const r = rascunhos.get(sec.dataset.cmts) || {};
    rascunhos.set(sec.dataset.cmts, { ...r, texto: ta.value });
    sec.querySelector(".cmt-send").disabled = !ta.value.trim();
    crescer(ta);
    sugestoes(sec, ta);
  });
  raiz.addEventListener("keydown", (e) => {
    const eta = e.target.closest(".cmt-edit-ta");
    if (eta) {
      if (e.key === "Escape") { e.preventDefault(); editando = null; pintarLista(eta.closest("[data-cmts]")); }
      else if (e.key === "Enter" && !e.shiftKey && !matchMedia("(pointer: coarse)").matches) { e.preventDefault(); eta.form.requestSubmit(); }
      return;
    }
    const ta = e.target.closest(".cmt-form textarea"); if (!ta) return;
    const sec = ta.closest("[data-cmts]");
    const ul = sec.querySelector(".cmt-sug");
    if (!ul.hidden) {
      const lis = [...ul.children]; let i = lis.findIndex((x) => x.classList.contains("on"));
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault(); lis[i]?.classList.remove("on");
        i = (i + (e.key === "ArrowDown" ? 1 : -1) + lis.length) % lis.length; lis[i].classList.add("on"); return;
      }
      if ((e.key === "Enter" || e.key === "Tab") && lis[Math.max(0, i)]?.dataset.h) { e.preventDefault(); escolher(sec, ta, lis[Math.max(0, i)].dataset.h); return; }
      if (e.key === "Escape") { ul.hidden = true; return; }
    }
    if (e.key === "Enter" && !e.shiftKey && !matchMedia("(pointer: coarse)").matches) { e.preventDefault(); ta.form.requestSubmit(); }
  });
  raiz.addEventListener("mousedown", (e) => {
    const li = e.target.closest(".cmt-sug li"); if (!li) return;
    e.preventDefault();
    if (!li.dataset.h) return;
    const sec = li.closest("[data-cmts]");
    escolher(sec, sec.querySelector(".cmt-form textarea"), li.dataset.h);
  });
  raiz.addEventListener("click", async (e) => {
    const sec = e.target.closest("[data-cmts]"); if (!sec) return;
    const post = sec.dataset.cmts;
    const li = e.target.closest(".cmt-sug li");
    if (li && li.dataset.h && e.detail === 0) return escolher(sec, sec.querySelector(".cmt-form textarea"), li.dataset.h);
    if (e.target.closest("[data-ver]")) {
      abertos.has(post) ? abertos.delete(post) : abertos.add(post);
      return pintarLista(sec);
    }
    if (e.target.closest("[data-cancel]")) {
      const r = rascunhos.get(post) || {}; rascunhos.set(post, { ...r, resp: null }); return pintarResp(sec);
    }
    const rb = e.target.closest("[data-resp]");
    if (rb) {
      const c = cmts.find((x) => x.id === rb.dataset.resp); if (!c) return;
      const ta = sec.querySelector(".cmt-form textarea");
      const h = handles[c.autor];
      const r = rascunhos.get(post) || {};
      rascunhos.set(post, { texto: ta.value, resp: { id: c.resposta_a || c.id, uid: c.autor, nome: c.autor_nome } });
      if (h && c.autor !== perfil.id && !new RegExp(`@${h}\\b`, "i").test(ta.value)) ta.value = `@${h} ` + ta.value.replace(/^\s+/, "");
      rascunhos.set(post, { ...rascunhos.get(post), texto: ta.value });
      sec.querySelector(".cmt-send").disabled = !ta.value.trim();
      pintarResp(sec);
      ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); crescer(ta);
      return;
    }
    const vr = e.target.closest("[data-ver-reac-post]");
    if (vr) return verReacoes(reacoesPosts[post] || {}, "Reações na Tip");
    const vc = e.target.closest("[data-ver-reac]");
    if (vc) { const c = cmts.find((x) => x.id === vc.dataset.verReac); if (c) verReacoes(c.reacoes, `Comentário de ${nomeCurto(c.autor, c.autor_nome)}`); return; }
    const rp = e.target.closest("[data-reagir-post]");
    if (rp) {
      const aberta = document.querySelector(".cmt-paleta");
      const mesmo = aberta?.dataset.post === post;
      aberta?.remove();
      if (mesmo) return;
      const minha = (reacoesPosts[post] || {})[perfil.id];
      const pal = document.createElement("div");
      pal.className = "cmt-paleta paleta-post"; pal.dataset.post = post; pal.setAttribute("role", "menu");
      pal.innerHTML = REACOES.map((em) => `<button type="button" role="menuitem" data-em="${em}" class="${minha === em ? "on" : ""}" aria-label="Reagir com ${em}">${em}</button>`).join("");
      rp.closest(".post-reagir").append(pal);
      return;
    }
    const ep = e.target.closest(".paleta-post [data-em]");
    if (ep) {
      const r = { ...(reacoesPosts[post] || {}) };
      const em = r[perfil.id] === ep.dataset.em ? null : ep.dataset.em;
      if (em) r[perfil.id] = em; else delete r[perfil.id];
      reacoesPosts = { ...reacoesPosts, [post]: r };
      document.querySelector(".cmt-paleta")?.remove();
      pintarReacoesPost(sec);
      try { await reagirPost(post, perfil.id, em); } catch (err) { toast(friendlyError(err)); }
      return;
    }
    const rb2 = e.target.closest("[data-reagir]");
    if (rb2) {
      const aberta = document.querySelector(".cmt-paleta");
      const mesmo = aberta?.dataset.para === rb2.dataset.reagir;
      aberta?.remove();
      if (mesmo) return;
      const c = cmts.find((x) => x.id === rb2.dataset.reagir); if (!c) return;
      const pal = document.createElement("div");
      pal.className = "cmt-paleta"; pal.dataset.para = c.id; pal.setAttribute("role", "menu");
      pal.innerHTML = REACOES.map((em) => `<button type="button" role="menuitem" data-em="${em}" class="${c.reacoes[perfil.id] === em ? "on" : ""}" aria-label="Reagir com ${em}">${em}</button>`).join("");
      rb2.closest(".cmt-meta").append(pal);
      return;
    }
    const eb = e.target.closest(".cmt-paleta:not(.paleta-post) [data-em]");
    if (eb) {
      const c = cmts.find((x) => x.id === eb.closest(".cmt-paleta").dataset.para); if (!c) return;
      const em = c.reacoes[perfil.id] === eb.dataset.em ? null : eb.dataset.em; // tocar na mesma tira
      document.querySelector(".cmt-paleta")?.remove();
      c.reacoes = { ...c.reacoes }; if (em) c.reacoes[perfil.id] = em; else delete c.reacoes[perfil.id]; // resposta imediata
      pintarLista(sec);
      try { await reagir(c, perfil.id, em); } catch (err) { toast(friendlyError(err)); }
      return;
    }
    const edb = e.target.closest("[data-editc]");
    if (edb) {
      const c = cmts.find((x) => x.id === edb.dataset.editc); if (!c) return;
      if (editando) { const antes = raiz.querySelector(`.cmt-edit`)?.closest("[data-cmts]"); editando = null; if (antes && antes !== sec) pintarLista(antes); }
      editando = { id: c.id, texto: c.texto };
      pintarLista(sec);
      const eta = sec.querySelector(".cmt-edit-ta");
      if (eta) { eta.focus(); eta.setSelectionRange(eta.value.length, eta.value.length); }
      return;
    }
    if (e.target.closest("[data-edit-cancel]")) { editando = null; return pintarLista(sec); }
    const db = e.target.closest("[data-delc]");
    if (db) {
      const c = cmts.find((x) => x.id === db.dataset.delc); if (!c) return;
      const filhos = souProf ? cmts.filter((x) => x.resposta_a === c.id) : [];
      if (!confirm(filhos.length ? `Excluir este comentário e as ${filhos.length} resposta(s)?` : "Excluir este comentário?")) return;
      try { for (const x of [...filhos, c]) await excluirComentario(x.id); toast("Comentário excluído."); }
      catch (err) { toast(friendlyError(err)); }
    }
  });
  raiz.addEventListener("submit", async (e) => {
    const fe = e.target.closest(".cmt-edit");
    if (fe) {
      e.preventDefault();
      const sec = fe.closest("[data-cmts]");
      const c = cmts.find((x) => x.id === fe.dataset.edit); if (!c || !editando) return;
      const texto = fe.querySelector("textarea").value.trim();
      if (!texto) { toast("O comentário não pode ficar vazio. Para apagar, use Excluir."); return; }
      if (texto === c.texto) { editando = null; return pintarLista(sec); }
      const mencoes = [...texto.matchAll(/@([A-Za-z0-9]+)/g)].map((m) => porHandle[m[1].toLowerCase()]).filter((u) => u && u !== "teacher");
      fe.querySelectorAll("button").forEach((b) => { b.disabled = true; });
      try {
        await editarComentario(perfil, c, { texto, mencoes });
        Object.assign(c, { texto, editado_em: new Date().toISOString() }); // resposta imediata
        editando = null; pintarLista(sec); toast("Comentário editado.");
      } catch (err) { fe.querySelectorAll("button").forEach((b) => { b.disabled = false; }); toast(friendlyError(err)); }
      return;
    }
    const form = e.target.closest(".cmt-form"); if (!form) return;
    e.preventDefault();
    const sec = form.closest("[data-cmts]");
    const post = sec.dataset.cmts;
    const ta = form.querySelector("textarea");
    const texto = ta.value.trim(); if (!texto) return;
    const r = rascunhos.get(post)?.resp || null;
    const mencoes = [...texto.matchAll(/@([A-Za-z0-9]+)/g)].map((m) => porHandle[m[1].toLowerCase()]).filter((u) => u && u !== "teacher");
    const btn = form.querySelector(".cmt-send");
    btn.disabled = true;
    try {
      await comentar(perfil, { post, texto, resposta_a: r?.id || null, resposta_para: r?.uid || null, mencoes });
      ta.value = ""; crescer(ta);
      rascunhos.delete(post); pintarResp(sec);
      if (r) abertos.add(post);
    } catch (err) { toast(friendlyError(err)); btn.disabled = false; }
  });

  const montar = () => raiz.querySelectorAll("[data-cmts]").forEach(montarSecao);
  const pintarTudo = () => {
    raiz.querySelectorAll("[data-cmts]").forEach((s) => s.querySelector(".cmt-list") && pintarLista(s));
    // veio do sininho: abre o post e destaca o comentário
    if (carregou && !alvoFeito && /^#c-/.test(location.hash)) {
      const c = (cmts || []).find((x) => `#c-${x.id}` === location.hash);
      if (c) {
        alvoFeito = true; abertos.add(c.post);
        const sec = raiz.querySelector(`[data-cmts="${CSS.escape(c.post)}"]`);
        if (sec) { pintarLista(sec); const el = document.getElementById(`c-${c.id}`); el?.classList.add("is-alvo"); el?.scrollIntoView({ behavior: "smooth", block: "center" }); }
      }
    }
  };

  document.addEventListener("click", (e) => { if (!e.target.closest(".cmt-paleta, [data-reagir], [data-reagir-post]")) document.querySelector(".cmt-paleta")?.remove(); });
  ouvirReacoesPosts((m) => { reacoesPosts = m; raiz.querySelectorAll("[data-cmts]").forEach(pintarReacoesPost); });
  addEventListener("hashchange", () => { alvoFeito = false; document.querySelector(".cmt.is-alvo")?.classList.remove("is-alvo"); pintarTudo(); });
  ouvirPessoas((l) => {
    // a teacher sempre pode ser marcada, mesmo antes de ela entrar no app depois desta função existir
    if (!l.some((x) => x.papel === "professora")) l = [...l, { id: "teacher", nome: "Isabella", papel: "professora", foto: null }];
    pessoas = l; porId = Object.fromEntries(l.map((p) => [p.id, p]));
    handles = apelidos(l); porHandle = Object.fromEntries(Object.entries(handles).map(([u, h]) => [h.toLowerCase(), u]));
    pintarTudo();
  });
  ouvirComentarios((l) => { cmts = l; carregou = true; pintarTudo(); });
  montar();
  return { montar };
}
