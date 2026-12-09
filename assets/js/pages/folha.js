import { requireRole, logout, toast, friendlyError, registerSW, setTitle, HOME } from "../lib/core.js";
import { carregarMaterial } from "../lib/materiais-api.js";
import { montarLousa, CORES, CORES_MARCA } from "../lib/lousa.js";
import { carregarFolha, ouvirFolha, ouvirEstado, salvarPagina, concluirFolha, excluirFolha, porPagina, daPagina, vazia, iguais } from "../lib/folhas-api.js";

setTitle("Folha");
registerSW();

const $ = (id) => document.getElementById(id);
const p = await requireRole(null);
const id = new URLSearchParams(location.search).get("id");
const dataBr = (s) => (s ? s.split("-").reverse().join("/") : "");

let folha = null, mat = null, lousa = null;
let ferramenta = "digitar";

function pintarCores() {
  const marca = ferramenta === "marca";
  const lista = marca ? CORES_MARCA : CORES;
  $("cores").hidden = !(ferramenta === "caneta" || marca);
  $("cores").innerHTML = Object.entries(lista).map(([nome, c], i) =>
    `<button type="button" class="cor" data-cor="${c}" title="${nome}" aria-label="${nome}" style="--c:${c}" aria-pressed="${i === 0}"></button>`).join("");
  if (marca) lousa.setCorMarca(Object.values(lista)[0]); else lousa.setCor(Object.values(lista)[0]);
}

if (p) {
  const prof = p.papel === "professora";
  $("home").href = HOME[p.papel];
  $("logout").addEventListener("click", logout);
  try {
    folha = await carregarFolha(id);
    mat = await carregarMaterial(folha.material);
  } catch (err) {
    $("titulo").textContent = folha ? "O material desta folha foi excluído" : "Folha não encontrada";
    $("voltar").href = prof ? "prof-materiais.html" : "aluno-materiais.html";
    toast(friendlyError(err));
  }

  if (folha && mat) {
    $("voltar").href = prof ? `prof-material.html?id=${encodeURIComponent(folha.material)}` : "aluno-materiais.html";
    $("voltar-txt").textContent = prof ? "Material" : "Meus materiais";
    $("titulo").textContent = mat.titulo;
    setTitle(mat.titulo);
    $("info").textContent = prof ? `Folha de ${folha.aluno_nome || "aluno"} · aula de ${dataBr(folha.data)}` : `Aula de ${dataBr(folha.data)}`;
    $("status-box").hidden = false;
    $("bar").hidden = false;
    $("zona-prof").hidden = !prof;

    // ---------- sincronização ----------
    const paginas = mat.paginasDados;
    const servidor = {};          // n → última versão conhecida no banco
    const timers = {};            // n → gravação agendada
    let gravando = 0;
    const sync = (t) => { $("sync").textContent = t; };

    function gravar(n) {
      clearTimeout(timers[n]);
      timers[n] = setTimeout(async () => {
        delete timers[n];
        const atual = porPagina(lousa.getEstado(), paginas)[n];
        const antes = servidor[n] || vazia();
        if (iguais(atual, antes)) return;
        servidor[n] = atual;
        gravando++; sync("Salvando…");
        try { await salvarPagina(folha.id, n, antes, atual); sync("Salvo"); }
        catch (err) { servidor[n] = antes; sync("Não salvou"); toast(friendlyError(err)); }
        finally { gravando--; }
      }, 350);
    }

    lousa = montarLousa($("paginas"), paginas, {
      aoMudar: (estado) => {
        const atual = porPagina(estado, paginas);
        for (const pg of paginas) {
          if (!iguais(atual[pg.n], servidor[pg.n])) gravar(pg.n);
        }
      },
    });
    pintarCores();

    // o que chega do outro lado (professora ↔ aluno)
    await ouvirEstado(folha.id, (n, pg) => {
      if (timers[n]) return;                       // temos mudança nossa a caminho: ela vai junto
      const local = porPagina(lousa.getEstado(), paginas)[n];
      servidor[n] = pg;
      if (!iguais(local, pg)) lousa.setPagina(n, daPagina(n, pg));
    });

    // concluída / reaberta
    let travaAtual = null;
    function aplicarTrava() {
      const trava = folha.concluida;
      $("status").className = trava ? "done-pill" : "done-pill warn";
      $("status").textContent = trava ? "✓ Concluída" : "Em andamento";
      $("aviso-trava").hidden = !trava || prof;
      $("bar").hidden = trava && !prof;
      $("btn-concluir").hidden = !prof;
      $("btn-concluir").textContent = trava ? "Reabrir para o aluno" : "Concluir aula";
      // a professora sempre pode mexer; o aluno só enquanto a folha estiver aberta
      if (travaAtual !== (trava && !prof)) { travaAtual = trava && !prof; lousa.setTravada(travaAtual); }
    }
    aplicarTrava();
    await ouvirFolha(folha.id, (f) => {
      const mudou = f.concluida !== folha.concluida;
      folha = f; aplicarTrava();
      if (mudou && !prof) toast(f.concluida ? "A teacher concluiu esta folha." : "A teacher reabriu esta folha.");
    });

    $("btn-concluir").addEventListener("click", async () => {
      const novo = !folha.concluida;
      if (novo && !confirm("Concluir a aula? A folha fica guardada como gabarito do aluno e ele não consegue mais alterar.")) return;
      $("btn-concluir").disabled = true;
      try { await concluirFolha(folha.id, novo); folha.concluida = novo; aplicarTrava(); toast(novo ? "Aula concluída. Folha guardada." : "Folha reaberta para o aluno."); }
      catch (err) { toast(friendlyError(err)); }
      finally { $("btn-concluir").disabled = false; }
    });

    // ---------- ferramentas ----------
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
    addEventListener("beforeunload", (e) => { if (gravando || Object.keys(timers).length) { e.preventDefault(); e.returnValue = ""; } });

    $("btn-del").addEventListener("click", async () => {
      if (!confirm(`Excluir a folha de ${folha.aluno_nome || "aluno"} (${dataBr(folha.data)})? O que foi feito nela será apagado.`)) return;
      try { await excluirFolha(folha.id); toast("Folha excluída."); setTimeout(() => location.replace($("voltar").href), 600); }
      catch (err) { toast(friendlyError(err)); }
    });
  }
}
