// ============================================================
// AULA AO VIVO — moldura: o vídeo fica fixo e o Board da aula roda por dentro (iframe).
// A teacher troca de Board sem a chamada cair; o aluno vai junto sozinho.
// Concluir um Board só trava aquele Board — a chamada continua até a teacher tocar em Sair.
// ============================================================
import { requireRole, toast } from "../lib/core.js";
import { chamarFuncao } from "../lib/firebase.js";
import { abrirPainel, ERROS } from "../lib/video-ui.js";
import { carregarFolha, ouvirFolhasDoAluno, irParaBoard, ouvirTrocaBoard } from "../lib/folhas-api.js";

// nunca uma aula dentro da outra (ex.: algum link abriu aula.html dentro do Board)
if (window.top !== window) location.replace(`folha.html?id=${encodeURIComponent(new URLSearchParams(location.search).get("folha") || "")}&aovivo=1`);
const $ = (id) => document.getElementById(id);
const frame = $("board");
let atual = new URLSearchParams(location.search).get("folha") || "";
const voltar = () => location.replace(`folha.html?id=${encodeURIComponent(atual)}`);
const msg = (t, link = true) => {
  $("msg").hidden = false;
  $("msg").innerHTML = `${t}${link ? ` <a href="folha.html?id=${encodeURIComponent(atual)}">Voltar ao Board</a>` : ""}`;
};

