import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { listarTudo, converterPdf, salvarMaterial, criarBoardEmBranco, enviarDocumento, renomearDocumento, excluirMaterial } from "../lib/materiais-api.js";
import { esc, icon } from "../lib/questoes.js";
import { abrirDocumento } from "../lib/documento.js";
import { listaComBusca } from "../lib/lista-ui.js";
import { obterItem } from "../lib/agenda-api.js";
import { folhasDoAluno, daAula, continuarFolha } from "../lib/folhas-api.js";
import { alunosSemPacoteParaAula } from "../lib/financeiro-api.js";

setTitle("Boards");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("professora");
const dataBr = (s) => (s ? new Date(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).replace(".", "") : "");
let ocupado = false;

let todos = [], docs = [];
const aulaPedida = new URLSearchParams(location.search).get("aula"); // veio da Agenda: escolher o Board para esta aula
const semAcento = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

// Mostra as 3 primeiras fileiras; "Mostrar mais" abre outras 3 (no celular, onde a fileira tem um só, abre 6)
const FILEIRAS = 3;
let toques = 0, colunasAgora = 0;
const colunas = () => getComputedStyle($("list")).gridTemplateColumns.split(" ").length || 1;

function render() {
  colunasAgora = colunas();
  const q = semAcento($("busca").value.trim());
  const nv = $("f-nivel").value;
  const lista = todos.filter((m) => (!q || semAcento(m.titulo).includes(q)) && (!nv || (nv === "-" ? !m.nivel : m.nivel === nv)));
  $("count").textContent = todos.length ? (lista.length === todos.length ? `${todos.length} Board(s)` : `${lista.length} de ${todos.length}`) : "";
  const limite = FILEIRAS * colunasAgora + toques * Math.max(FILEIRAS * colunasAgora, 6);
  const resto = Math.max(0, lista.length - limite);
  $("mais-box").hidden = !resto;
  $("btn-mostrar").textContent = `Mostrar mais (${resto})`;
  $("list").innerHTML = lista.length ? lista.slice(0, limite).map((m) => `
    <a class="mat-card ${m.capa ? "" : "is-broken"}" href="prof-material.html?id=${encodeURIComponent(m.id)}${aulaPedida ? `&aula=${encodeURIComponent(aulaPedida)}` : ""}">
      ${m.capa ? `<img src="${esc(m.capa)}" alt="" loading="lazy">` : `<span class="mat-nocapa">Cadastro incompleto</span>`}
      <span class="mat-body">
        <b>${esc(m.titulo)}</b>
        <small>${m.paginas} página(s) · ${m.campos} campo(s)${m.nivel ? ` · ${esc(m.nivel)}` : ""}</small>
        <small>${dataBr(m.criado_em)}</small>
      </span>
    </a>`).join("")
    : todos.length ? `<div class="empty"><strong>Nenhum Board encontrado</strong>Tente outro nome ou nível.</div>`
    : `<div class="empty"><strong>Nenhum Board ainda</strong>Envie o primeiro PDF acima.</div>`;
}

async function carregar() {
  try { ({ boards: todos, documentos: docs } = await listarTudo()); } catch (err) { todos = []; toast(friendlyError(err)); }
  render();
  pintarDocs();
}

