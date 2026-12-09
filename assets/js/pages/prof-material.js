import { requireRole, logout, toast, friendlyError, registerSW, setTitle, renderAvatar } from "../lib/core.js";
import { carregarMaterial, atualizarMaterial, salvarCampos, excluirMaterial } from "../lib/materiais-api.js";
import { montarLousa, CORES, CORES_MARCA } from "../lib/lousa.js";
import { criarFolhas, folhasDoMaterial, excluirFolhasDe } from "../lib/folhas-api.js";
import { listarAlunosBasico } from "../lib/alunos-api.js";
import { criarSeletor } from "../lib/seletor-alunos.js";
import { esc, icon } from "../lib/questoes.js";

setTitle("Material");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole("professora");
const id = new URLSearchParams(location.search).get("id");
let mat = null;
let lousa = null;
let ferramenta = "digitar";

function info() {
  const campos = mat.paginasDados.reduce((s, x) => s + x.campos.length, 0);
  $("mat-info").textContent = `${mat.paginasDados.length} página(s) · ${campos} campo(s) de resposta`;
  return campos;
}

function pintarCores() {
  const marca = ferramenta === "marca";
  const lista = marca ? CORES_MARCA : CORES;
  $("cores").hidden = !(ferramenta === "caneta" || marca);
  $("cores").innerHTML = Object.entries(lista).map(([nome, c], i) =>
    `<button type="button" class="cor" data-cor="${c}" title="${nome}" aria-label="${nome}" style="--c:${c}" aria-pressed="${i === 0}"></button>`).join("");
  if (marca) lousa.setCorMarca(Object.values(lista)[0]); else lousa.setCor(Object.values(lista)[0]);
}

if (p) {
  $("logout").addEventListener("click", logout);
  try {
    mat = await carregarMaterial(id);
  } catch (err) {
    $("titulo").value = "Material não encontrado";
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
    aoMudarCampos: async (n, campos) => {
      try { await salvarCampos(mat.id, n, campos, info()); toast("Campos salvos."); }
      catch (err) { toast(friendlyError(err)); }
    },
  });
  pintarCores();

  // modo
  document.querySelectorAll("button[data-modo]").forEach((b) => b.addEventListener("click", () => {
    document.querySelectorAll("button[data-modo]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    const ajustar = b.dataset.modo === "ajustar";
    $("tools").hidden = ajustar;
    $("ajuste-hint").hidden = !ajustar;
    lousa.setModo(b.dataset.modo);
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
  $("undo").addEventListener("click", () => { if (!lousa.desfazer()) toast("Nada para desfazer."); });
  $("limpar").addEventListener("click", () => {
    const n = lousa.paginaVisivel();
    if (confirm(`Limpar tudo o que foi feito na página ${n}?`)) lousa.limparPagina(n);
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
  const hoje = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  async function carregarFolhas() {
    try { folhas = await folhasDoMaterial(mat.id); } catch (err) { folhas = []; toast(friendlyError(err)); }
    $("sec-folhas").hidden = !folhas.length;
    $("folhas").innerHTML = folhas.map((f) => `
      <a class="folha-row" href="folha.html?id=${encodeURIComponent(f.id)}">
        <span class="avatar sm" data-av="${esc(f.aluno)}"></span>
        <span class="nome"><b>${esc(f.aluno_nome || "Aluno")}</b><small>Aula de ${f.data.split("-").reverse().join("/")}</small></span>
        ${f.concluida ? `<span class="done-pill">${icon("check")}Concluída</span>` : `<span class="done-pill warn">Em andamento</span>`}
        ${icon("chev")}
      </a>`).join("");
    folhas.forEach((f) => { const a = alunos.find((x) => x.id === f.aluno); const el = $("folhas").querySelector(`[data-av="${CSS.escape(f.aluno)}"]`); if (el) renderAvatar(el, a || { nome: f.aluno_nome }); });
  }
  try { alunos = await listarAlunosBasico(); } catch { alunos = []; }
  await carregarFolhas();

  const dlg = $("dlg-usar");
  dlg.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => dlg.close()));
  const seletor = criarSeletor("upick", alunos);
  $("btn-usar").addEventListener("click", () => {
    $("u-data").value = hoje(); seletor.set([]); $("u-alert").textContent = ""; dlg.showModal();
  });
  $("f-usar").addEventListener("submit", async (e) => {
    e.preventDefault();
    const ids = seletor.get();
    if (!$("u-data").value) { $("u-alert").textContent = "Escolha a data da aula."; return; }
    if (!ids.length) { $("u-alert").textContent = "Escolha pelo menos um aluno."; return; }
    $("u-save").disabled = true;
    try {
      const novas = await criarFolhas(mat, ids.map((i) => alunos.find((a) => a.id === i)), $("u-data").value);
      dlg.close();
      if (novas.length === 1) { location.href = `folha.html?id=${encodeURIComponent(novas[0])}`; return; }
      toast(`${novas.length} folhas criadas.`);
      await carregarFolhas();
      $("sec-folhas").scrollIntoView({ behavior: "smooth" });
    } catch (err) { $("u-alert").textContent = friendlyError(err); }
    finally { $("u-save").disabled = false; }
  });

  $("btn-del").addEventListener("click", async () => {
    const extra = folhas.length ? ` As ${folhas.length} folha(s) dos alunos feitas com ele também serão apagadas.` : "";
    if (!confirm(`Excluir o material “${mat.titulo}”?${extra} Isso não pode ser desfeito.`)) return;
    try { if (folhas.length) await excluirFolhasDe("material", mat.id); await excluirMaterial(mat.id); toast("Material excluído."); setTimeout(() => location.replace("prof-materiais.html"), 600); }
    catch (err) { toast(friendlyError(err)); }
  });
}
