import { requireRole, logout, toast, friendlyError, registerSW, setTitle, HOME } from "../lib/core.js";
import { aplicarVoltar } from "../lib/caminho.js";
import { carregarMaterial } from "../lib/materiais-api.js";
import { ligarApresentacao } from "../lib/apresentacao.js";
import { montarLousa, CORES, CORES_MARCA, CORES_TEXTO, ligarTamanho, ligarFormas, ligarCores } from "../lib/lousa.js";
import { imagemParaTexto } from "../lib/firebase.js";
import { boardAtivo, carregarFolha, ouvirFolha, ouvirEstado, salvarPagina, concluirFolha, iniciarFolha, excluirFolha, porPagina, daPagina, vazia, iguais, mesclar, marcarPresenca, marcarPresencaProf, ouvirPresenca, reagirProf, ouvirImagens, salvarImagem, apagarImagem } from "../lib/folhas-api.js";

setTitle("Board");
registerSW({ quieto: true });

const $ = (id) => document.getElementById(id);
const p = await requireRole(null);
// dentro da aula ao vivo (moldura aula.html): sem topo do app; "Voltar" e tela cheia passam pela moldura
const AO_VIVO = window.top !== window && new URLSearchParams(location.search).get("aovivo") === "1";
const moldura = (m) => { try { window.parent.postMessage({ ispeak: m.ispeak, ...m }, location.origin); } catch {} };
const videoToca = AO_VIVO ? (on) => moldura({ ispeak: "video", on }) : null; // vídeo do Board tocando → a chamada fica leve
if (AO_VIVO) {
  document.body.classList.add("aovivo");
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[href]");
    if (!a || a.target === "_blank") return;
    e.preventDefault(); moldura({ ispeak: "sair" });
  }, true);
}
const id = new URLSearchParams(location.search).get("id");
const dataBr = (s) => (s ? s.split("-").reverse().join("/") : "");

let folha = null, mat = null, lousa = null;
let ferramenta = "digitar";

// cor escolhida em cada grupo de ferramenta (fica lembrada ao trocar de ferramenta)
const corEscolhida = { caneta: CORES.vermelho, marca: CORES_MARCA.amarelo, texto: CORES_TEXTO.vermelho };
const grupoCor = () => (ferramenta === "marca" ? "marca" : ferramenta === "caneta" || ferramenta === "forma" ? "caneta" : ["digitar", "texto"].includes(ferramenta) ? "texto" : null);
function pintarCores() {
  const g = grupoCor();
  const lista = g === "marca" ? CORES_MARCA : g === "caneta" ? CORES : CORES_TEXTO;
  $("cores").hidden = !g;
  $("pen-hint").hidden = !((g === "caneta" || g === "marca") && matchMedia("(pointer: coarse)").matches);
  if (!g) return;
  $("cores").innerHTML = Object.entries(lista).map(([nome, c]) =>
    `<button type="button" class="cor" data-cor="${c}" title="${nome}" aria-label="${nome}" style="--c:${c}" aria-pressed="${c === corEscolhida[g]}"></button>`).join("");
  aplicarCor(g, corEscolhida[g], false);
}
function aplicarCor(g, c, noTexto = true) {
  corEscolhida[g] = c;
  if (g === "marca") lousa.setCorMarca(c); else if (g === "caneta") lousa.setCor(c); else lousa.setCorTexto(c, noTexto);
}