const p = await requireRole(null);
if (p) {
  const prof = p.papel === "professora";
  let folha = null;
  try { folha = await carregarFolha(atual); } catch { msg("Board não encontrado."); }
  if (folha) {
    // o que foi escrito por último não pode se perder na troca de Board (espera gravar, no máximo 3 s)
    const terminarDeGravar = async () => {
      try { await Promise.race([frame.contentWindow?.ispeakAntesDeSair?.(), new Promise((r) => setTimeout(r, 3000))]); } catch {}
    };
    const mostrar = (id) => {
      atual = id;
      frame.src = `folha.html?id=${encodeURIComponent(id)}&aovivo=1`;
      history.replaceState(null, "", `aula.html?folha=${encodeURIComponent(id)}`);
      if (sel) { sel.value = id; sel.dispatchEvent(new Event("pintar")); }
      seguir();
    };
    // ---------- teacher: Boards desta aula ----------
    let sel = null, topo = null;
    if (prof && folha.aluno) {
      topo = document.createElement("div");
      topo.className = "aula-boards";
      topo.innerHTML = `<button type="button" class="ab-nav" data-d="-1" aria-label="Board anterior"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <div class="ab-meio"><span class="ab-cont" id="aula-cont"></span><select class="input" id="aula-sel" aria-label="Board desta aula"></select></div>
        <button type="button" class="ab-nav" data-d="1" aria-label="Próximo Board"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
      sel = topo.querySelector("select");
      const cont = topo.querySelector(".ab-cont");
      const navs = topo.querySelectorAll(".ab-nav");
      const pintarNav = () => {
        const i = sel.selectedIndex, n = sel.options.length;
        cont.textContent = `Boards da aula · ${i + 1} de ${n}`;
        navs[0].disabled = i <= 0; navs[1].disabled = i >= n - 1;
      };
      sel.addEventListener("pintar", pintarNav);
      navs.forEach((b) => b.addEventListener("click", () => {
        const i = sel.selectedIndex + Number(b.dataset.d);
        if (i < 0 || i >= sel.options.length) return;
        sel.selectedIndex = i;
        sel.dispatchEvent(new Event("change"));
      }));
      const daAula = (b) => folha.aula ? (b.aula === folha.aula || (b.aulas || []).includes(folha.aula)) : b.id === folha.id;
      ouvirFolhasDoAluno(folha.aluno, (lista) => {
        const l = lista.filter(daAula);
        if (!l.some((b) => b.id === atual)) l.unshift({ id: atual, titulo: folha.titulo });
        sel.innerHTML = l.map((b) => `<option value="${b.id}">${(b.titulo || "Board").replace(/</g, "&lt;")}${b.concluida ? " · concluído" : ""}</option>`).join("");
        sel.value = atual;
        pintarNav();
        topo.hidden = l.length < 2;
      });
      sel.addEventListener("change", async () => {
        const novo = sel.value;
        if (!novo || novo === atual) return;
        await terminarDeGravar();
        if (sel.value !== novo || novo === atual) return; // trocou de novo enquanto gravava
        irParaBoard(atual, novo).catch(() => {}); // o aluno vai junto
        mostrar(novo);
        toast("Board trocado. O aluno vai junto.");
      });
    }
    // ---------- aluno: segue a teacher quando ela troca de Board ----------
    let pararSeguir = null, ultimaTroca = 0; // só segue trocas mais novas que a última seguida (A→B→A não vira pingue-pongue)
    function seguir() {
      if (prof) return;
      pararSeguir?.();
      const deste = atual;
      ouvirTrocaBoard(deste, async (x) => {
        if (!x || x.foiPara === deste || atual !== deste) return;
        const em = new Date(x.em).getTime();
        if (em <= ultimaTroca || Date.now() - em > 3 * 3600e3) return; // já seguida, ou troca antiga (de outra aula)
        ultimaTroca = em;
        await terminarDeGravar();
        if (atual !== deste) return;
        toast("A teacher abriu outro Board.");
        mostrar(x.foiPara);
      }).then((f) => { pararSeguir = f; });
    }
    // ---------- vídeo ----------
    try {
      const r = await chamarFuncao("entrarNaAula", { folha: atual });
      $("msg").hidden = true;
      abrirPainel(r.url, { prof, folha: atual, pai: document.body, topo, aoFechar: voltar });
      mostrar(atual);
    } catch (err) { msg(ERROS[err?.code] || err?.message || "Não foi possível abrir a aula ao vivo."); }

    // ---------- conversa com o Board (iframe) ----------
    addEventListener("message", async (e) => {
      if (e.origin !== location.origin || e.source !== frame.contentWindow) return;
      const m = e.data || {};
      if (m.ispeak === "tela") { // tela cheia: a moldura inteira (vídeo + Board)
        try { if (m.on && !document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: "hide" }); else if (!m.on && document.fullscreenElement) await document.exitFullscreen(); } catch {}
      } else if (m.ispeak === "video") { // vídeo do Board tocando neste aparelho: a chamada fica leve (video-leve.js)
        dispatchEvent(new CustomEvent("ispeak-video-board", { detail: { on: !!m.on } }));
      } else if (m.ispeak === "sair") { // "Voltar" dentro do Board
        if (confirm(prof ? "Sair da aula ao vivo? O vídeo termina para todos." : "Sair da aula ao vivo?")) {
          document.querySelector('#video-dock [data-vd="sair"]') ? sairDaChamada() : voltar();
        }
      } else if (m.ispeak === "concluiu" && prof) {
        // concluiu o último Board da aula? pergunta se encerra o vídeo também
        const opts = sel ? [...sel.options] : [];
        const todos = m.aula || !opts.length ? true : opts.every((o) => o.value === atual || o.textContent.includes("concluído"));
        if (todos && confirm(m.aula ? "Aula encerrada e salva. Fechar também a chamada, para todos?" : "Board concluído. Encerrar também a aula ao vivo para todos?")) sairDaChamada();
      }
    });
    document.addEventListener("fullscreenchange", () => {
      if (!document.fullscreenElement) frame.contentWindow?.postMessage({ ispeak: "tela-saiu" }, location.origin);
    });
    function sairDaChamada() {
      const b = document.querySelector('#video-dock [data-vd="sair"]');
      if (!b) return voltar();
      const c = window.confirm; window.confirm = () => true; // já perguntamos
      try { b.click(); } finally { setTimeout(() => { window.confirm = c; }, 0); }
    }
  }
}
