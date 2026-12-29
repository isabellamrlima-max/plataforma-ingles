import { requireRole, logout, toast, friendlyError, registerSW, setTitle, renderAvatar, firstName, setUnsaved } from "../lib/core.js";
import { listarParaAgenda } from "../lib/externos-api.js";
import { listarAulas, salvarAula, excluirAula } from "../lib/aulas-api.js";
import { esc, icon, seloListening } from "../lib/questoes.js";
import { criarSeletor } from "../lib/seletor-alunos.js";
import { criarBuscaHomework } from "../lib/busca-homework.js";
import { listarTodos } from "../lib/homework-api.js";
import { obterItem, definirDocumentos, definirStatus, aulasConsumidas, salvarItem, registrarDada, desligarConteudo, excluirItem, CONSOME, listarPeriodo, jaComecou } from "../lib/agenda-api.js";
import { abrirEncerrar } from "../lib/encerrar-aula.js";
import { alunosSemPacote } from "../lib/financeiro-api.js";
import { todasAsFolhas, daAula } from "../lib/folhas-api.js";
import { listaComBusca, buscaData } from "../lib/lista-ui.js";
import { criarEscolhaDocs, pilulasDocs, biblioteca } from "../lib/docs-aula.js";
import { abrirDocumento } from "../lib/documento.js";

let folhas = [];          // cópias de materiais usadas nas aulas (ligadas pela data + aluno)
const folhasDaAula = (a, aulaAgenda) => {
  // ligado pela aula da agenda; Boards antigos (sem aula) pela data + aluno
  const l = folhas.filter((f) => (f.aula ? daAula(f, aulaAgenda) : f.data === a.data && (a.alunos || []).includes(f.aluno)));
  return l.length ? `<div class="lesson-hws">${l.map((f) => `<a class="hw-pill" href="folha.html?id=${encodeURIComponent(f.id)}">${icon("edit")}${esc(f.titulo)} · ${esc(firstName(f.aluno_nome))}</a>`).join("")}</div>` : "";
};

const docsDaAula = (g) => { const h = pilulasDocs(g?.documentos, docsPorId); return h ? `<div class="lesson-hws">${h}</div>` : ""; };

setTitle("Minhas Aulas");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("professora");
const hoje = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const agoraHora = () => `${String(new Date().getHours()).padStart(2, "0")}:00`;
const horaDe = (isoTxt) => { const d = new Date(isoTxt || Date.now()); return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; };
const dataLonga = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  const txt = new Date(y, m - 1, d).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "short", year: "numeric" });
  return txt.charAt(0).toUpperCase() + txt.slice(1);
};

let alunos = [];
let aulas = [];
let seletor = null;
let buscaHw = null;   // exercícios do banco ligados à aula
let hwPorId = {};
let escolhaDocs = null, docsPorId = {}; // documentos da biblioteca ligados à aula (ficam no item da Agenda)
let daAgenda = new URLSearchParams(location.search).get("agenda"); // veio de "Marcar como dada"
let pendentes = [];      // aulas dadas na Agenda (e as de hoje) que ainda não têm tema registrado
let statusDoConteudo = {}; // id do conteúdo -> "realizada" | "falta"
let agendaDe = {};         // id do conteúdo -> item da agenda ligado (o que desconta do pacote)
let daAgendaItem = null;
let editando = null;
let filtro = "";
const porId = () => Object.fromEntries(alunos.map((a) => [a.id, a]));

// ---------- Filtro por aluno na lista ----------
function renderFiltro() {
  const usados = new Set([...aulas, ...pendentes].flatMap((a) => a.alunos));
  const lista = alunos.filter((a) => usados.has(a.id));
  $("filter").hidden = !lista.length;
  $("filter").innerHTML = `<button type="button" class="sf" data-f="" aria-pressed="${!filtro}"><span class="sf-all">Todos</span></button>` +
    lista.map((a) => `<button type="button" class="sf" data-f="${esc(a.id)}" aria-pressed="${filtro === a.id}" title="${esc(a.nome)}">
      <span class="avatar sm" data-av="${esc(a.id)}"></span><span class="sf-name">${esc(firstName(a.nome))}</span></button>`).join("");
  lista.forEach((a) => renderAvatar($("filter").querySelector(`[data-av="${CSS.escape(a.id)}"]`), a));
}

