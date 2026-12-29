import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { NIVEIS, listarTodos, publicar, excluir, duplicar, salvar } from "../lib/homework-api.js";
import { lerArquivo } from "../lib/importar.js";
import { esc, icon, seloListening } from "../lib/questoes.js";
import { listaComBusca } from "../lib/lista-ui.js";
import { abrirEnviarHomework } from "../lib/enviar-hw-ui.js";
import { listarAlunosBasico } from "../lib/alunos-api.js";
let alunosEnvio = null;

setTitle("Homework");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("professora");
let all = [];
let nivel = "", soListening = false;

const fmt = (iso) => new Date(iso).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });

function renderChips() {
  $("f-nivel").innerHTML = ["", ...NIVEIS].map((n) =>
    `<button class="chip" type="button" data-n="${esc(n)}" aria-pressed="${n === nivel}">${n || "Todos"}</button>`).join("")
    + (all.some((h) => h.listening) ? `<button class="chip listening" type="button" data-listening aria-pressed="${soListening}">🎧 Listening</button>` : "");
}

function renderConteudos() {
  const sel = $("f-conteudo");
  const cur = sel.value;
  const list = [...new Set(all.filter((h) => !nivel || h.nivel === nivel).map((h) => h.conteudo))].sort();
  sel.innerHTML = `<option value="">Todos os conteúdos</option>` + list.map((c) => `<option ${c === cur ? "selected" : ""}>${esc(c)}</option>`).join("");
}

function render() {
  const q = $("f-q").value.trim().toLowerCase();
  const cont = $("f-conteudo").value;
  const rows = all.filter((h) => (!nivel || h.nivel === nivel) && (!cont || h.conteudo === cont) && (!q || h.titulo.toLowerCase().includes(q)) && (!soListening || h.listening));

  $("list").innerHTML = rows.length ? rows.map((h) => `
    <article class="hw-card">
      <div class="hw-top">
        <div>${seloListening(h)}<h3 class="hw-title">${esc(h.titulo)}</h3></div>
        <span class="tag ${h.publicado ? "pub" : ""}">${h.publicado ? "Publicado" : "Rascunho"}</span>
      </div>
      <div class="hw-meta"><span>${esc(h.nivel)}</span><span>${esc(h.conteudo)}</span><span>${h.total} ${h.total === 1 ? "questão" : "questões"}</span><span>${fmt(h.atualizado_em)}</span></div>
      <div class="hw-actions">
        <a class="act primary" href="prof-homework-editor.html?id=${h.id}">${icon("edit")}Editar</a>
        <button class="act" type="button" data-act="pub" data-id="${h.id}">${icon("globe")}${h.publicado ? "Despublicar" : "Publicar"}</button>
        ${h.publicado ? `<button class="act" type="button" data-act="enviar" data-id="${h.id}">${icon("homework")}Enviar a alunos</button>` : ""}
        <button class="act" type="button" data-act="dup" data-id="${h.id}">${icon("copy")}Duplicar</button>
        <button class="act danger" type="button" data-act="del" data-id="${h.id}">${icon("trash")}Excluir</button>
      </div>
    </article>`).join("")
    : `<div class="empty"><strong>${all.length ? "Nada encontrado" : "Nenhum homework ainda"}</strong>${all.length ? "Tente outro filtro." : "Toque em “Novo homework” para criar o primeiro."}</div>`;

  listaComBusca($("list"), { item: ":scope > .hw-card", busca: false });
  const pubs = all.filter((h) => h.publicado).length;
  $("count").textContent = all.length ? `${all.length} homework(s) · ${pubs} publicado(s)` : "";
}

async function load() {
  try { all = await listarTodos(); } catch (err) { all = []; toast(friendlyError(err)); }
  if (!all.some((h) => h.listening)) soListening = false;
  renderChips();
  renderConteudos();
  render();
}

