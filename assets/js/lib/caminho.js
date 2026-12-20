// ============================================================
// CAMINHO — o "Voltar" do topo leva para a página de onde a pessoa veio
// (e mostra o nome dela), em vez de um destino fixo.
// Guarda o caminho na aba (sessionStorage). A tela inicial zera o caminho.
// Sem caminho conhecido (link aberto do WhatsApp, por exemplo), vale o destino fixo da página.
// ============================================================
const CHAVE = "ispeak-caminho";
const INICIOS = ["aluno.html", "professora.html"];
const FORA = ["index.html", "configurar.html", "aula.html", "video.html", ""]; // não entram no caminho
const MAX = 30;

const pagina = (url) => (url.split("?")[0].split("#")[0].split("/").pop() || "");
const aqui = () => location.pathname.split("/").pop() + location.search;
const ler = () => { try { return JSON.parse(sessionStorage.getItem(CHAVE)) || []; } catch { return []; } };
const gravar = (l) => { try { sessionStorage.setItem(CHAVE, JSON.stringify(l.slice(-MAX))); } catch {} };
const nomeDaPagina = () => {
  const p = pagina(location.pathname);
  if (INICIOS.includes(p)) return "Início";
  return (document.title.split(" · ")[0] || "Voltar").trim();
};

let anterior = null;

function registrar() {
  if (window.top !== window) return; // Board dentro da aula ao vivo: quem conta é a moldura
  const url = aqui(), p = pagina(url);
  if (FORA.includes(p)) return;
  let l = ler();
  if (INICIOS.includes(p)) l = [];
  const i = l.findIndex((x) => x.url === url);
  if (i >= 0) l = l.slice(0, i + 1);                 // voltou para uma página do caminho (ou recarregou)
  else l.push({ url, nome: nomeDaPagina() });
  gravar(l);
  anterior = l.length >= 2 ? l[l.length - 2] : null;
}

// o nome/endereço final da página (o título muda depois de carregar; ?enviar=1 some do endereço)
addEventListener("pagehide", () => {
  const l = ler(); if (!l.length) return;
  const ult = l[l.length - 1];
  if (pagina(ult.url) !== pagina(location.pathname)) return;
  ult.url = aqui(); ult.nome = nomeDaPagina();
  gravar(l);
});

/** Ajusta o "Voltar" do topo para a página anterior do caminho (chamar de novo se a página mudar o link). */
export function aplicarVoltar() {
  if (!anterior) return;
  document.querySelectorAll("a.back, a.btn-back").forEach((a) => {
    if (a.closest("#v-login, #v-check, #v-signup, #v-reset")) return;
    a.href = anterior.url;
    if (a.classList.contains("btn-back")) { a.setAttribute("aria-label", `Voltar para ${anterior.nome}`); return; }
    const span = a.querySelector("span");
    if (span) span.textContent = anterior.nome;
    else { const t = [...a.childNodes].reverse().find((n) => n.nodeType === 3 && n.textContent.trim()); if (t) t.textContent = anterior.nome; }
  });
}

registrar();
if (document.readyState === "loading") addEventListener("DOMContentLoaded", aplicarVoltar); else aplicarVoltar();
// na hora do toque vale sempre o caminho (mesmo se a página trocou o link depois de carregar)
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a.back, a.btn-back");
  if (a && anterior && !a.closest("#v-login, #v-check, #v-signup, #v-reset")) a.href = anterior.url;
}, true);
