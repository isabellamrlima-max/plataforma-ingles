import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { listarMateriais, converterPdf, salvarMaterial } from "../lib/materiais-api.js";
import { esc } from "../lib/questoes.js";

setTitle("Boards");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("professora");
const dataBr = (s) => (s ? new Date(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).replace(".", "") : "");
let ocupado = false;

let todos = [];
const aulaPedida = new URLSearchParams(location.search).get("aula"); // veio da Agenda: escolher o Board para esta aula
const semAcento = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function render() {
  const q = semAcento($("busca").value.trim());
  const nv = $("f-nivel").value;
  const lista = todos.filter((m) => (!q || semAcento(m.titulo).includes(q)) && (!nv || (nv === "-" ? !m.nivel : m.nivel === nv)));
  $("count").textContent = todos.length ? (lista.length === todos.length ? `${todos.length} Board(s)` : `${lista.length} de ${todos.length}`) : "";
  $("list").innerHTML = lista.length ? lista.map((m) => `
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
  try { todos = await listarMateriais(); } catch (err) { todos = []; toast(friendlyError(err)); }
  render();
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

if (p) {
  $("logout").addEventListener("click", logout);
  $("busca").addEventListener("input", render);
  $("f-nivel").addEventListener("change", render);
  if (aulaPedida) {
    $("aula-banner").hidden = false;
    $("aula-banner").textContent = "Escolha o Board para usar na aula que você abriu na Agenda.";
  }
  await carregar();
  $("pdf").addEventListener("change", () => enviar($("pdf").files[0]));
  const drop = $("drop");
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("is-over"); }));
  drop.addEventListener("drop", (e) => enviar(e.dataTransfer.files[0]));
  addEventListener("beforeunload", (e) => { if (ocupado) { e.preventDefault(); e.returnValue = ""; } });
}
