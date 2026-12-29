import { requireRole, logout, toast, friendlyError, registerSW, setTitle, renderAvatar, firstName } from "../lib/core.js";
import { carregarMaterial, atualizarMaterial, salvarCampos, excluirMaterial, lerPdfPreenchido, adicionarPaginaBranca, excluirPaginaBranca, listarTudo, enviarDocumento, urlDocumento } from "../lib/materiais-api.js";
import { ligarApresentacao } from "../lib/apresentacao.js";
import { montarLousa, CORES, CORES_MARCA, ligarTamanho, ligarFormas, ligarCores, ytInfo, docInfo } from "../lib/lousa.js";
import { criarFolhas, folhasDoMaterial, excluirFolhasDe, gravarEstadoInteiro, excluirFolha, daAula, continuarFolha } from "../lib/folhas-api.js";
import { listarAlunosBasico } from "../lib/alunos-api.js";
import { listarPeriodo, hojeTexto, somarDias, STATUS, minhaAgenda } from "../lib/agenda-api.js";
import { alunosSemPacoteParaAula } from "../lib/financeiro-api.js";
import { esc, icon } from "../lib/questoes.js";
import { listaComBusca, buscaData } from "../lib/lista-ui.js";

setTitle("Board");
registerSW();

const $ = (id) => document.getElementById(id);
document.body.classList.add("sou-prof");
const p = await requireRole("professora");
const id = new URLSearchParams(location.search).get("id");
let mat = null;
let lousa = null;
let ferramenta = "digitar";
let acervo = null; // documentos e Boards para escolher no link (carrega na primeira vez)

function info() {
  const campos = mat.paginasDados.reduce((s, x) => s + x.campos.length, 0);
  $("mat-info").textContent = `${mat.paginasDados.length} página(s) · ${campos} campo(s) de resposta`;
  return campos;
}

function pintarCores() {
  const marca = ferramenta === "marca";
  const lista = marca ? CORES_MARCA : CORES;
  const inicial = marca ? CORES_MARCA.amarelo : CORES.rosa; // a teacher começa no rosa
  $("cores").hidden = !(ferramenta === "caneta" || ferramenta === "forma" || marca);
  $("pen-hint").hidden = !((ferramenta === "caneta" || marca) && matchMedia("(pointer: coarse)").matches);
  $("cores").innerHTML = Object.entries(lista).map(([nome, c], i) =>
    `<button type="button" class="cor" data-cor="${c}" title="${nome}" aria-label="${nome}" style="--c:${c}" aria-pressed="${c === inicial}"></button>`).join("");
  if (marca) lousa.setCorMarca(inicial); else lousa.setCor(inicial);
}