if (p) {
  $("logout").addEventListener("click", logout);
  renderChips();
  $("f-nivel").addEventListener("click", (e) => {
    if (e.target.closest("[data-listening]")) { soListening = !soListening; renderChips(); render(); return; }
    const b = e.target.closest("[data-n]");
    if (!b) return;
    nivel = b.dataset.n;
    renderChips();
    renderConteudos();
    render();
  });
  $("f-conteudo").addEventListener("change", render);
  $("f-q").addEventListener("input", render);

  $("list").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]");
    if (!b) return;
    const h = all.find((x) => x.id === b.dataset.id);
    if (b.dataset.act === "enviar") {
      if (!alunosEnvio) { try { alunosEnvio = await listarAlunosBasico(); } catch { alunosEnvio = []; } }
      return abrirEnviarHomework({ alunos: alunosEnvio, hws: [{ id: h.id, titulo: h.titulo }], titulo: h.titulo });
    }
    b.disabled = true;
    try {
      if (b.dataset.act === "pub") {
        if (!h.publicado && !h.total) { toast("Adicione questões antes de publicar."); b.disabled = false; return; }
        await publicar(h.id, !h.publicado);
        toast(h.publicado ? "Voltou para rascunho." : "Publicado! Os alunos já podem ver.");
      } else if (b.dataset.act === "dup") {
        await duplicar(h.id);
        toast("Cópia criada como rascunho.");
      } else if (b.dataset.act === "del") {
        if (!confirm(`Excluir “${h.titulo}”? As respostas dos alunos também serão apagadas.`)) { b.disabled = false; return; }
        await excluir(h.id);
        toast("Homework excluído.");
      }
      await load();
    } catch (err) {
      toast(friendlyError(err));
      b.disabled = false;
    }
  });

  // ---------- Importar homework de arquivo ----------
  let pacote = [];
  const dlg = $("import");
  const plural = (n, um, muitos) => `${n} ${n === 1 ? um : muitos}`;

  function renderImport() {
    const validos = pacote.filter((h) => !h.erros.length);
    $("imp-body").innerHTML =
      (pacote.length > 1 && validos.length ? `<label class="imp-all"><input type="checkbox" id="imp-all" checked>Selecionar todos</label>` : "") +
      pacote.map((h, i) => `
        <div class="imp-item ${h.erros.length ? "has-error" : ""}">
          ${h.erros.length ? "" : `<input type="checkbox" data-i="${i}" checked aria-label="Importar ${esc(h.titulo)}">`}
          <div style="min-width:0">
            <h3 class="hw-title">${esc(h.titulo)}</h3>
            <div class="hw-meta" style="margin-top:4px"><span>${esc(h.nivelTexto)}</span><span>${esc(h.conteudo || "—")}</span><span>${plural(h.questoes.length, "questão", "questões")}</span></div>
            ${h.tipos.length ? `<div class="imp-tipos">${esc(h.tipos.join(" · "))}</div>` : ""}
            ${h.erros.length ? "" : `<div class="imp-audio${h.listening && !h.arquivo && !h.audio ? " falta" : ""}">
              ${h.arquivo ? `${h.arquivoVideo ? "🎬" : "🎧"} <b>${esc(h.arquivo.name)}</b>${h.duracaoTxt ? ` · ${h.duracaoTxt}` : ""} <button class="text-link" type="button" data-aud-tirar="${i}">tirar</button>${botaoOutros(i)}`
                : h.audio ? `🎧 Áudio ou vídeo do arquivo: <b>${esc(h.audio)}</b> <button class="text-link" type="button" data-aud="${i}">trocar</button>`
                : `<button class="add-row" type="button" data-aud="${i}">🎧 ${h.listening ? "Anexar o áudio ou vídeo do Listening" : "Anexar áudio ou vídeo (Listening)"}</button>${h.listening ? `<small>Este homework é de Listening: anexe o áudio (MP3) ou o vídeo (MP4, até 15 MB).</small>` : ""}`}
            </div>`}
            ${h.erros.length ? `<b style="display:block;margin-top:8px;color:var(--err);font-size:.88rem">Não será importado:</b><ul class="imp-errors">${h.erros.map((e) => `<li>${esc(e)}</li>`).join("")}</ul>` : ""}
          </div>
        </div>`).join("");
    atualizarBotao();
  }

  // Vários homeworks da mesma história usam o mesmo áudio: anexa em um e aproveita nos outros.
  // Mesma história = mesmo nome antes do traço ("Where Is My Passport? - …"). Arquivo sem nomes assim: oferece os outros de Listening.
  const historia = (t) => t.split(/\s+[-–—|]\s+|:\s+/)[0].trim().toLowerCase();
  function outrosDoAudio(i) {
    const livres = pacote.map((h, k) => k).filter((k) => k !== i && !pacote[k].erros.length && !pacote[k].arquivo && !pacote[k].audio);
    const iguais = livres.filter((k) => historia(pacote[k].titulo) === historia(pacote[i].titulo));
    const nomes = pacote.map((h) => historia(h.titulo)), temHistorias = new Set(nomes).size < nomes.length;
    return iguais.length || temHistorias ? { l: iguais, nome: pacote[i].titulo.split(/\s+[-–—|]\s+|:\s+/)[0].trim() } : { l: livres.filter((k) => pacote[k].listening), nome: "" };
  }
  const botaoOutros = (i) => {
    if (pacote.findIndex((h) => h.arquivo === pacote[i].arquivo) !== i) return ""; // um botão só por áudio
    const { l, nome } = outrosDoAudio(i);
    return l.length ? `<button class="act act-forte imp-outros" type="button" data-aud-outros="${i}">🎧 Usar também ${l.length === 1 ? "no outro" : `nos outros ${l.length}`} ${nome ? `de “${esc(nome)}”` : "de Listening"}</button>` : "";
  };

  function selecionados() {
    return [...$("imp-body").querySelectorAll("input[data-i]:checked")].map((c) => pacote[Number(c.dataset.i)]);
  }
  function atualizarBotao() {
    const n = selecionados().length;
    $("imp-go").disabled = !n;
    $("imp-go").textContent = n ? `Importar (${n})` : "Nada para importar";
  }

  $("btn-import").addEventListener("click", () => $("import-file").click());
  $("import-file").addEventListener("change", async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      pacote = lerArquivo(await file.text());
    } catch (err) {
      return toast(err.message);
    }
    $("imp-file").textContent = file.name;
    renderImport();
    dlg.showModal();
  });
  // Listening: anexar o áudio ou o vídeo a um homework específico da lista
  let audioPara = null;
  const audIn = Object.assign(document.createElement("input"), { type: "file", accept: "audio/*,video/mp4,video/quicktime,video/webm,.mp3,.m4a,.wav,.mp4,.mov,.webm", hidden: true });
  document.body.append(audIn);
  $("imp-body").addEventListener("click", (e) => {
    const t = e.target.closest("[data-aud-tirar]");
    if (t) { const h = pacote[Number(t.dataset.audTirar)]; h.arquivo = null; h.duracaoTxt = ""; renderImport(); return; }
    const o = e.target.closest("[data-aud-outros]");
    if (o) {
      const de = pacote[Number(o.dataset.audOutros)], { l } = outrosDoAudio(Number(o.dataset.audOutros));
      l.forEach((k) => Object.assign(pacote[k], { arquivo: de.arquivo, arquivoVideo: de.arquivoVideo, duracaoTxt: de.duracaoTxt, listening: true }));
      renderImport();
      return toast(`Mesmo ${de.arquivoVideo ? "vídeo" : "áudio"} em ${l.length + 1} homeworks. Ele é enviado uma vez só.`);
    }
    const b = e.target.closest("[data-aud]");
    if (b) { audioPara = Number(b.dataset.aud); audIn.click(); }
  });
  audIn.addEventListener("change", async () => {
    const f = audIn.files?.[0]; audIn.value = ""; if (!f || audioPara == null) return;
    const h = pacote[audioPara];
    const { conferirMidia, arquivoVideo } = await import("../lib/audios-api.js");
    let s2;
    try { s2 = await conferirMidia(f); } catch (err) { return toast(err.message); }
    h.arquivo = f; h.arquivoVideo = arquivoVideo(f); h.listening = true; h.duracaoTxt = s2 ? `${Math.floor(s2 / 60)}:${String(s2 % 60).padStart(2, "0")}` : "";
    renderImport();
  });
  $("imp-body").addEventListener("change", (e) => {
    if (e.target.id === "imp-all") $("imp-body").querySelectorAll("input[data-i]").forEach((c) => (c.checked = e.target.checked));
    atualizarBotao();
  });
  dlg.querySelector("[data-close]").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });

  $("imp-go").addEventListener("click", async () => {
    const lista = selecionados();
    const semAudio = lista.filter((h) => h.listening && !h.arquivo && !h.audio);
    if (semAudio.length && !confirm(`${semAudio.map((h) => `“${h.titulo}”`).join(", ")} ${semAudio.length === 1 ? "parece ser" : "parecem ser"} de Listening e ${semAudio.length === 1 ? "está" : "estão"} sem áudio nem vídeo. Importar mesmo assim? (Dá para anexar depois, no editor.)`)) return;
    const btn = $("imp-go");
    btn.disabled = true;
    let ok = 0;
    try {
      for (const h of lista) {
        btn.innerHTML = `<span class="spin"></span>Importando ${ok + 1} de ${lista.length}…`;
        let audio = h.audio || null;
        if (h.arquivo) {
          const { enviarMidia } = await import("../lib/audios-api.js");
          audio = await enviarMidia(h.arquivo, { aoProgresso: (a, n) => { btn.innerHTML = `<span class="spin"></span>Enviando o ${h.arquivoVideo ? "vídeo" : "áudio"} de “${esc(h.titulo)}”… ${Math.round((a / n) * 100)}%`; } });
        }
        await salvar({ titulo: h.titulo, nivel: h.nivel, conteudo: h.conteudo, instrucoes: h.instrucoes, audio, transcricao: h.transcricao, publicado: false }, h.questoes);
        ok++;
      }
      dlg.close();
      toast(`${plural(ok, "homework importado", "homeworks importados")} como rascunho. Revise e publique.`);
    } catch (err) {
      toast(`${ok ? `${ok} importado(s). ` : ""}${friendlyError(err)}`);
      atualizarBotao();
    }
    nivel = "";
    renderChips();
    await load();
  });

  load();
}