const selo = (st, planejada = false) => (st === "falta" ? `<span class="done-pill miss">Falta · consumida</span>` : st === "agendada" ? `<span class="done-pill warn">${planejada ? "Agendada · tema adiantado" : "Hoje · agendada"}</span>` : `<span class="done-pill">${icon("check")}Dada</span>`);
const seloNaoDescontada = `<span class="done-pill warn">Não descontada do pacote</span>`;

function renderAulas() {
  const mapa = porId();
  const itens = [
    ...aulas.map((a) => ({ ...a, tipo: "aula" })),
    ...pendentes.map((g) => ({ ...g, tipo: "pend" })),
  ].filter((a) => !filtro || a.alunos.includes(filtro))
    .sort((a, b) => b.data.localeCompare(a.data) || (a.tipo === "pend" ? -1 : 1));
  const pessoas = (ids) => {
    const presentes = ids.map((id) => mapa[id]).filter(Boolean);
    return `<div class="lesson-people">
        <span class="stack">${presentes.slice(0, 6).map((s) => `<span class="avatar xs" data-av="${esc(s.id)}" title="${esc(s.nome)}"></span>`).join("")}</span>
        <span class="hint">${presentes.length ? esc(presentes.map((s) => firstName(s.nome)).join(", ")) : "Sem alunos"}</span>
      </div>`;
  };
  $("list").innerHTML = itens.length ? itens.map((a) => a.tipo === "pend" ? `
    <article class="lesson-card is-pending" data-busca="${buscaData(a.data)}">
      <div class="lesson-top"><span class="eyebrow">${dataLonga(a.data)} · ${a.hora}</span>${selo(a.status)}</div>
      <h3 class="hw-title muted">${a.status === "falta" ? "O aluno faltou" : "Tema ainda não registrado"}</h3>
      ${a.status === "falta" && a.obs ? `<p class="lesson-obs">${esc(a.obs)}</p>` : ""}
      ${folhasDaAula(a, a.id)}
      ${docsDaAula(a)}
      ${pessoas(a.alunos)}
      <div class="hw-actions">
        <button class="act primary" type="button" data-reg="${a.id}">${icon(a.status === "agendada" && jaComecou(a) ? "check" : "edit")}${a.status === "falta" ? "Registro da aula" : a.status !== "agendada" ? "Completar registro" : jaComecou(a) ? "Encerrar aula" : "Adiantar tema"}</button>
        <a class="act" href="prof-materiais.html?aula=${encodeURIComponent(a.id)}">${icon("plus")}Board</a>
        ${a.status === "agendada" ? "" : `<button class="act danger" type="button" data-del-pend="${a.id}">${icon("trash")}Excluir</button>`}
      </div>
    </article>` : `
    <article class="lesson-card ${editando === a.id ? "is-editing" : ""}" data-busca="${buscaData(a.data)}">
      <div class="lesson-top"><span class="eyebrow">${dataLonga(a.data)}${agendaDe[a.id] ? ` · ${agendaDe[a.id].hora}` : ""}</span>${agendaDe[a.id] ? selo(statusDoConteudo[a.id], a.planejada) : seloNaoDescontada}</div>
      <h3 class="hw-title">${esc(a.tema)}</h3>
      ${a.observacoes ? `<p class="lesson-obs">${esc(a.observacoes)}</p>` : ""}
      ${a.homeworks?.length ? `<div class="lesson-hws">${a.homeworks.map((h) => `<a class="hw-pill" href="prof-homework-editor.html?id=${encodeURIComponent(h.id)}">${icon("homework")}${esc(h.titulo)}${seloListening(hwPorId[h.id])}</a>`).join("")}</div>` : ""}
      ${folhasDaAula(a, agendaDe[a.id]?.id)}
      ${docsDaAula(agendaDe[a.id])}
      ${pessoas(a.alunos)}
      <div class="hw-actions">
        ${agendaDe[a.id] ? "" : `<button class="act primary" type="button" data-descontar="${a.id}">${icon("check")}Descontar do pacote</button>`}
        <button class="act primary" type="button" data-edit="${a.id}">${icon("edit")}Editar</button>
        <button class="act danger" type="button" data-del="${a.id}">${icon("trash")}Excluir</button>
      </div>
    </article>`).join("")
    : `<div class="empty"><strong>${aulas.length || pendentes.length ? "Nenhuma aula com esse aluno" : "Nenhuma aula ainda"}</strong>${aulas.length || pendentes.length ? "Escolha outro aluno ou “Todos”." : "Agende na Agenda. As aulas de hoje e as já dadas aparecem aqui."}</div>`;
  $("list").querySelectorAll("[data-av]").forEach((el) => { const s = mapa[el.dataset.av]; if (s) renderAvatar(el, s); });
  listaComBusca($("list"), { item: ":scope > .lesson-card" });
  const total = aulas.length + pendentes.length;
  $("count").textContent = total ? `${itens.length} de ${total}` : "";
}

