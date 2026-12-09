import { requireRole, logout, toast, friendlyError, registerSW, setTitle, HOME } from "../lib/core.js";
import { carregarMaterial } from "../lib/materiais-api.js";
import { montarLousa, CORES, CORES_MARCA } from "../lib/lousa.js";
import { carregarFolha, ouvirFolha, ouvirEstado, salvarPagina, concluirFolha, excluirFolha, porPagina, daPagina, vazia, iguais, marcarPresenca, ouvirPresenca } from "../lib/folhas-api.js";

setTitle("Board");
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
  $("pen-hint").hidden = !((ferramenta === "caneta" || marca) && matchMedia("(pointer: coarse)").matches);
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
    $("titulo").textContent = folha ? "O Board original foi excluído" : "Board não encontrado";
    $("voltar").href = prof ? "prof-materiais.html" : "aluno-materiais.html";
    toast(friendlyError(err));
  }

  if (folha && mat) {
    $("voltar").href = prof ? `prof-material.html?id=${encodeURIComponent(folha.material)}` : "aluno-materiais.html";
    $("voltar-txt").textContent = prof ? "Board original" : "Meus Boards";
    $("titulo").textContent = mat.titulo;
    setTitle(mat.titulo);
    $("info").textContent = prof ? `Board de ${folha.aluno_nome || "aluno"} · aula de ${dataBr(folha.data)}${folha.hora ? ` · ${folha.hora}` : ""}` : `Aula de ${dataBr(folha.data)}${folha.hora ? ` · ${folha.hora}` : ""}`;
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
      if (mudou && !prof) toast(f.concluida ? "A teacher concluiu este Board." : "A teacher reabriu este Board.");
    });

    // ---------- onde o aluno está ----------
    if (!prof && folha.aluno === p.id) {
      let ultima = null, timerP = null;
      const avisarPagina = (forcar = false) => {
        const ativo = document.visibilityState === "visible";
        const n = lousa.paginaVisivel();
        if (!forcar && ativo && n === ultima) return;
        ultima = ativo ? n : null;
        marcarPresenca(folha.id, n, ativo).catch(() => {});
      };
      avisarPagina(true);
      addEventListener("scroll", () => { clearTimeout(timerP); timerP = setTimeout(() => avisarPagina(), 600); }, { passive: true });
      setInterval(() => { if (document.visibilityState === "visible") avisarPagina(true); }, 25000);
      document.addEventListener("visibilitychange", () => avisarPagina(true));
      addEventListener("pagehide", () => marcarPresenca(folha.id, lousa.paginaVisivel(), false).catch(() => {}));
    }
    if (prof) {
      let pres = null;
      const nome = (folha.aluno_nome || "O aluno").split(" ")[0];
      const pintarPresenca = () => {
        document.querySelectorAll(".lousa-num.aluno-aqui").forEach((el) => { el.classList.remove("aluno-aqui"); el.removeAttribute("data-quem"); });
        const online = pres && pres.ativo && Date.now() - new Date(pres.em).getTime() < 70000;
        const b = $("presenca");
        b.hidden = false;
        b.classList.toggle("on", !!online);
        b.textContent = online ? `${nome} está na página ${pres.pagina}` : `${nome} não está com o Board aberto`;
        b.disabled = !online;
        if (online) {
          const num = document.querySelector(`.lousa-pg[data-n="${pres.pagina}"] .lousa-num`);
          if (num) { num.classList.add("aluno-aqui"); num.dataset.quem = `${pres.pagina} · ${nome} aqui`; }
        }
      };
      await ouvirPresenca(folha.id, (x) => { pres = x; pintarPresenca(); });
      setInterval(pintarPresenca, 10000);
      pintarPresenca();
      $("presenca").addEventListener("click", () => {
        if (pres) document.querySelector(`.lousa-pg[data-n="${pres.pagina}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }

    $("btn-concluir").addEventListener("click", async () => {
      const novo = !folha.concluida;
      $("btn-concluir").disabled = true;
      try {
        // a aula ligada a este Board ainda está só agendada: concluir marca como dada (desconta do pacote)
        let marcarDada = null;
        if (novo && folha.aula) {
          const { obterItem } = await import("../lib/agenda-api.js");
          const aula = await obterItem(folha.aula).catch(() => null);
          if (aula?.status === "agendada") marcarDada = aula;
        }
        const msg = "Concluir a aula? O Board fica guardado como gabarito do aluno e ele não consegue mais alterar."
          + (marcarDada ? `\n\nA aula de ${dataBr(marcarDada.data)} às ${marcarDada.hora} também será marcada como dada na Agenda (desconta 1 aula do pacote).` : "");
        if (novo && !confirm(msg)) return;
        if (marcarDada) {
          const { alunosSemPacoteParaAula } = await import("../lib/financeiro-api.js");
          const falta = await alunosSemPacoteParaAula(marcarDada);
          if (falta.length) { toast("Sem pacote ativo para esta aula. Crie o pacote em Financeiro."); setTimeout(() => location.assign(`prof-financeiro.html?novo=${encodeURIComponent(falta[0])}`), 1200); return; }
          const { definirStatus } = await import("../lib/agenda-api.js");
          await definirStatus(marcarDada.id, "realizada");
        }
        await concluirFolha(folha.id, novo); folha.concluida = novo; aplicarTrava(); toast(novo ? (marcarDada ? "Aula concluída e marcada como dada." : "Aula concluída. Board guardado.") : "Board reaberto para o aluno."); }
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
      if (!confirm(`Excluir o Board de ${folha.aluno_nome || "aluno"} (${dataBr(folha.data)})? O que foi feito nela será apagado.`)) return;
      try { await excluirFolha(folha.id); toast("Board excluído."); setTimeout(() => location.replace($("voltar").href), 600); }
      catch (err) { toast(friendlyError(err)); }
    });
  }
}