// ---------- documentos (PDFs que abrem por cima do Board) ----------
function pintarDocs() {
  $("docs").innerHTML = docs.length ? docs.map((d) => `
    <div class="folha-row doc-row" data-id="${esc(d.id)}">
      <button type="button" class="doc-abrir" data-doc-a="abrir">${d.capa ? `<img src="${esc(d.capa)}" alt="" loading="lazy">` : `<span class="doc-sem">📄</span>`}
        <span class="nome"><b>${esc(d.titulo)}</b><small>${d.capa ? `${d.paginas} ${d.paginas === 1 ? "página" : "páginas"}${d.criado_em ? ` · ${dataBr(d.criado_em)}` : ""}` : "Envio incompleto: exclua e envie de novo"}</small></span></button>
      <span class="doc-acoes"><button type="button" class="act" data-doc-a="nome">${icon("edit")}Renomear</button><button type="button" class="act danger" data-doc-a="del">${icon("trash")}Excluir</button></span>
    </div>`).join("") : `<div class="empty"><strong>Nenhum documento ainda</strong>Envie um PDF para mostrar por cima do Board.</div>`;
  listaComBusca($("docs"), { item: ":scope > .doc-row", placeholder: "Buscar documento pelo nome" });
}
async function enviarDoc(file) {
  if (ocupado || !file) return;
  ocupado = true;
  const b = document.querySelector('label[for="doc-pdf"]'); b.classList.add("is-busy");
  try {
    const d = await enviarDocumento(file, { aoProgresso: (t) => { $("doc-enviar").textContent = t; } });
    toast(`Documento salvo: ${d.titulo}`);
    ({ documentos: docs } = await listarTudo());
    pintarDocs();
  } catch (err) { toast(err?.name === "InvalidPDFException" ? "Esse arquivo não parece ser um PDF válido." : friendlyError(err)); }
  ocupado = false; b.classList.remove("is-busy"); $("doc-enviar").textContent = "Enviar PDF";
}
async function acaoDoc(b) {
  const d = docs.find((x) => x.id === b.closest(".doc-row").dataset.id);
  if (!d) return;
  if (b.dataset.docA === "abrir") return abrirDocumento(d.id, { titulo: d.titulo });
  if (b.dataset.docA === "nome") {
    const t = (prompt("Nome do documento:", d.titulo) || "").trim().slice(0, 160);
    if (!t || t === d.titulo) return;
    try { await renomearDocumento(d.id, t); d.titulo = t; pintarDocs(); toast("Salvo."); } catch (err) { toast(friendlyError(err)); }
    return;
  }
  if (!confirm(`Excluir "${d.titulo}"? Os botões que abrem este documento nos Boards vão parar de funcionar.`)) return;
  b.disabled = true;
  try { await excluirMaterial(d.id); docs = docs.filter((x) => x !== d); pintarDocs(); toast("Documento excluído."); } catch (err) { toast(friendlyError(err)); b.disabled = false; }
}

async function enviar(file) {
  if (ocupado || !file) return;
  if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) return toast("Escolha um arquivo PDF.");
  ocupado = true;
  $("drop").hidden = true; $("conv").hidden = false;
  const passo = (txt, frac) => { $("conv-txt").textContent = txt; $("conv-bar").style.width = `${Math.round(frac * 100)}%`; };
  try {
    const mat = await converterPdf(file, { aoProgresso: (n, t) => passo(`Convertendo página ${n} de ${t}…`, (n / t) * 0.6) });
    const campos = mat.paginas.reduce((s, x) => s + x.campos.length, 0);
    const id = await salvarMaterial(mat, { aoProgresso: (n, t) => passo(`Salvando página ${n} de ${t}…`, 0.6 + (n / t) * 0.4) });
    passo(`Pronto! ${mat.paginas.length} páginas e ${campos} campos de resposta.`, 1);
    ocupado = false; // já salvou: abrir o material não precisa de aviso
    toast("Board criado. Confira os campos.");
    setTimeout(() => location.assign(`prof-material.html?id=${encodeURIComponent(id)}`), 600);
  } catch (err) {
    console.error(err);
    toast(err?.name === "InvalidPDFException" ? "Esse arquivo não parece ser um PDF válido." : friendlyError(err));
    $("drop").hidden = false; $("conv").hidden = true;
    ocupado = false;
  }
}

// Board sem PDF: começa com uma página em branco (dá para pôr vídeo, campos e links, e acrescentar mais páginas)
document.getElementById("btn-branco")?.addEventListener("click", async () => {
  if (ocupado) return;
  const titulo = (prompt("Nome do Board:", "Board em branco") || "").trim();
  if (!titulo) return;
  ocupado = true;
  try {
    const id = await criarBoardEmBranco(titulo);
    ocupado = false;
    toast("Board criado.");
    setTimeout(() => location.assign(`prof-material.html?id=${encodeURIComponent(id)}${aulaPedida ? `&aula=${encodeURIComponent(aulaPedida)}` : ""}`), 400);
  } catch (err) { ocupado = false; toast(friendlyError(err)); }
});