if (p) {
  $("logout").addEventListener("click", logout);
  try {
    mat = await carregarMaterial(id);
  } catch (err) {
    $("titulo").value = "Board não encontrado";
    $("bar").hidden = true;
  }
}
if (p && mat) {
  setTitle(mat.titulo);
  $("titulo").value = mat.titulo;
  const crescer = () => { const t = $("titulo"); t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; };
  crescer(); $("titulo").addEventListener("input", crescer); addEventListener("resize", crescer);
  $("nivel").value = mat.nivel || "";
  info();

  lousa = montarLousa($("paginas"), mat.paginasDados, {
    aoMudarCampos: async (n, campos, links) => {
      try { await salvarCampos(mat.id, n, campos, info(), links); toast("Salvo."); }
      catch (err) { toast(friendlyError(err)); }
    },
    pedirLink: (atual) => pedirLink(atual),
  });
  pintarCores();
  ligarApresentacao(lousa);
  // vídeos do YouTube tocam dentro do Board (aqui, sem aula: só para testar)
  import("../lib/video-board.js").then(({ ligarVideosBoard }) => ligarVideosBoard($("paginas"), { prof: true })).catch(() => {});
  import("../lib/documento.js").then(({ ligarDocumentosBoard }) => ligarDocumentosBoard($("paginas"), { prof: true })).catch(() => {});

  // ---------- páginas em branco / página de vídeo ----------
  const dlgPg = $("dlg-pg");
  let pgVideo = false;
  // posição que a página nova vai ocupar (1 = primeira), ou null se o número não existe no Board
  const novaPos = () => {
    const total = mat.paginasDados.length, onde = $("pg-onde").value, num = Number($("pg-qual").value);
    if (onde === "fim") return total + 1;
    return Number.isInteger(num) && num >= 1 && num <= total ? num + (onde === "depois" ? 1 : 0) : null;
  };
  const pintarLugar = () => {
    const total = mat.paginasDados.length, pos = novaPos();
    $("pg-qual-campo").hidden = $("pg-onde").value === "fim";
    $("pg-resumo").textContent = pos ? `A página nova será a ${pos} de ${total + 1}.` : `Digite um número de 1 a ${total}.`;
    if (pos) $("pg-alert").className = "alert";
  };
  $("pg-onde").addEventListener("change", pintarLugar);
  $("pg-qual").addEventListener("input", pintarLugar);
  $("pg-qual").addEventListener("focus", () => $("pg-qual").select());
  const abrirPg = (video) => {
    pgVideo = video;
    $("pg-titulo").textContent = video ? "Página de vídeo" : "Página em branco";
    $("pg-video-campo").hidden = !video;
    $("pg-video").value = "";
    $("pg-alert").className = "alert";
    $("pg-onde").value = "depois";
    $("pg-qual").max = mat.paginasDados.length;
    $("pg-qual").value = lousa.posDe(lousa.paginaVisivel()) || 1; // começa na página que está na tela
    pintarLugar();
    dlgPg.showModal();
    if (video) setTimeout(() => $("pg-video").focus(), 50);
  };
  $("btn-pg-branca").addEventListener("click", () => abrirPg(false));
  $("btn-pg-video").addEventListener("click", () => abrirPg(true));
  dlgPg.querySelectorAll("[data-close]").forEach((x) => x.addEventListener("click", () => dlgPg.close()));
  $("f-pg").addEventListener("submit", async (e) => {
    e.preventDefault();
    const url = $("pg-video").value.trim();
    if (pgVideo && !ytInfo(url)) { $("pg-alert").className = "alert err show"; $("pg-alert").textContent = "Cole o link de um vídeo do YouTube (ex.: https://youtu.be/…)."; return; }
    const pos = novaPos();
    if (!pos) { $("pg-alert").className = "alert err show"; $("pg-alert").textContent = `Esta página não existe. Digite um número de 1 a ${mat.paginasDados.length}.`; $("pg-qual").focus(); return; }
    $("pg-ok").disabled = true;
    try {
      const pg = await adicionarPaginaBranca(mat, { pos, video: pgVideo ? url : null });
      try { sessionStorage.setItem("ispeak-ir-pagina", String(pg.n)); } catch {}
      toast(pgVideo ? "Página de vídeo acrescentada." : "Página em branco acrescentada.");
      setTimeout(() => location.reload(), 500);
    } catch (err) { toast(friendlyError(err)); $("pg-ok").disabled = false; }
  });
  // páginas em branco podem sair (as do arquivo importado, não)
  document.querySelectorAll(".lousa-pg.is-branca").forEach((sec) => {
    const b = document.createElement("button");
    b.type = "button"; b.className = "pg-excluir"; b.textContent = "Excluir página";
    b.addEventListener("click", async () => {
      if (!confirm(`Excluir a página ${sec.dataset.pos}? Ela sai também das cópias dos alunos.`)) return;
      try { await excluirPaginaBranca(mat, Number(sec.dataset.n)); toast("Página excluída."); setTimeout(() => location.reload(), 500); }
      catch (err) { toast(friendlyError(err)); }
    });
    sec.append(b);
  });
  // voltou do "acrescentar": vai direto para a página nova
  try {
    const ir = Number(sessionStorage.getItem("ispeak-ir-pagina"));
    sessionStorage.removeItem("ispeak-ir-pagina");
    if (ir) setTimeout(() => document.querySelector(`.lousa-pg[data-n="${ir}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 400);
  } catch {}

  // modo
  document.querySelectorAll("button[data-modo]").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("button[data-modo]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    const ajustar = b.dataset.modo === "ajustar";
    $("tools").hidden = ajustar;
    $("ajuste-hint").hidden = !ajustar;
    lousa.setModo(b.dataset.modo);
  }));
  // no modo ajustar: desenhar campo de resposta ou link
  document.querySelectorAll("[data-ajtipo]").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("[data-ajtipo]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    lousa.setAjusteTipo(b.dataset.ajtipo);
    $("aj-dica-campo").hidden = b.dataset.ajtipo !== "campo";
    $("aj-dica-link").hidden = b.dataset.ajtipo !== "link";
  }));
  // ferramentas
  $("tools").addEventListener("click", (e) => {
    const t = e.target.closest("[data-tool]");
    if (t) {
      ferramenta = t.dataset.tool;
      $("tools").querySelectorAll("[data-tool]").forEach((x) => x.setAttribute("aria-pressed", String(x === t)));
      lousa.setFerramenta(ferramenta);
      pintarCores();
      return;
    }
    const c = e.target.closest("[data-cor]");
    if (c) {
      $("cores").querySelectorAll("[data-cor]").forEach((x) => x.setAttribute("aria-pressed", String(x === c)));
      ferramenta === "marca" ? lousa.setCorMarca(c.dataset.cor) : lousa.setCor(c.dataset.cor);
    }
  });
  // tamanho da letra (texto livre e ✓/✗)
  ligarTamanho(lousa, { menor: $("menor"), maior: $("maior"), sel: $("tam-val") });
  ligarCores(document.querySelector(".cores-wrap"));
  ligarFormas(lousa, document.querySelector(".formas-wrap"));
  $("undo").addEventListener("click", () => { if (!lousa.desfazer()) toast("Nada para desfazer."); });
  $("limpar").addEventListener("click", () => {
    const n = lousa.paginaVisivel();
    if (confirm(`Limpar tudo o que foi feito na página ${lousa.posDe(n)}?`)) lousa.limparPagina(n);
  });
  addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.target.closest("input, [contenteditable]")) { e.preventDefault(); lousa.desfazer(); }
  });

  // título e nível
  const salvarMeta = async () => {
    const titulo = $("titulo").value.trim() || mat.titulo;
    $("titulo").value = titulo;
    if (titulo === mat.titulo && ($("nivel").value || null) === (mat.nivel || null)) return;
    try { await atualizarMaterial(mat.id, { titulo, nivel: $("nivel").value || null }); mat.titulo = titulo; mat.nivel = $("nivel").value || null; setTitle(titulo); toast("Salvo."); }
    catch (err) { toast(friendlyError(err)); }
  };
  $("titulo").addEventListener("change", salvarMeta);
  $("titulo").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.target.blur(); } });
  $("nivel").addEventListener("change", salvarMeta);

  // ---------- folhas dos alunos ----------
  let alunos = [], folhas = [];
  async function carregarFolhas() {
    try { folhas = await folhasDoMaterial(mat.id); } catch (err) { folhas = []; toast(friendlyError(err)); }
    $("sec-folhas").hidden = !folhas.length;
    $("folhas").innerHTML = folhas.map((f) => `
      <a class="folha-row" href="folha.html?id=${encodeURIComponent(f.id)}" data-busca="${buscaData(f.data)}">
        <span class="avatar sm" data-av="${esc(f.aluno)}"></span>
        <span class="nome"><b>${esc(f.aluno_nome || "Aluno")}</b><small>Aula de ${f.data.split("-").reverse().join("/")}${f.hora ? ` · ${esc(f.hora)}` : ""}${f.importado ? " · PDF importado" : ""}</small></span>
        ${f.concluida ? `<span class="done-pill">${icon("check")}Concluída</span>` : f.preparada ? `<span class="done-pill prep">Preparado</span>` : `<span class="done-pill warn">Em andamento</span>`}
        ${icon("chev")}
      </a>`).join("");
    listaComBusca($("folhas"), { item: ":scope > .folha-row", placeholder: "Buscar pelo aluno ou pela data (ex.: 09/12)" });
    folhas.forEach((f) => { const a = alunos.find((x) => x.id === f.aluno); const el = $("folhas").querySelector(`[data-av="${CSS.escape(f.aluno)}"]`); if (el) renderAvatar(el, a || { nome: f.aluno_nome }); });
  }
  try { alunos = await listarAlunosBasico(); } catch { alunos = []; }
  await carregarFolhas();

  const dlg = $("dlg-usar");
  dlg.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => dlg.close()));
  const mapa = Object.fromEntries(alunos.map((x) => [x.id, x]));
  const nomeDe = (uid) => mapa[uid]?.nome || "Aluno";
  const dataCurta = (d) => { const [y, m, dd] = d.split("-").map(Number); const t = new Date(y, m - 1, dd).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" }); return t.charAt(0).toUpperCase() + t.slice(1); };
  let aulasAgenda = [];
  async function abrirUsar(preId) {
    $("u-alert").className = "alert"; $("u-alert").textContent = "";
    $("u-aulas").innerHTML = `<p class="hint">Carregando aulas…</p>`;
    dlg.showModal();
    const h = hojeTexto();
    try { aulasAgenda = (await listarPeriodo(somarDias(h, -14), somarDias(h, 14))).map((x) => ({ ...x, alunos: x.alunos.filter((u) => !String(u).startsWith("ext_")) })) // aluno sem app não usa Board
      .filter((x) => x.status !== "cancelada" && x.alunos.length); }
    catch (err) { aulasAgenda = []; toast(friendlyError(err)); }
    // hoje primeiro, depois as próximas, depois as que já passaram (da mais recente)
    const peso = (x) => (x.data === h ? 0 : x.data > h ? 1 : 2);
    aulasAgenda.sort((x, y) => peso(x) - peso(y) || (peso(x) === 2 ? y.data.localeCompare(x.data) || y.hora.localeCompare(x.hora) : x.data.localeCompare(y.data) || x.hora.localeCompare(y.hora)));
    $("u-aulas").innerHTML = aulasAgenda.length ? aulasAgenda.map((x) => {
      const ja = folhas.filter((f) => daAula(f, x.id)).map((f) => f.aluno);
      return `<label class="aula-opt">
        <input type="radio" name="u-aula" value="${esc(x.id)}" ${x.id === preId ? "checked" : ""}>
        <span><b>${x.data === h ? "Hoje" : dataCurta(x.data)} · ${esc(x.hora)}</b>
        <small>${esc(x.alunos.map((u) => firstName(nomeDe(u))).join(", "))} · ${STATUS[x.status]}${ja.length ? ` · já tem Board: ${esc(ja.map((u) => firstName(nomeDe(u))).join(", "))}` : ""}</small></span>
      </label>`;
    }).join("") : `<p class="hint">Nenhuma aula na agenda nestas 4 semanas.</p>`;
    pintarContinuar();
  }
  // aluno que já usou este Board em outra aula: continuar o mesmo (com o que já fez) ou começar um novo
  const anterioresDe = (uid, aulaId) => folhas.filter((f) => f.aluno === uid && !daAula(f, aulaId) && !f.importado)
    .sort((a, b) => b.data.localeCompare(a.data));
  function pintarContinuar() {
    const aula = aulasAgenda.find((x) => x.id === $("f-usar").querySelector("[name=u-aula]:checked")?.value);
    const box = $("u-cont");
    if (!aula) { box.innerHTML = ""; return; }
    const linhas = aula.alunos.filter((u) => !folhas.some((f) => f.aluno === u && daAula(f, aula.id)))
      .map((u) => ({ u, ant: anterioresDe(u, aula.id)[0] })).filter((x) => x.ant);
    box.innerHTML = linhas.map(({ u, ant }) => `
      <fieldset class="u-cont-aluno">
        <legend><b>${esc(firstName(nomeDe(u)))}</b> já usou este Board</legend>
        <label class="aula-opt"><input type="radio" name="c-${esc(u)}" value="${esc(ant.id)}" checked>
          <span><b>Continuar o mesmo Board</b><small>Da aula de ${ant.data.split("-").reverse().join("/")}, com tudo o que já foi feito${ant.concluida && ant.liberado_ate ? ` (parou na pág. ${ant.liberado_ate})` : ""}</small></span></label>
        <label class="aula-opt"><input type="radio" name="c-${esc(u)}" value="novo">
          <span><b>Começar um novo, em branco</b><small>O anterior continua guardado na aula dele</small></span></label>
      </fieldset>`).join("");
  }
  $("u-aulas").addEventListener("change", pintarContinuar);
  $("btn-usar").addEventListener("click", () => abrirUsar(null));
  $("f-usar").addEventListener("submit", async (e) => {
    e.preventDefault();
    const alerta = (html) => { $("u-alert").className = "alert err show"; $("u-alert").innerHTML = html; };
    const aula = aulasAgenda.find((x) => x.id === $("f-usar").querySelector("[name=u-aula]:checked")?.value);
    if (!aula) return alerta("Escolha a aula.");
    $("u-save").disabled = true;
    try {
      // a aula precisa estar coberta pelo pacote de cada aluno
      const falta = await alunosSemPacoteParaAula(aula);
      if (falta.length) {
        return alerta(`<b>${esc(falta.map((u) => firstName(nomeDe(u))).join(", "))} ${falta.length > 1 ? "não têm" : "não tem"} pacote ativo para esta aula.</b> Crie o pacote em Financeiro antes.<br>`
          + falta.map((u) => `<a class="text-link" href="prof-financeiro.html?novo=${encodeURIComponent(u)}">Criar pacote de ${esc(firstName(nomeDe(u)))}</a>`).join(" · "));
      }
      const ja = folhas.filter((f) => daAula(f, aula.id));
      const novos = aula.alunos.filter((u) => !ja.some((f) => f.aluno === u));
      if (!novos.length) { dlg.close(); location.href = `folha.html?id=${encodeURIComponent(ja[0].id)}`; return; }
      // quem escolheu "continuar" leva o Board que já tem; os outros ganham uma cópia em branco
      const escolha = (u) => $("f-usar").querySelector(`[name="c-${CSS.escape(u)}"]:checked`)?.value || "novo";
      const continuar = novos.filter((u) => escolha(u) !== "novo").map((u) => folhas.find((f) => f.id === escolha(u))).filter(Boolean);
      const embranco = novos.filter((u) => escolha(u) === "novo");
      for (const f of continuar) await continuarFolha(f, aula);
      const ids = [...continuar.map((f) => f.id), ...(embranco.length ? await criarFolhas(mat, embranco.map((u) => ({ id: u, nome: nomeDe(u) })), aula) : [])];
      dlg.close();
      if (ids.length === 1 && !ja.length) { location.href = `folha.html?id=${encodeURIComponent(ids[0])}&enviar=1`; return; }
      toast(`${ids.length} Board(s) ligado(s) à aula.`);
      await carregarFolhas();
      // já oferece mandar o link de cada cópia pelo WhatsApp
      try {
        const { carregarFolha } = await import("../lib/folhas-api.js");
        const fs = (await Promise.all(ids.map((id) => carregarFolha(id).catch(() => null)))).filter(Boolean);
        (await import("../lib/whats-ui.js")).abrirBoardWhats(fs);
      } catch {}
      $("sec-folhas").scrollIntoView({ behavior: "smooth" });
    } catch (err) { alerta(esc(friendlyError(err))); }
    finally { $("u-save").disabled = false; }
  });
  // ---------- importar um PDF já preenchido como Board de um aluno ----------
  const dlgImp = $("dlg-imp");
  dlgImp.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => dlgImp.close()));
  let aulasAluno = [];
  async function carregarAulasAluno() {
    const uid = $("m-aluno").value;
    $("m-aula").innerHTML = `<option value="">Carregando…</option>`;
    try { aulasAluno = uid ? (await minhaAgenda(uid, { todas: true })).filter((x) => x.status !== "cancelada").reverse() : []; } catch { aulasAluno = []; }
    $("m-aula").innerHTML = aulasAluno.map((x) => `<option value="${esc(x.id)}">${dataCurta(x.data)} · ${esc(x.hora)} · ${STATUS[x.status]}</option>`).join("")
      + `<option value="">Sem aula na agenda (gabarito antigo)</option>`;
    $("m-data-box").hidden = !!$("m-aula").value;
  }
  $("btn-importar").addEventListener("click", async () => {
    $("m-alert").className = "alert"; $("m-pdf").value = ""; $("m-data").value = hojeTexto();
    $("m-aluno").innerHTML = `<option value="">Escolha o aluno</option>` + alunos.map((x) => `<option value="${esc(x.id)}">${esc(x.nome)}</option>`).join("");
    $("m-aula").innerHTML = ""; $("m-data-box").hidden = true;
    dlgImp.showModal();
  });
  $("m-aluno").addEventListener("change", carregarAulasAluno);
  $("m-aula").addEventListener("change", () => { $("m-data-box").hidden = !!$("m-aula").value; });
  $("f-imp").addEventListener("submit", async (e) => {
    e.preventDefault();
    const alerta = (t) => { $("m-alert").className = "alert err show"; $("m-alert").textContent = t; };
    const uid = $("m-aluno").value, file = $("m-pdf").files[0];
    if (!uid) return alerta("Marque qual é o aluno.");
    const aula = $("m-aula").value ? aulasAluno.find((x) => x.id === $("m-aula").value) : { id: null, data: $("m-data").value, hora: "" };
    if (!aula?.data) return alerta("Escolha a aula ou a data.");
    if (!file) return alerta("Escolha o PDF preenchido.");
    $("m-save").disabled = true; $("m-save").textContent = "Lendo o PDF…";
    let novo = null;
    try {
      const r = await lerPdfPreenchido(file, mat.paginasDados);
      if (!r.total) return alerta("Não encontrei nada preenchido nesse PDF (texto digitado, caneta ou marca-texto).");
      [novo] = await criarFolhas(mat, [{ id: uid, nome: nomeDe(uid) }], aula, { concluida: true, importado: true });
      await gravarEstadoInteiro(novo, r.paginas);
      if (r.paginasPdf !== mat.paginasDados.length) toast(`Atenção: o PDF tem ${r.paginasPdf} páginas e o Board tem ${mat.paginasDados.length}.`);
      dlgImp.close();
      location.href = `folha.html?id=${encodeURIComponent(novo)}`;
    } catch (err) {
      if (novo) excluirFolha(novo).catch(() => {});
      alerta(friendlyError(err));
    } finally { $("m-save").disabled = false; $("m-save").textContent = "Importar"; }
  });

  // veio da Agenda ("Usar um Board nesta aula"): já abre com a aula escolhida
  const aulaPedida = new URLSearchParams(location.search).get("aula");
  if (aulaPedida) abrirUsar(aulaPedida);

  $("btn-del").addEventListener("click", async () => {
    const extra = folhas.length ? ` Os ${folhas.length} Board(s) dos alunos feitos com ele também serão apagados.` : "";
    if (!confirm(`Excluir o Board “${mat.titulo}”?${extra} Isso não pode ser desfeito.`)) return;
    try { if (folhas.length) await excluirFolhasDe("material", mat.id); await excluirMaterial(mat.id); toast("Board excluído."); setTimeout(() => location.replace("prof-materiais.html"), 600); }
    catch (err) { toast(friendlyError(err)); }
  });
}

/** Pede o endereço e o texto do botão de um link (Promise: {url, t} ou null). */
function pedirLink(atual = {}) {
  const d = $("dlg-link");
  const doc = docInfo(atual.url || "");
  let tipo = doc ? "doc" : "site", enviando = false;
  $("lk-url").value = doc ? "" : atual.url || "";
  $("lk-t").value = atual.t || "";
  const erro = (t) => { $("lk-alert").className = t ? "alert err show" : "alert"; $("lk-alert").textContent = t || ""; };
  erro("");
  const mostrar = () => {
    d.querySelectorAll("[data-lktipo]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.lktipo === tipo)));
    $("lk-site").hidden = tipo !== "site"; $("lk-docs").hidden = tipo !== "doc";
    if (tipo === "doc") pintarDocs(doc?.id);
  };
  // lista de documentos (e dos outros Boards, que também abrem por cima)
  async function pintarDocs(escolhido = "") {
    const sel = $("lk-doc"), antes = sel.value || escolhido;
    if (!acervo) {
      sel.innerHTML = `<option value="">Carregando…</option>`;
      try { acervo = await listarTudo(); } catch (err) { sel.innerHTML = `<option value="">—</option>`; erro(friendlyError(err)); return; }
    }
    const grupo = (nome, l) => (l.length ? `<optgroup label="${nome}">${l.map((m) => `<option value="${esc(m.id)}">${esc(m.titulo)}</option>`).join("")}</optgroup>` : "");
    const boards = acervo.boards.filter((m) => m.id !== mat.id && m.capa);
    sel.innerHTML = `<option value="">${acervo.documentos.length || boards.length ? "Escolha…" : "Nenhum ainda: envie um PDF"}</option>${grupo("Documentos", acervo.documentos)}${grupo("Boards", boards)}`;
    sel.value = antes; if (sel.selectedIndex < 0) sel.value = "";
  }
  return new Promise((resolve) => {
    let feito = false;
    const fim = (v) => { if (feito) return; feito = true; d.close(); resolve(v); };
    d.querySelectorAll("[data-lk-close]").forEach((b) => { b.onclick = () => fim(null); });
    d.oncancel = (e) => { if (enviando) e.preventDefault(); };
    d.onclose = () => fim(null);
    d.querySelectorAll("[data-lktipo]").forEach((b) => { b.onclick = () => { tipo = b.dataset.lktipo; erro(""); mostrar(); }; });
    $("lk-pdf").onchange = async () => {
      const f = $("lk-pdf").files[0]; $("lk-pdf").value = "";
      if (!f || enviando) return;
      enviando = true; erro(""); $("lk-save").disabled = true;
      const enviar = d.querySelector(".lk-enviar"); enviar.classList.add("is-busy");
      try {
        const novo = await enviarDocumento(f, { aoProgresso: (t) => { $("lk-enviar-txt").textContent = t; } });
        acervo ||= { boards: [], documentos: [] };
        acervo.documentos.unshift(novo);
        await pintarDocs(); $("lk-doc").value = novo.id;
        toast("Documento salvo.");
      } catch (err) { erro(err?.name === "InvalidPDFException" ? "Esse arquivo não parece ser um PDF válido." : friendlyError(err)); }
      enviando = false; $("lk-save").disabled = false; enviar.classList.remove("is-busy"); $("lk-enviar-txt").textContent = "Enviar PDF novo";
    };
    $("f-link").onsubmit = (e) => {
      e.preventDefault();
      if (enviando) return;
      if (tipo === "doc") {
        const idDoc = $("lk-doc").value;
        if (!idDoc) return erro("Escolha um documento da lista ou envie um PDF.");
        const nome = $("lk-doc").selectedOptions[0].textContent;
        return fim({ url: urlDocumento(idDoc), t: $("lk-t").value.trim() || `📄 ${nome}`.slice(0, 40) });
      }
      let url = $("lk-url").value.trim();
      if (url && !/^https?:\/\//i.test(url)) url = "https://" + url;
      try { if (!url) throw 0; new URL(url); } catch { return erro("Cole um endereço válido (ex.: https://youtu.be/…)."); }
      fim({ url, t: $("lk-t").value.trim() });
    };
    mostrar();
    d.showModal();
    setTimeout(() => (tipo === "doc" ? $("lk-doc") : $("lk-url")).focus(), 50);
  });
}