/** Bloqueia o registro quando algum aluno está sem pacote, com atalho para criar. */
async function exigirPacote(uids) {
  const falta = await alunosSemPacote(uids);
  if (!falta.length) return true;
  const mapa = porId();
  const nomes = falta.map((id) => firstName(mapa[id]?.nome || "Aluno"));
  const a = $("a-alert");
  a.className = "alert err show";
  a.innerHTML = `<b>${esc(nomes.join(", "))} ${falta.length > 1 ? "não têm" : "não tem"} pacote ativo</b> (ou o pacote acabou). `
    + `Para a aula ser descontada, crie um pacote em Financeiro antes de registrar.<br>`
    + falta.map((id) => `<a class="text-link" href="prof-financeiro.html?novo=${encodeURIComponent(id)}">Criar pacote de ${esc(firstName(mapa[id]?.nome || "aluno"))}</a>`).join(" · ");
  a.scrollIntoView({ behavior: "smooth", block: "center" });
  return false;
}

function say(msg, kind = "err") {
  const a = $("a-alert");
  a.className = `alert ${kind} show`;
  a.textContent = msg;
}

const dlgAula = () => $("dlg-aula");
/** Mostra data/alunos como resumo (aula da agenda) ou como campos (registro antigo, fora da agenda). */
function modoAgenda(g) {
  const mapa = porId();
  $("a-resumo").hidden = !g; $("a-quando").hidden = !!g; $("a-quem").hidden = !!g;
  if (g) $("a-resumo").innerHTML = `<b>${dataLonga(g.data)} · ${esc(g.hora)}</b><span>${esc(g.alunos.map((u) => mapa[u]?.nome || "Aluno").join(", "))}</span><small>Para mudar data, horário ou alunos, use a <a class="text-link" href="prof-agenda.html">Agenda</a>.</small>`;
  const bs = g ? folhas.filter((f) => daAula(f, g.id)) : [];
  $("a-boards-box").hidden = !g;
  $("a-docs-box").hidden = !g; escolhaDocs?.set(g?.documentos);
  if (g) $("a-boards").innerHTML = bs.map((f) => `<a class="hw-pill" href="folha.html?id=${encodeURIComponent(f.id)}">${icon("edit")}${esc(f.titulo)} · ${esc(firstName(f.aluno_nome))}</a>`).join("")
    + `<a class="text-link" href="prof-materiais.html?aula=${encodeURIComponent(g.id)}">${icon("plus")}${bs.length ? "Outro Board" : "Usar um Board nesta aula"}</a>`;
}
let planejar = false; // "Adiantar tema" de uma aula que ainda não começou: a aula continua agendada
function abrirRegistro(g) {
  limparCampos();
  planejar = true;
  $("a-data").value = g.data;
  $("a-hora").value = g.hora;
  daAgenda = g.id;
  daAgendaItem = g;
  seletor.set(g.alunos);
  modoAgenda(g);
  if (g.tema && !$("a-tema").value) $("a-tema").value = g.tema;
  $("t-form").textContent = "Adiantar tema";
  $("form-lead").textContent = "Planejamento: a aula continua agendada. Ao encerrar, tudo já vem preenchido.";
  $("btn-save").textContent = "Salvar";
  if (!dlgAula().open) dlgAula().showModal();
  $("a-tema").focus();
}
function limparCampos() {
  editando = null;
  daAgenda = null;
  daAgendaItem = null;
  seletor.set([]);
  buscaHw?.set([]);
  $("f-aula").reset();
  $("a-data").value = hoje();
  $("a-hora").value = agoraHora();
  $("a-alert").className = "alert";
}

function limparForm() {
  if (dlgAula().open) dlgAula().close();
  editando = null;
  daAgenda = null;
  daAgendaItem = null;
  seletor.set([]);
  buscaHw?.set([]);
  $("f-aula").reset();
  $("a-data").value = hoje();
  $("a-hora").value = agoraHora();
  $("a-alert").className = "alert";
  setUnsaved(false);
  renderAulas();
}