/** Vindo da Agenda: os Boards que os alunos desta aula já usaram, para continuar do ponto em que pararam. */
async function mostrarContinuar() {
  const aula = await obterItem(aulaPedida);
  if (!aula) return;
  const br = (d) => d.split("-").reverse().join("/");
  $("aula-banner").textContent = `Aula de ${br(aula.data)}${aula.hora ? ` às ${aula.hora}` : ""}: continue um Board que o aluno já usou ou escolha um novo abaixo.`;
  const listas = await Promise.all(aula.alunos.map((u) => folhasDoAluno(u).catch(() => [])));
  const ja = new Set(listas.flat().filter((f) => daAula(f, aula.id)).map((f) => f.aluno));
  // por aluno: o último uso de cada Board (sem os já ligados a esta aula)
  const itens = listas.flatMap((l) => {
    const vistos = new Set();
    return l.filter((f) => !f.importado && !daAula(f, aula.id) && !ja.has(f.aluno))
      .sort((a, b) => b.data.localeCompare(a.data))
      .filter((f) => !vistos.has(f.material) && vistos.add(f.material)).slice(0, 6);
  });
  if (!itens.length) return;
  const capa = Object.fromEntries(todos.map((m) => [m.id, m.capa]));
  $("cont-lista").innerHTML = itens.map((f) => `
    <article class="cont-item">
      ${capa[f.material] ? `<img src="${esc(capa[f.material])}" alt="" loading="lazy">` : `<span class="cont-sem"></span>`}
      <span class="cont-txt"><b>${esc(f.titulo)}</b>
        <small>${esc((f.aluno_nome || "Aluno").split(" ")[0])} · aula de ${br(f.data)} · ${f.concluida ? (f.liberado_ate ? `parou na pág. ${f.liberado_ate}` : "concluído") : "em andamento"}</small></span>
      <span class="cont-acoes">
        <a class="act" href="folha.html?id=${encodeURIComponent(f.id)}">Ver</a>
        <button class="btn btn-primary" type="button" data-cont="${esc(f.id)}">Continuar nesta aula</button>
      </span>
    </article>`).join("");
  $("cont-box").hidden = false;
  $("cont-lista").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-cont]"); if (!b) return;
    const f = itens.find((x) => x.id === b.dataset.cont);
    b.disabled = true;
    try {
      const falta = await alunosSemPacoteParaAula({ ...aula, alunos: [f.aluno] });
      if (falta.length) { toast("Sem pacote ativo para esta aula. Crie o pacote em Financeiro."); setTimeout(() => location.assign(`prof-financeiro.html?novo=${encodeURIComponent(f.aluno)}`), 1200); return; }
      await continuarFolha(f, aula);
      location.assign(`folha.html?id=${encodeURIComponent(f.id)}`);
    } catch (err) { toast(friendlyError(err)); b.disabled = false; }
  });
}

if (p) {
  $("logout").addEventListener("click", logout);
  const filtrar = () => { toques = 0; render(); };
  $("busca").addEventListener("input", filtrar);
  $("f-nivel").addEventListener("change", filtrar);
  $("btn-mostrar").addEventListener("click", () => {
    const antes = $("list").children.length;
    toques++; render();
    $("list").children[antes]?.focus({ preventScroll: true }); // quem usa teclado segue do primeiro que apareceu
  });
  addEventListener("resize", () => { if (todos.length && colunas() !== colunasAgora) render(); }); // girou a tela: fileiras inteiras
  if (aulaPedida) {
    // vindo da Agenda: o aviso e o "continuar" sobem para antes do envio de PDF
    const envio = $("drop").parentElement.closest("section, .card, .upload-card") || $("drop").parentElement;
    envio.before($("aula-banner"), $("cont-box"));
    $("aula-banner").hidden = false;
    $("aula-banner").textContent = "Escolha o Board para usar na aula que você abriu na Agenda.";
  }
  await carregar();
  if (aulaPedida) mostrarContinuar().catch(() => {});
  $("pdf").addEventListener("change", () => enviar($("pdf").files[0]));
  $("doc-pdf").addEventListener("change", () => { const f = $("doc-pdf").files[0]; $("doc-pdf").value = ""; enviarDoc(f); });
  $("docs").addEventListener("click", (e) => { const b = e.target.closest("[data-doc-a]"); if (b) acaoDoc(b); });
  const drop = $("drop");
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("is-over"); }));
  drop.addEventListener("drop", (e) => enviar(e.dataTransfer.files[0]));
  addEventListener("beforeunload", (e) => { if (ocupado) { e.preventDefault(); e.returnValue = ""; } });
}