if (p) {
  const prof = p.papel === "professora";
  document.body.classList.toggle("sou-prof", prof);
  if (!prof && id) import("../lib/sininho.js").then((m) => m.marcarVisto(p.id, "board-" + id)).catch(() => {});
  $("home").href = HOME[p.papel];
  $("logout").addEventListener("click", logout);
  try {
    folha = await carregarFolha(id);
    mat = await carregarMaterial(folha.material);
  } catch (err) {
    $("titulo").textContent = folha ? "O Board original foi excluído" : "Board não encontrado";
    $("voltar").href = prof ? "prof-materiais.html" : "aluno-conteudos.html";
    toast(friendlyError(err));
  }

  if (folha && mat && !prof && folha.preparada) {
    // Board preparado: o aluno só vê depois que a teacher iniciar a aula
    $("voltar").href = "aluno-conteudos.html";
    $("voltar-txt").textContent = "Minhas Aulas"; aplicarVoltar();
    $("titulo").textContent = mat.titulo;
    setTitle(mat.titulo);
    $("info").textContent = `Aula de ${dataBr(folha.data)}${folha.hora ? ` · ${folha.hora}` : ""}`;
    $("aviso-trava").textContent = "A teacher ainda vai iniciar este Board. Deixe esta página aberta: ele aparece aqui sozinho quando a aula começar.";
    $("aviso-trava").hidden = false;
    await ouvirFolha(folha.id, (f) => { if (!f.preparada) location.reload(); });
  } else if (folha && mat) {
    $("voltar").href = prof ? `prof-material.html?id=${encodeURIComponent(folha.material)}` : "aluno-conteudos.html";
    $("voltar-txt").textContent = prof ? "Board original" : "Minhas Aulas"; aplicarVoltar();
    $("titulo").textContent = mat.titulo;
    setTitle(mat.titulo);
    $("info").textContent = prof ? `Board de ${folha.aluno_nome || "aluno"} · aula de ${dataBr(folha.data)}${folha.hora ? ` · ${folha.hora}` : ""}` : `Aula de ${dataBr(folha.data)}${folha.hora ? ` · ${folha.hora}` : ""}`;
    $("status-box").hidden = false;
    $("bar").hidden = false;
    // vídeo da aula (em teste: só quem está liberado no servidor vê o botão)
    // (de novo quando a teacher inicia/reabre um Board que estava concluído — ex.: continuação de outra aula)
    const ligarVideo = () => import("../lib/video-ui.js").then((v) => v.instalarVideo(folha, { prof, hoje: new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()) })).catch(() => {});
    window.ispeakLigarVideo = ligarVideo;
    ligarVideo();
    $("zona-prof").hidden = !prof;

    // ---------- sincronização ----------
    // depois de concluído, o aluno só vê até a página que a professora liberou
    const limite = !prof && folha.concluida && folha.liberado_ate ? folha.liberado_ate : null;
    // (liberado_ate conta a ORDEM das páginas — o número que aparece —, não o n de cada uma)
    const paginas = limite ? mat.paginasDados.slice(0, limite) : mat.paginasDados;
    const total = mat.paginasDados.length;
    const servidor = {};          // n → última versão conhecida no banco
    const timers = {};            // n → gravação agendada
    let gravando = 0;
    const sync = (t) => { $("sync").textContent = t; };
    let mexeuNa = () => {};       // teacher: avisa em qual página ela está escrevendo (o aluno que segue vai para lá)

    // grava em pedacinhos enquanto a pessoa digita (no máximo ~3 vezes por segundo),
    // para o outro lado ver o texto aparecendo quase junto, e não só no fim
    function gravar(n) {
      if (timers[n]) return; // já tem gravação marcada: ela leva o que mudar até lá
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
      }, 300);
    }

    lousa = montarLousa($("paginas"), paginas, {
      podeImagens: prof,
      aoMudarImagem: async (acao, im) => {
        mexeuNa(im.n);
        sync("Salvando…");
        try {
          if (acao === "apagar") await apagarImagem(folha.id, im.id);
          else await salvarImagem(folha.id, im, acao === "novo");
          sync("Salvo");
        } catch (err) { sync("Não salvou"); toast(friendlyError(err)); }
      },
      aoMudar: (estado) => {
        const atual = porPagina(estado, paginas);
        for (const pg of paginas) {
          if (!iguais(atual[pg.n], servidor[pg.n])) { gravar(pg.n); mexeuNa(pg.n); }
        }
      },
    });
    if (prof) { corEscolhida.caneta = CORES.rosa; corEscolhida.texto = CORES_TEXTO.rosa; } // a teacher começa no rosa
    pintarCores();
    ligarApresentacao(lousa);
    // veio de "Continuar da página N" (Meus Alunos): já abre nessa página
    const pagPedida = Number(new URLSearchParams(location.search).get("pagina"));
    if (pagPedida) setTimeout(() => document.querySelector(`.lousa-pg[data-pos="${pagPedida}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 400);
    if (limite && limite < total) {
      $("paginas").insertAdjacentHTML("beforeend", `<div class="paginas-trancadas"><svg aria-hidden="true"><use href="assets/icons/sprite.svg#lock"/></svg>
        <b>Páginas ${limite + 1} a ${total}</b><span>A teacher libera a continuação na próxima aula.</span></div>`);
    }

    // o que chega do outro lado (professora ↔ aluno)
    const visivel = new Set(paginas.map((x) => x.n));
    await ouvirImagens(folha.id, (lista) => lousa.setImagens(lista.filter((x) => visivel.has(x.n))));
    await ouvirEstado(folha.id, (n, pg) => {
      if (!visivel.has(n)) return;                 // página ainda não liberada para o aluno
      // junta: o que o outro mudou entra na tela; o que eu mudei (e ainda não foi) continua valendo
      const local = porPagina(lousa.getEstado(), paginas)[n];
      const junto = mesclar(servidor[n] || vazia(), local, pg);
      servidor[n] = pg;
      if (!iguais(local, junto)) lousa.setPagina(n, daPagina(n, junto));
      if (!iguais(junto, pg) && !timers[n]) gravar(n); // minha parte ainda não está no banco
    });

    // concluída / reaberta
    let travaAtual = null;
    function aplicarTrava() {
      const trava = folha.concluida && !(prof && folha.reabrir);
      const prep = (!folha.concluida && folha.preparada) || !!folha.reabrir;
      $("status").className = trava ? "done-pill" : prep ? "done-pill prep" : "done-pill warn";
      $("status").textContent = folha.reabrir ? "Continua nesta aula · toque em Iniciar aula" : trava ? "✓ Concluída" : prep ? "Preparado · o aluno ainda não vê" : "Em andamento";
      $("aviso-trava").hidden = !trava || prof;
      $("bar").hidden = trava && !prof;
      $("btn-concluir").hidden = !prof;
      $("btn-enviar-board").hidden = !(prof && folha.aluno && boardAtivo(folha)) || AO_VIVO;
      $("btn-concluir").textContent = trava ? "Reabrir para o aluno" : prep ? "Iniciar aula" : folha.aula ? "Encerrar aula" : "Concluir Board";
      $("btn-concluir").classList.toggle("is-iniciar", prep);
      $("btn-lib").hidden = !(prof && trava) || !!folha.reabrir;
      $("btn-lib").textContent = folha.liberado_ate && folha.liberado_ate < total ? `Aluno vê até a página ${folha.liberado_ate} · alterar` : "Aluno vê todas as páginas · alterar";
      // a professora sempre pode mexer; o aluno só enquanto a folha estiver aberta
      if (travaAtual !== (trava && !prof)) { travaAtual = trava && !prof; lousa.setTravada(travaAtual); }
    }
    aplicarTrava();
    await ouvirFolha(folha.id, (f) => {
      if (!prof && f.preparada) { location.reload(); return; }
      const mudou = f.concluida !== folha.concluida;
      const mudouLimite = (f.concluida && f.liberado_ate) !== (folha.concluida && folha.liberado_ate);
      folha = f; aplicarTrava();
      document.dispatchEvent(new Event("folha-mudou")); // iniciou / concluiu: liga ou desliga o "seguir a professora"
      if (!prof && mudouLimite) { toast(f.concluida ? "A teacher concluiu este Board." : "A teacher reabriu este Board."); setTimeout(() => location.reload(), 1200); return; }
      if (mudou && !f.concluida) ligarVideo(); // iniciado/reaberto: o botão da aula ao vivo aparece (teacher em outro aparelho, aluno esperando)
      if (mudou && !prof) toast(f.concluida ? "A teacher concluiu este Board." : "A teacher reabriu este Board.");
    });

    // ---------- tamanho da letra ----------
    ligarTamanho(lousa, { menor: $("menor"), maior: $("maior"), sel: $("tam-val") });
    ligarCores(document.querySelector(".cores-wrap"));
    // formas (círculo, retângulo, triângulo): só a teacher
    if (prof) ligarFormas(lousa, document.querySelector(".formas-wrap")); else document.querySelector(".formas-wrap")?.remove();

    // ---------- colar imagem (professora) ----------
    if (prof) {
      $("btn-img").hidden = false;
      const colar = async (blob) => {
        try {
          const src = await imagemParaTexto(blob, { max: 1000, qualidade: 0.82 });
          const ar = await new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalHeight / i.naturalWidth); i.onerror = () => ok(0.75); i.src = src; });
          lousa.addImagem(lousa.paginaVisivel(), src, ar);
          toast("Imagem colada. Arraste para mover; puxe o canto para mudar o tamanho.");
        } catch { toast("Não consegui usar essa imagem."); }
      };
      document.addEventListener("paste", (e) => {
        if (e.target.closest?.("input, textarea, [contenteditable]") && ![...(e.clipboardData?.items || [])].some((i) => i.type.startsWith("image/"))) return;
        const item = [...(e.clipboardData?.items || [])].find((i) => i.type.startsWith("image/"));
        if (!item) return;
        e.preventDefault();
        colar(item.getAsFile());
      });
      $("btn-img").addEventListener("click", async () => {
        // tenta a área de transferência (print ou imagem copiada); se não der, escolhe do aparelho
        try {
          if (navigator.clipboard?.read) {
            for (const it of await navigator.clipboard.read()) {
              const tipo = it.types.find((t) => t.startsWith("image/"));
              if (tipo) return colar(await it.getType(tipo));
            }
          }
        } catch {}
        $("img-file").click();
      });
      $("img-file").addEventListener("change", () => { const f = $("img-file").files[0]; if (f) colar(f); $("img-file").value = ""; });
    }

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
      // capture: também pega a rolagem dentro da tela cheia
      document.addEventListener("scroll", () => { clearTimeout(timerP); timerP = setTimeout(() => avisarPagina(), 600); }, { passive: true, capture: true });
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
        b.textContent = online ? `${nome} está na página ${lousa.posDe(pres.pagina)}` : `${nome} não está com o Board aberto`;
        b.disabled = !online;
        if (online) {
          const num = document.querySelector(`.lousa-pg[data-n="${pres.pagina}"] .lousa-num`);
          if (num) { num.classList.add("aluno-aqui"); num.dataset.quem = `${lousa.posDe(pres.pagina)} · ${nome} aqui`; }
        }
      };
      await ouvirPresenca(folha.id, (x) => { pres = x; pintarPresenca(); });
      setInterval(pintarPresenca, 10000);
      pintarPresenca();
      $("presenca").addEventListener("click", () => {
        if (pres) document.querySelector(`.lousa-pg[data-n="${pres.pagina}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      });
    }

    // ---------- aula: o aluno segue a página da professora ----------
    const emAula = () => !folha.concluida && !folha.preparada && !folha.reabrir;
    if (prof && folha.aluno) {
      let guiar = true;
      try { guiar = localStorage.getItem("ispeak-guiar") !== "0"; } catch {}
      let ultimaP = null, timerG = null;
      // com duas páginas na tela, vale aquela em que ela está mexendo (e não a do meio), até ela rolar para outra
      let emUso = null;
      const paginaDaTeacher = () => {
        const vis = lousa.paginaVisivel();
        if (emUso && emUso.vis !== vis) emUso = null;
        return emUso ? emUso.n : vis;
      };
      mexeuNa = (n) => { emUso = { n, vis: lousa.paginaVisivel() }; avisar(); };
      $("paginas").addEventListener("focusin", (e) => { const pg = e.target.closest(".campo, .texto-livre")?.closest(".lousa-pg"); if (pg) mexeuNa(Number(pg.dataset.n)); });
      $("paginas").addEventListener("pointerdown", (e) => { const pg = e.pointerType !== "touch" && e.target.closest(".lousa-pg"); if (pg) mexeuNa(Number(pg.dataset.n)); }, true); // (dedo também rola a tela: não conta)
      $("paginas").addEventListener("click", (e) => { const pg = e.target.closest(".lv-capa, a.lousa-link[data-vk]")?.closest(".lousa-pg"); if (pg) mexeuNa(Number(pg.dataset.n)); }, true);
      const avisar = (forcar = false) => {
        if (!emAula()) return;
        const ativo = document.visibilityState === "visible";
        const n = paginaDaTeacher();
        if (!forcar && ativo && n === ultimaP) return;
        ultimaP = ativo ? n : null;
        marcarPresencaProf(folha.id, n, ativo, guiar).catch(() => {});
      };
      const pintarGuiar = () => {
        const b = $("guiar");
        b.hidden = !emAula();
        b.setAttribute("aria-pressed", String(guiar));
        b.classList.toggle("on", guiar);
        b.textContent = guiar ? "🔒 Aluno segue você" : "🔓 Aluno navega livre";
        b.title = guiar ? "O aluno vê só a página em que você está. Toque para deixar livre." : "O aluno pode ir a qualquer página. Toque para ele seguir você.";
      };
      $("guiar").addEventListener("click", () => {
        guiar = !guiar;
        try { localStorage.setItem("ispeak-guiar", guiar ? "1" : "0"); } catch {}
        pintarGuiar(); avisar(true);
      });
      pintarGuiar(); avisar(true);
      document.addEventListener("folha-mudou", () => { pintarGuiar(); avisar(true); });
      document.addEventListener("scroll", () => { clearTimeout(timerG); timerG = setTimeout(() => avisar(), 400); }, { passive: true, capture: true });
      setInterval(() => { pintarGuiar(); if (document.visibilityState === "visible") avisar(true); }, 25000);
      document.addEventListener("visibilitychange", () => avisar(true));
      addEventListener("pagehide", () => { if (emAula()) marcarPresencaProf(folha.id, paginaDaTeacher(), false, guiar).catch(() => {}); });
      import("../lib/celebrar.js").catch(() => {}); // já deixa os sons das reações prontos
      // reações: palminhas, estrelinhas e woohoo na tela (aparece para o aluno também)
      const tools = $("tools");
      if (tools && !$("reagir")) {
        const g = document.createElement("span");
        g.className = "reagir"; g.id = "reagir"; g.setAttribute("role", "group"); g.setAttribute("aria-label", "Reagir");
        g.innerHTML = `<button type="button" class="tool tool-reagir" id="btn-reagir" aria-haspopup="menu" aria-expanded="false" title="Reagir: palminhas, estrelinhas ou woohoo na tela (o aluno vê)"><span class="cel-emoji">👏</span><i class="forma-caret" aria-hidden="true"></i></button>
          <span class="reagir-menu" role="menu" aria-label="Reagir" hidden>
            <button type="button" role="menuitem" data-r="palmas"><span class="cel-emoji" style="font-size:26px;line-height:1">👏</span><span>Palminhas</span></button>
            <button type="button" role="menuitem" data-r="estrelas"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="#f2b84b" d="M12 1.8l2.9 6.2 6.8.8-5 4.7 1.3 6.7L12 16.9l-6 3.3 1.3-6.7-5-4.7 6.8-.8z"/></svg><span>Estrelinhas</span></button>
            <button type="button" role="menuitem" data-r="woohoo"><span class="cel-emoji" style="font-size:26px;line-height:1">🎉</span><span>Woohoo</span></button>
          </span>`;
        const nav = tools.querySelector(".apres-nav"); if (nav) nav.before(g); else tools.append(g);
        const menuR = g.querySelector(".reagir-menu"), btnR = g.querySelector("#btn-reagir");
        const abrirR = (sim) => {
          menuR.hidden = !sim; btnR.setAttribute("aria-expanded", String(sim));
          if (!sim) return;
          menuR.style.translate = ""; // o botão pode estar no canto (celular): o menu não sai da tela
          const m = menuR.getBoundingClientRect(), tela = document.documentElement.clientWidth;
          const dx = m.right > tela - 8 ? tela - 8 - m.right : m.left < 8 ? 8 - m.left : 0;
          if (dx) menuR.style.translate = `${Math.round(dx)}px 0`;
        };
        btnR.addEventListener("click", () => abrirR(menuR.hidden));
        document.addEventListener("pointerdown", (e) => { if (!menuR.hidden && !g.contains(e.target)) abrirR(false); });
        const pintarReagir = () => { g.hidden = !emAula(); };
        pintarReagir(); document.addEventListener("folha-mudou", pintarReagir);
        menuR.addEventListener("click", async (e) => {
          const tipo = e.target.closest("[data-r]")?.dataset.r;
          if (!tipo) return;
          abrirR(false);
          (await import("../lib/celebrar.js")).celebrar(tipo);
          avisar(true);
          reagirProf(folha.id, tipo).catch(() => {});
        });
      }
    }
    if (!prof && folha.aluno === p.id) {
      let guia = null, atual = null;
      const seguindo = () => emAula() && guia && guia.ativo && guia.guiar && Date.now() - new Date(guia.em).getTime() < 70000
        && document.querySelector(`.lousa-pg[data-n="${guia.pagina}"]`);
      const aplicar = () => {
        const n = seguindo() ? guia.pagina : null;
        document.body.classList.toggle("seguindo", !!n);
        document.querySelectorAll(".lousa-pg.is-guia").forEach((el) => { if (Number(el.dataset.n) !== n) el.classList.remove("is-guia"); });
        const aviso = $("guia-aviso");
        aviso.hidden = !n;
        if (!n) { if (atual !== null) document.dispatchEvent(new Event("pagina-guia")); atual = null; return; }
        const el = document.querySelector(`.lousa-pg[data-n="${n}"]`);
        el.classList.add("is-guia");
        aviso.textContent = `Acompanhando a teacher · página ${lousa.posDe(n)}`;
        if (n !== atual) { atual = n; el.scrollIntoView({ behavior: "smooth", block: "start" }); }
        document.dispatchEvent(new Event("pagina-guia")); // número da página na barra
      };
      import("../lib/celebrar.js").catch(() => {}); // já deixa os sons das reações prontos
      let ultimaReacao; // a primeira leitura só marca (não repete reação antiga ao abrir o Board)
      await ouvirPresenca(folha.id, (x) => {
        guia = x; aplicar();
        const r = x?.reacao;
        if (ultimaReacao !== undefined && r?.id && r.id !== ultimaReacao && emAula())
          import("../lib/celebrar.js").then((m) => m.celebrar(r.tipo)).catch(() => {});
        ultimaReacao = r?.id || null;
      }, "professora");
      setInterval(aplicar, 10000);
      document.addEventListener("folha-mudou", aplicar);
      // vídeo do Board: com a teacher no Board, quem controla é ela (o aluno só assiste)
      const profAqui = () => emAula() && guia && guia.ativo && Date.now() - new Date(guia.em).getTime() < 70000;
      import("../lib/video-board.js").then(async ({ ligarVideosBoard }) => {
        const { ouvirVideo } = await import("../lib/folhas-api.js");
        ligarVideosBoard($("paginas"), { prof: false, emAula: profAqui, ouvir: (cb) => ouvirVideo(folha.id, cb), aoTocar: videoToca });
        // documento (📄) por cima do Board: abriu para a teacher, abre para o aluno
        const { ligarDocumentosBoard } = await import("../lib/documento.js");
        ligarDocumentosBoard($("paginas"), { prof: false, emAula: profAqui, ouvir: (cb) => ouvirVideo(folha.id, cb) });
      }).catch(() => {});
    }
    if (prof) {
      // vídeo do Board: play/pause/ponto da teacher vão para o aluno durante a aula
      import("../lib/video-board.js").then(async ({ ligarVideosBoard }) => {
        const { marcarVideo, limparVideo } = await import("../lib/folhas-api.js");
        await Promise.race([limparVideo(folha.id).catch(() => {}), new Promise((r) => setTimeout(r, 1500))]);
        ligarVideosBoard($("paginas"), { prof: true, emAula: () => !folha.concluida && !folha.preparada && !folha.reabrir, marcar: (x) => marcarVideo(folha.id, x), aoTocar: videoToca });
        const { ligarDocumentosBoard } = await import("../lib/documento.js");
        ligarDocumentosBoard($("paginas"), { prof: true, emAula: () => !folha.concluida && !folha.preparada && !folha.reabrir, marcar: (x) => marcarVideo(folha.id, x) });
      }).catch(() => {});
    }

    // ---------- encerrar a aula (janela única: encerrar-aula.js) / páginas liberadas / reabrir ----------
    const dlgC = $("dlg-concluir");
    dlgC.querySelectorAll("[data-close]").forEach((x) => x.addEventListener("click", () => dlgC.close()));
    let soAlterar = false;
    // sugestão: a última página em que alguém escreveu ou riscou
    const paginaSugerida = () => {
      const est = porPagina(lousa.getEstado(), paginas);
      const usadas = Object.entries(est).filter(([, v]) => !iguais(v, vazia())).map(([n]) => Number(n));
      return folha.liberado_ate || (usadas.length ? Math.max(...usadas.map(lousa.posDe)) : lousa.posDe(lousa.paginaVisivel()));
    };
    /** Board ligado a uma aula da Agenda: a mesma janela "Encerrar aula" do resto do app (presença, tema, homework e Boards). */
    async function encerrarAula() {
      const [{ obterItem }, { listarParaAgenda }] = await Promise.all([import("../lib/agenda-api.js"), import("../lib/externos-api.js")]);
      const aula = folha.aula ? await obterItem(folha.aula) : null;
      if (!aula || aula.status === "cancelada") return abrirConcluir(false); // Board solto: só o Board
      const [{ abrirEncerrar }, alunos] = await Promise.all([import("../lib/encerrar-aula.js"), listarParaAgenda().catch(() => [{ id: folha.aluno, nome: folha.aluno_nome }])]);
      return abrirEncerrar(aula, { alunos, sugestoes: { [folha.id]: paginaSugerida() }, aoSalvar: ({ status, boards }) => {
        if (status === "falta") return; // faltou: o Board fica como estava, para a próxima aula
        if (folha.id in boards) { Object.assign(folha, { concluida: true, preparada: false, reabrir: false, liberado_ate: boards[folha.id] }); aplicarTrava(); }
        if (AO_VIVO) moldura({ ispeak: "concluiu", aula: true });
      } });
    }
    function abrirConcluir(alterar) {
      soAlterar = alterar;
      const sugestao = paginaSugerida();
      $("c-ate").innerHTML = mat.paginasDados.map((x, i) => `<option value="${i + 1}" ${i + 1 === sugestao ? "selected" : ""}>Até a página ${i + 1}${i + 1 === total ? " (todas)" : ""}</option>`).join("");
      $("c-title").textContent = alterar ? "Páginas liberadas" : "Concluir Board";
      $("c-save").textContent = alterar ? "Salvar" : "Concluir Board";
      dlgC.showModal();
    }
    $("f-concluir").addEventListener("submit", async (e) => {
      e.preventDefault();
      const ate = Number($("c-ate").value);
      const liberado = ate >= total ? null : ate;
      $("c-save").disabled = true;
      try {
        await concluirFolha(folha.id, true, liberado);
        Object.assign(folha, { concluida: true, liberado_ate: liberado });
        aplicarTrava(); dlgC.close();
        toast(soAlterar ? "Páginas liberadas atualizadas." : "Board concluído e guardado.");
        if (AO_VIVO && !soAlterar) moldura({ ispeak: "concluiu" });
      } catch (err) { toast(friendlyError(err)); }
      finally { $("c-save").disabled = false; }
    });
    $("btn-lib").addEventListener("click", () => abrirConcluir(true));
    // enviar o link do Board (a cópia deste aluno) pelo WhatsApp
    const enviarBoard = () => import("../lib/whats-ui.js").then((m) => m.abrirBoardWhats([folha]));
    $("btn-enviar-board").addEventListener("click", enviarBoard);
    if (prof && new URLSearchParams(location.search).get("enviar") === "1") {
      history.replaceState(null, "", `folha.html?id=${encodeURIComponent(folha.id)}`);
      if (folha.aluno && boardAtivo(folha)) setTimeout(enviarBoard, 400);
    }
    $("btn-concluir").addEventListener("click", async () => {
      if (folha.reabrir || (!folha.concluida && folha.preparada)) {
        $("btn-concluir").disabled = true;
        try { await iniciarFolha(folha.id); Object.assign(folha, { preparada: false, reabrir: false, concluida: false, liberado_ate: null }); aplicarTrava(); ligarVideo(); toast("Aula iniciada: o aluno já vê o Board."); }
        catch (err) { toast(friendlyError(err)); }
        finally { $("btn-concluir").disabled = false; }
        return;
      }
      if (!folha.concluida) {
        $("btn-concluir").disabled = true;
        try { await Promise.race([encerrarAula(), new Promise((r) => setTimeout(r, 1500))]); } catch (err) { toast(friendlyError(err)); }
        $("btn-concluir").disabled = false;
        return;
      }
      if (!confirm("Reabrir o Board? O aluno volta a poder escrever e vê todas as páginas.")) return;
      $("btn-concluir").disabled = true;
      try { await concluirFolha(folha.id, false); Object.assign(folha, { concluida: false, liberado_ate: null }); aplicarTrava(); ligarVideo(); toast("Board reaberto para o aluno."); }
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
        aplicarCor(grupoCor(), c.dataset.cor);
      }
    });
    // tocar numa cor não tira o cursor do texto: assim dá para mudar a cor do que está sendo escrito
    $("cores").addEventListener("pointerdown", (e) => { if (e.target.closest("[data-cor]")) e.preventDefault(); });
    $("undo").addEventListener("click", () => { if (!lousa.desfazer()) toast("Nada para desfazer."); });
    $("limpar").addEventListener("click", () => {
      const n = lousa.paginaVisivel();
      if (confirm(`Limpar tudo o que foi feito na página ${lousa.posDe(n)}?`)) lousa.limparPagina(n);
    });
    addEventListener("keydown", (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !e.target.closest("input, [contenteditable]")) { e.preventDefault(); lousa.desfazer(); }
    });
    addEventListener("beforeunload", (e) => { if (gravando || Object.keys(timers).length) { e.preventDefault(); e.returnValue = ""; } });
    // antes de ir para a aula ao vivo: espera terminar de gravar (até ~5 s), para não perguntar "sair da página?"
    window.ispeakAntesDeSair = async () => { for (let i = 0; i < 50 && (gravando || Object.keys(timers).length); i++) await new Promise((r) => setTimeout(r, 100)); };

    $("btn-del").addEventListener("click", async () => {
      if (!confirm(`Excluir o Board de ${folha.aluno_nome || "aluno"} (${dataBr(folha.data)})? O que foi feito nela será apagado.`)) return;
      try { await excluirFolha(folha.id); toast("Board excluído."); setTimeout(() => location.replace($("voltar").href), 600); }
      catch (err) { toast(friendlyError(err)); }
    });
  }
}