function editar(id) {
  const a = aulas.find((x) => x.id === id);
  if (!a) return;
  limparCampos();
  editando = id;
  $("a-tema").value = a.tema;
  $("a-data").value = a.data;
  $("a-hora").value = agendaDe[id]?.hora || horaDe(a.criado_em);
  $("a-obs").value = a.observacoes;
  seletor.set(a.alunos);
  buscaHw?.set(a.homeworks);
  modoAgenda(agendaDe[id] || null);
  $("t-form").textContent = "Editar aula";
  $("form-lead").textContent = a.tema;
  $("btn-save").textContent = "Salvar alterações";
  renderAulas();
  if (!dlgAula().open) dlgAula().showModal();
}

async function carregar() {
  try { aulas = await listarAulas(); } catch (err) { aulas = []; toast(friendlyError(err)); }
  try { folhas = await todasAsFolhas(); } catch { folhas = []; }
  try {
    const [dadas, deHoje] = await Promise.all([aulasConsumidas(), listarPeriodo(hoje(), hoje())]);
    const soExternos = (g) => (g.alunos || []).length > 0 && g.alunos.every((u) => String(u).startsWith("ext_"));
    const semTema = (g) => !soExternos(g) && (!g.conteudo_id || !aulas.some((a) => a.id === g.conteudo_id));
    const hojeAgendadas = deHoje.filter((g) => g.status === "agendada");
    pendentes = dadas.filter(semTema)
      .concat(hojeAgendadas.filter(semTema)); // aula de hoje: dá para adiantar o tema (fica como planejamento)
    const ligadas = [...dadas, ...hojeAgendadas].filter((g) => g.conteudo_id);
    statusDoConteudo = Object.fromEntries(ligadas.map((g) => [g.conteudo_id, g.status]));
    agendaDe = Object.fromEntries(ligadas.map((g) => [g.conteudo_id, g]));
  } catch { pendentes = []; agendaDe = {}; }
  // nomes dos documentos: só lê a biblioteca se alguma aula usa
  if ([...Object.values(agendaDe), ...pendentes].some((g) => g.documentos?.length)) {
    try { docsPorId = Object.fromEntries((await biblioteca()).map((d) => [d.id, d])); } catch {}
  }
  renderFiltro();
  renderAulas();
}

