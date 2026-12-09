import { requireRole, logout, toast, friendlyError, registerSW, setTitle } from "../lib/core.js";
import { listarMateriais, converterPdf, salvarMaterial } from "../lib/materiais-api.js";
import { esc } from "../lib/questoes.js";

setTitle("Materiais");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("professora");
const dataBr = (s) => (s ? new Date(s).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" }).replace(".", "") : "");
let ocupado = false;

async function carregar() {
  let lista = [];
  try { lista = await listarMateriais(); } catch (err) { toast(friendlyError(err)); }
  $("count").textContent = lista.length ? `${lista.length} material(is)` : "";
  $("list").innerHTML = lista.length ? lista.map((m) => `
    <a class="mat-card ${m.capa ? "" : "is-broken"}" href="prof-material.html?id=${encodeURIComponent(m.id)}">
      ${m.capa ? `<img src="${esc(m.capa)}" alt="" loading="lazy">` : `<span class="mat-nocapa">Cadastro incompleto</span>`}
      <span class="mat-body">
        <b>${esc(m.titulo)}</b>
        <small>${m.paginas} página(s) · ${m.campos} campo(s)${m.nivel ? ` · ${esc(m.nivel)}` : ""}</small>
        <small>${dataBr(m.criado_em)}</small>
      </span>
    </a>`).join("")
    : `<div class="empty"><strong>Nenhum material ainda</strong>Envie o primeiro PDF acima.</div>`;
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
    toast("Material criado. Confira os campos.");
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
  await carregar();
  $("pdf").addEventListener("change", () => enviar($("pdf").files[0]));
  const drop = $("drop");
  ["dragenter", "dragover"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach((t) => drop.addEventListener(t, (e) => { e.preventDefault(); drop.classList.remove("is-over"); }));
  drop.addEventListener("drop", (e) => enviar(e.dataTransfer.files[0]));
  addEventListener("beforeunload", (e) => { if (ocupado) { e.preventDefault(); e.returnValue = ""; } });
}
