// Biblioteca de documentos: PDFs de consulta, cada um com o seu link, que abrem por cima do Board (lib/documento.js).
import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { listarDocumentos, enviarDocumento, renomearDocumento, excluirMaterial, linkDocumento } from "../lib/materiais-api.js";
import { abrirDocumento } from "../lib/documento.js";
import { aulasComDocumento } from "../lib/agenda-api.js";
import { esc, icon } from "../lib/questoes.js";
import { listaComBusca } from "../lib/lista-ui.js";

setTitle("Documentos");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("professora");
const dataBr = (s) => (s ? new Date(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).replace(".", "") : "");
let docs = [], ocupado = false;

function pintar() {
  $("count").textContent = docs.length ? `${docs.length} ${docs.length === 1 ? "documento" : "documentos"}` : "";
  $("docs").innerHTML = docs.length ? docs.map((d) => `
    <div class="folha-row doc-row" data-id="${esc(d.id)}">
      <button type="button" class="doc-abrir" data-a="abrir">${d.capa ? `<img src="${esc(d.capa)}" alt="" loading="lazy">` : `<span class="doc-sem">${icon("doc")}</span>`}
        <span class="nome"><b>${esc(d.titulo)}</b><small>${d.capa ? `${d.paginas} ${d.paginas === 1 ? "página" : "páginas"}${d.criado_em ? ` · ${dataBr(d.criado_em)}` : ""}` : "Envio incompleto: exclua e envie de novo"}</small></span></button>
      <span class="doc-acoes">${d.capa ? `<button type="button" class="act primary" data-a="link">${icon("link")}Copiar link</button>` : ""}<button type="button" class="act" data-a="nome">${icon("edit")}Renomear</button><button type="button" class="act danger" data-a="del">${icon("trash")}Excluir</button></span>
    </div>`).join("") : `<div class="empty"><strong>Nenhum documento ainda</strong>Envie o primeiro PDF acima.</div>`;
  listaComBusca($("docs"), { item: ":scope > .doc-row", porPagina: 10, placeholder: "Buscar documento pelo nome" });
}
async function carregar() {
  try { docs = await listarDocumentos(); } catch (err) { docs = []; toast(friendlyError(err)); }
  pintar();
}

async function enviar(lista) {
  const arquivos = [...(lista || [])];
  if (ocupado || !arquivos.length) return;
  ocupado = true;
  $("drop").hidden = true; $("conv").hidden = false;
  let ok = 0;
  for (const [i, f] of arquivos.entries()) {
    const qual = arquivos.length > 1 ? `${i + 1} de ${arquivos.length} · ` : "";
    try {
      await enviarDocumento(f, { aoProgresso: (txt, frac) => { $("conv-txt").textContent = qual + txt; $("conv-bar").style.width = `${Math.round(frac * 100)}%`; } });
      ok++;
    } catch (err) {
      console.error(err);
      toast(`${f.name}: ${err?.name === "InvalidPDFException" ? "não parece ser um PDF válido." : friendlyError(err)}`);
    }
  }
  $("drop").hidden = false; $("conv").hidden = true; $("conv-bar").style.width = "0";
  ocupado = false;
  if (ok) toast(ok === 1 ? "Documento salvo na biblioteca." : `${ok} documentos salvos na biblioteca.`);
  await carregar();
}

async function acao(b) {
  const d = docs.find((x) => x.id === b.closest(".doc-row").dataset.id);
  if (!d) return;
  const a = b.dataset.a;
  if (a === "abrir") return abrirDocumento(d.id, { titulo: d.titulo });
  if (a === "link") {
    const url = linkDocumento(d.id, d.titulo);
    try { await navigator.clipboard.writeText(url); toast("Link copiado."); } catch { prompt("Copie o link:", url); }
    return;
  }
  if (a === "nome") {
    const t = (prompt("Nome do documento:", d.titulo) || "").trim().slice(0, 160);
    if (!t || t === d.titulo) return;
    try { await renomearDocumento(d.id, t); d.titulo = t; pintar(); toast("Salvo."); } catch (err) { toast(friendlyError(err)); }
    return;
  }
  b.disabled = true;
  const n = await aulasComDocumento(d.id).catch(() => 0);
  const emAulas = n ? ` Ele está em ${n} ${n === 1 ? "aula" : "aulas"} e vai sumir para ${n === 1 ? "o aluno" : "os alunos"} também.` : "";
  if (!confirm(`Excluir "${d.titulo}"?${emAulas} Os botões que abrem este documento nos Boards vão parar de funcionar.`)) { b.disabled = false; return; }
  try { await excluirMaterial(d.id); docs = docs.filter((x) => x !== d); pintar(); toast("Documento excluído."); }
  catch (err) { toast(friendlyError(err)); b.disabled = false; }
}

if (p) {
  $("logout").addEventListener("click", logout);
  await carregar();
  $("docs").addEventListener("click", (e) => { const b = e.target.closest("[data-a]"); if (b) acao(b); });
  $("pdf").addEventListener("change", () => { const l = [...$("pdf").files]; $("pdf").value = ""; enviar(l); });
  const drop = $("drop");
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("is-over"); }));
  drop.addEventListener("drop", (e) => enviar(e.dataTransfer.files));
  addEventListener("beforeunload", (e) => { if (ocupado) { e.preventDefault(); e.returnValue = ""; } });
}