if (p) {
  $("logout").addEventListener("click", logout);
  $("a-data").value = hoje();
  $("a-hora").value = agoraHora();
  try { alunos = await listarParaAgenda(); } catch (err) { toast(friendlyError(err)); }
  seletor = criarSeletor("pick", alunos, { aoMudar: () => setUnsaved(true) });
  let banco = [];
  try { banco = await listarTodos(); } catch { /* sem banco: a busca mostra vazio */ }
  hwPorId = Object.fromEntries(banco.map((h) => [h.id, h]));
  buscaHw = criarBuscaHomework("hw", banco, { aoMudar: () => setUnsaved(true) });
  escolhaDocs = criarEscolhaDocs($("a-docs"), { aoMudar: () => setUnsaved(true) });
  await carregar();

  // Vindo da Agenda: já preenche data e alunos da aula marcada
  if (daAgenda) {
    try {
      const g = await obterItem(daAgenda);
      if (g) {
        history.replaceState(null, "", location.pathname);
        abrirEncerrar(g, { alunos, aoSalvar: carregar });
      }
    } catch { /* aula não encontrada: fica na lista */ }
    daAgenda = null;
  }

  $("f-aula").addEventListener("input", () => setUnsaved(true));
  $("btn-cancel").addEventListener("click", () => limparForm());
  $("btn-x").addEventListener("click", () => limparForm());
  dlgAula().addEventListener("close", () => { if (editando || daAgenda) { editando = null; daAgenda = null; daAgendaItem = null; renderAulas(); } setUnsaved(false); });

  $("f-aula").addEventListener("submit", async (e) => {
    e.preventDefault();
    const tema = $("a-tema").value.trim();
    const data = $("a-data").value;
    const hora = $("a-hora").value;
    const sel = seletor.get();
    if (!tema) return say("Escreva o tema da aula.");
    if (!data) return say("Informe a data da aula.");
    if (!hora) return say("Informe o horário da aula.");
    if (!sel.length) return say("Selecione pelo menos um aluno.");
    const btn = $("btn-save");
    btn.disabled = true;
    try {
      const ligado = editando ? agendaDe[editando] : daAgendaItem;
      // Quem ainda não teve esta aula descontada precisa de pacote com aula disponível
      const jaDescontados = ligado && CONSOME.includes(ligado.status) ? ligado.alunos : [];
      const novos = sel.filter((uid) => !jaDescontados.includes(uid));
      // aula ainda agendada: só planejamento (não desconta nem marca como dada)
      const planejada = !!ligado && ligado.status === "agendada" && (editando ? !!aulas.find((x) => x.id === editando)?.planejada : planejar);
      const precisaConferir = planejada ? [] : editando ? (ligado ? novos : []) : novos;
      if (precisaConferir.length && !(await exigirPacote(precisaConferir))) { btn.disabled = false; return; }

      const dadosAula = { id: editando, tema, data, alunos: sel, observacoes: $("a-obs").value, homeworks: buscaHw?.get() || [], planejada };
      const conteudoId = await salvarAula(dadosAula);
      if (editando) {
        // mantém a aula da agenda igual ao registro (alunos, data, horário)
        if (ligado) await salvarItem({ ...ligado, alunos: sel, data, hora });
      } else if (daAgendaItem && planejada) {
        await salvarItem({ ...daAgendaItem, alunos: sel, data, hora, tema });
        await definirStatus(daAgendaItem.id, "agendada", conteudoId);
      } else {
        await registrarDada({ data, hora, alunos: sel, conteudo_id: conteudoId });
      }
      await escolhaDocs?.esperar();
      if (ligado && escolhaDocs?.mudou()) await definirDocumentos(ligado.id, escolhaDocs.get());
      toast(editando ? "Aula atualizada." : planejada ? "Planejamento salvo. A aula continua agendada; ao encerrar, tudo já vem preenchido." : "Tema registrado.");
      limparForm();
      await carregar();
    } catch (err) {
      say(friendlyError(err));
    }
    btn.disabled = false;
  });

  $("filter").addEventListener("click", (e) => {
    const b = e.target.closest(".sf");
    if (!b) return;
    filtro = b.dataset.f;
    renderFiltro();
    renderAulas();
  });

  $("list").addEventListener("click", async (e) => {
    const doc = e.target.closest("[data-doc-abrir]");
    if (doc && !e.ctrlKey && !e.metaKey) { e.preventDefault(); return abrirDocumento(doc.dataset.docAbrir, { titulo: doc.textContent.trim() }); }
    const reg = e.target.closest("[data-reg]");
    if (reg) {
      const g = pendentes.find((x) => x.id === reg.dataset.reg);
      if (!g) return;
      if (g.status === "agendada" && !jaComecou(g)) return abrirRegistro(g); // ainda não começou: só adianta o tema
      return abrirEncerrar(g, { alunos, aoSalvar: carregar });
    }
    const ed = e.target.closest("[data-edit]");
    if (ed) return editar(ed.dataset.edit);
    const desc = e.target.closest("[data-descontar]");
    if (desc) {
      const a = aulas.find((x) => x.id === desc.dataset.descontar);
      if (!a) return;
      desc.disabled = true;
      try {
        if (!(await exigirPacote(a.alunos))) { desc.disabled = false; return; }
        await registrarDada({ data: a.data, hora: horaDe(a.criado_em), alunos: a.alunos, conteudo_id: a.id });
        toast("Aula descontada do pacote.");
        await carregar();
      } catch (err) { desc.disabled = false; toast(friendlyError(err)); }
      return;
    }
    const delP = e.target.closest("[data-del-pend]");
    if (delP) {
      const g = pendentes.find((x) => x.id === delP.dataset.delPend);
      if (!g || !confirm(`Excluir a aula de ${g.data.split("-").reverse().join("/")} às ${g.hora}? Ela sai da agenda e volta para o pacote do aluno.`)) return;
      try { await excluirItem(g.id); toast("Aula excluída."); await carregar(); }
      catch (err) { toast(friendlyError(err)); }
      return;
    }
    const del = e.target.closest("[data-del]");
    if (!del) return;
    const a = aulas.find((x) => x.id === del.dataset.del);
    const g = agendaDe[a.id];
    const volta = g?.origem === "conteudos" ? " A aula volta para o pacote do aluno." : "";
    if (!confirm(`Excluir a aula “${a.tema}” de ${a.data.split("-").reverse().join("/")}?${volta}`)) return;
    try {
      await excluirAula(a.id);
      // aula criada aqui: some da agenda (devolve ao pacote); aula da agenda: só perde o tema
      if (g) g.origem === "conteudos" ? await excluirItem(g.id) : await desligarConteudo(g.id);
      if (editando === a.id) limparForm();
      toast("Aula excluída.");
      await carregar();
    } catch (err) { toast(friendlyError(err)); }
  });
}
