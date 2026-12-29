// Funções compartilhadas por todas as páginas
import { APP_NAME } from "../config.js";
import "./caminho.js"; // o "Voltar" do topo segue o caminho que a pessoa fez
import { DEMO, fb, iso } from "./firebase.js";

export { APP_NAME, DEMO };
export const HOME = { aluno: "aluno.html", professora: "professora.html" };
/** Depois de entrar: volta para a página que a pessoa tentou abrir (só páginas do próprio site). */
export function destinoDepoisLogin(papel) {
  let d = null;
  try { d = sessionStorage.getItem("ispeak_depois_login"); sessionStorage.removeItem("ispeak_depois_login"); } catch {}
  return d && /^[a-z-]+\.html(\?[^#]*)?$/i.test(d) ? d : HOME[papel] || "index.html";
}

// localStorage pode falhar (aba anônima etc.)
export const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
  del(k) { try { localStorage.removeItem(k); } catch {} },
};

const DEMO_PROFILES = {
  aluno: { id: "demo-aluno", nome: "Ana Souza", papel: "aluno", nivel: "Intermediário", email: "ana@exemplo.com",
           telefone: "(11) 98765-4321", data_nascimento: "2008-03-15", criado_em: "2026-09-02T12:00:00Z" },
  professora: { id: "demo-prof", nome: "Isabella Lima", papel: "professora", email: "isabella@exemplo.com",
                telefone: "(11) 91234-5678", data_nascimento: "1995-06-10", criado_em: "2026-08-15T12:00:00Z" },
};
const demoKey = (papel) => `demo_perfil_${papel}`;

/** Modo demonstração: grava alterações do perfil só neste navegador. */
export function saveDemoProfile(papel, changes) {
  let cur = {};
  try { cur = JSON.parse(store.get(demoKey(papel))) || {}; } catch {}
  store.set(demoKey(papel), JSON.stringify({ ...cur, ...changes }));
}

export const PAPEL_LABEL = { aluno: "Aluno(a)", professora: "Teacher" };

/** Perfil do usuário logado, ou null. */
export async function getProfile() {
  if (DEMO) {
    const papel = store.get("demo_papel");
    if (!papel) return null;
    let extra = {};
    try { extra = JSON.parse(store.get(demoKey(papel))) || {}; } catch {}
    return { ...DEMO_PROFILES[papel], ...extra };
  }
  const { auth, fs, F } = await fb();
  const user = auth.currentUser;
  if (!user) return null;
  const snap = await F.getDoc(F.doc(fs, "perfis", user.uid));
  if (!snap.exists()) return null;
  const d = snap.data();
  // "Sair de todos os aparelhos": login feito antes disso não vale mais neste aparelho
  if (d.sessoes_desde && !(await import("./seguranca-api.js").then((m) => m.sessaoVale(user, d.sessoes_desde)))) { await auth.signOut(); return null; }
  return { ...d, id: user.uid, criado_em: iso(d.criado_em) };
}

/** Atualiza campos do próprio perfil (nome, telefone, nascimento, foto). */
export async function atualizarPerfil(p, changes) {
  if (DEMO) return saveDemoProfile(p.papel, changes);
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "perfis", p.id), changes);
}

/** Protege uma página: só deixa entrar quem tem o papel certo
 *  (sem papel = qualquer usuário logado). */
export async function requireRole(papel) {
  const p = await getProfile();
  if (!p) {
    // guarda para onde ia (ex.: link de confirmar aula) e volta depois de entrar
    try { sessionStorage.setItem("ispeak_depois_login", location.pathname.split("/").pop() + location.search); } catch {}
    location.replace("index.html"); return null;
  }
  if (papel && p.papel !== papel) { location.replace(HOME[p.papel] || "index.html"); return null; }
  document.body.classList.remove("is-loading");
  instalarAvatarTopo(p);
  // Abriu pelo app instalado: guarda na conta, para não convidar a instalar de novo em nenhum navegador
  const noApp = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  if (noApp) {
    try { localStorage.setItem("ispeak_app_instalado", "1"); } catch {}
    if (!p.app_instalado) { p.app_instalado = true; atualizarPerfil(p, { app_instalado: true }).catch(() => {}); }
  }
  // cartão público para os comentários das Tips (nome e foto pequena)
  import("./comunidade-api.js").then(async (m) => {
    await m.sincronizarEu(p);
    // professora: põe todos os alunos na lista do @ (uma vez por sessão, em qualquer tela)
    if (p.papel === "professora" && !sessionStorage.getItem("ispeak-comunidade-alunos")) {
      const { listarAlunosBasico } = await import("./alunos-api.js");
      await m.sincronizarAlunos(await listarAlunosBasico());
      sessionStorage.setItem("ispeak-comunidade-alunos", "1");
    }
  }).catch(() => {});
  // Relatórios da teacher: registra que o aluno abriu o app (uma vez por abertura)
  if (p.papel === "aluno") import("./acessos-api.js").then((m) => m.registrarAcesso(p)).catch(() => {});
  // Teacher: avisa por e-mail quando a conta entra num aparelho que nunca entrou
  if (p.papel === "professora") import("./seguranca-api.js").then((m) => m.registrarAparelho(p)).catch(() => {});
  // Aluno com pagamento pendente: faixa de aviso no topo de todas as páginas
  if (p.papel === "aluno") import("./financeiro-api.js").then((m) => m.avisoPendencia(p)).catch(() => {});
  // Sininho: aluno (Tips, Avisos, Boards, correções, comentários); professora (quando é marcada ou respondida)
  if (["aluno", "professora"].includes(p.papel)) import("./sininho.js").then((m) => m.instalarSininho(p)).catch(() => {});
  return p;
}

export async function logout() {
  try { sessionStorage.removeItem("ispeak-acesso-registrado"); } catch {} // entrar de novo conta como novo acesso
  try { Object.keys(localStorage).filter((k) => k.startsWith("ispeak-copia:")).forEach((k) => localStorage.removeItem(k)); } catch {} // listas guardadas (copia-local.js)
  if (DEMO) store.del("demo_papel");
  else await (await fb()).auth.signOut();
  location.replace("index.html");
}

/** Mostra a foto do perfil (ou as iniciais) dentro de um elemento. */
/** Foto do usuário no canto de cima, ao lado de "Sair": leva ao perfil. */
export function instalarAvatarTopo(p) {
  const sair = document.getElementById("logout");
  if (!sair || !p) return;
  let a = document.querySelector(".topo-av");
  if (!a) {
    a = document.createElement("a");
    a.className = "avatar topo-av";
    a.href = "perfil.html";
    a.title = "Meu perfil";
    a.setAttribute("aria-label", "Meu perfil");
    sair.before(a);
    sair.parentElement.classList.add("has-av");
  }
  renderAvatar(a, p);
}

export function renderAvatar(el, p) {
  el.textContent = "";
  if (p?.avatar_url) {
    const img = document.createElement("img");
    img.alt = "";
    img.src = p.avatar_url;
    img.onerror = () => { el.textContent = initials(p.nome); };
    el.appendChild(img);
  } else {
    el.textContent = initials(p?.nome);
  }
}

export function firstName(nome = "") { return nome.trim().split(/\s+/)[0] || ""; }
export function initials(nome = "") {
  const parts = nome.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "") + (parts.length > 1 ? parts.at(-1)[0] : "")).toUpperCase() || "?";
}

let toastTimer;
export function toast(msg) {
  let el = document.querySelector(".toast");
  if (!el) {
    el = document.createElement("div");
    el.className = "toast";
    el.setAttribute("role", "status");
    if (el.showPopover) el.popover = "manual";
    document.body.appendChild(el);
  }
  el.textContent = msg;
  // na camada de cima: o recado aparece também quando há uma janela aberta
  if (el.popover) { try { el.hidePopover(); el.showPopover(); el.offsetWidth; } catch {} }
  el.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("show"), Math.max(2600, String(msg).length * 60));
}

/** Cards marcados com data-soon mostram aviso até a página existir. */
export function bindSoon() {
  document.querySelectorAll("[data-soon]").forEach((a) =>
    a.addEventListener("click", (e) => { e.preventDefault(); toast(`${a.dataset.soon}: em construção 🚧`); })
  );
}

/** Traduz erros do Firebase para mensagens amigáveis. */
export function friendlyError(err) {
  const code = String(err?.code || "");
  const m = (err?.message || String(err || "")).toLowerCase();
  const map = {
    "auth/invalid-credential": "E-mail ou senha incorretos.",
    "auth/invalid-login-credentials": "E-mail ou senha incorretos.",
    "auth/wrong-password": "E-mail ou senha incorretos.",
    "auth/user-not-found": "E-mail ou senha incorretos.",
    "auth/email-already-in-use": "Este e-mail já tem cadastro. Use “Entrar” ou “Esqueci minha senha”.",
    "auth/weak-password": "A senha precisa ter pelo menos 8 caracteres.",
    "auth/invalid-email": "Digite um e-mail válido.",
    "auth/too-many-requests": "Muitas tentativas. Aguarde alguns minutos e tente de novo.",
    "auth/network-request-failed": "Sem conexão. Verifique sua internet.",
    "auth/user-disabled": "Esta conta foi desativada. Fale com a teacher.",
    "auth/operation-not-allowed": "O login por e-mail ainda não foi ativado no Firebase (Authentication → Método de login).",
    "permission-denied": "Sem permissão para isso. Entre novamente ou fale com a teacher.",
    "unavailable": "Sem conexão com o servidor. Verifique sua internet e tente de novo.",
    "not-found": "Não encontrado.",
    "resource-exhausted": "Limite diário do plano gratuito atingido. Tente novamente amanhã.",
    "failed-precondition": "O banco de dados ainda não foi criado no Firebase (Firestore Database → Criar banco de dados).",
  };
  if (map[code]) return map[code];
  if (m.includes("não autorizado")) return "Cadastro não autorizado. Confira o e-mail e a data de nascimento.";
  if (m.includes("fetch") || m.includes("network") || m.includes("offline")) return "Sem conexão. Verifique sua internet.";
  // mostra o detalhe técnico para facilitar o suporte
  const detail = err?.message ? ` (${String(err.message).slice(0, 90)})` : "";
  return `Algo deu errado. Tente novamente.${detail}`;
}

// ============================================================
// ATUALIZAÇÃO RÁPIDA DO SITE
// • A cada abertura, ao voltar para o app e a cada 10 min,
//   o site confere se há uma versão nova publicada.
// • Havendo, atualiza sozinho — ou, se a pessoa estiver no meio
//   de um trabalho não salvo, mostra o aviso "Atualizar".
// • Link de emergência: qualquer página com ?atualizar=1.
// ============================================================
let unsaved = false;
/** Páginas com trabalho em andamento avisam aqui (evita recarregar no meio). */
export function setUnsaved(v) { unsaved = !!v; }

// Se a tela de carregamento demorar demais (internet lenta), oferece recarregar
setTimeout(() => {
  const l = document.querySelector("body.is-loading .loader");
  if (!l || l.querySelector(".loader-slow")) return;
  l.insertAdjacentHTML("beforeend", `<div class="loader-slow">Está demorando mais que o normal.<br><button class="btn btn-soft sm" type="button">Tentar de novo</button></div>`);
  l.querySelector(".loader-slow button").addEventListener("click", () => location.reload());
}, 12000);

// Links marcados com data-guard pedem confirmação se houver trabalho não salvo
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[data-guard]");
  if (a && unsaved && !confirm("Sair agora? As respostas que você ainda não enviou serão perdidas.")) e.preventDefault();
});

/** Apaga as cópias guardadas e recarrega com a versão mais nova. */
export async function forceUpdate() {
  try {
    const regs = await navigator.serviceWorker?.getRegistrations?.() || [];
    await Promise.all(regs.map((r) => r.update().catch(() => {})));
    const keys = await caches?.keys?.() || [];
    await Promise.all(keys.filter((k) => k !== "ispeak-boards" && k !== "ispeak-audios").map((k) => caches.delete(k))); // Boards e áudios já baixados ficam
  } catch {}
  const u = new URL(location.href);
  u.searchParams.delete("atualizar");
  u.searchParams.set("v", Date.now().toString(36));
  location.replace(u.href);
}

let digitou = false;
/** A versão nova já está inteira no aparelho: basta recarregar. */
function abrirNova() {
  try { sessionStorage.setItem("ispeak-recarregou", String(Date.now())); } catch {}
  location.reload();
}
function avisarNovaVersao() {
  let ha = Infinity;
  try { ha = Date.now() - Number(sessionStorage.getItem("ispeak-recarregou") || 0); } catch {}
  // acabou de recarregar por isso mesmo: não entra em círculo, só avisa
  if (!unsaved && !digitou && ha > 20000) return abrirNova();
  if (document.querySelector(".update-bar")) return;
  const bar = document.createElement("div");
  bar.className = "update-bar";
  bar.setAttribute("role", "status");
  bar.innerHTML = `<span>Nova versão do ISpeak disponível.</span><button type="button">Atualizar</button>`;
  bar.querySelector("button").addEventListener("click", () => {
    if (!unsaved || confirm("Atualizar agora? O que não foi salvo nesta página será perdido.")) abrirNova();
  });
  document.body.appendChild(bar);
}

// App instalado (tela cheia): marca o <html> para o CSS dar respiro no topo.
// O iPhone não reconhece "display-mode: standalone" em todas as versões; navigator.standalone sim.
if (typeof window !== "undefined") {
  const app = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
  document.documentElement.classList.toggle("is-app", app);
}

// Android / Chrome: o navegador avisa cedo que o site pode ser instalado.
// Guardamos o aviso para mostrar o nosso botão "Instalar app" (lib/instalar.js).
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    window.__ispeakInstalar = e;
    document.dispatchEvent(new Event("ispeak:instalavel"));
  });
}

/** quieto: Board e aula ao vivo — nunca recarrega nem avisa no meio. Só troca se a pessoa acabou de abrir e ainda não mexeu em nada
 *  (é o caso de quem entra direto no Board pelo link); senão, a próxima página já abre na versão nova. */
export function registerSW({ quieto = false } = {}) {
  const params = new URLSearchParams(location.search);
  if (params.has("atualizar")) { forceUpdate(); return; }
  // limpa o ?v= usado para furar o cache, sem recarregar
  if (params.has("v") || params.has("_v")) {
    params.delete("v");
    params.delete("_v");
    history.replaceState(null, "", location.pathname + (params.size ? `?${params}` : "") + location.hash);
  }
  const seguro = location.protocol === "https:" || location.hostname === "localhost";
  if (!("serviceWorker" in navigator) || !seguro) return;

  document.addEventListener("input", () => (digitou = true), true);
  const tinhaVersao = !!navigator.serviceWorker.controller;
  let abriu = Date.now(), mexeu = false, saiu = 0;
  if (quieto) {
    const mexer = (e) => { if (e.type === "keydown" || e.target.closest?.(".lousa-stage")) mexeu = true; };
    addEventListener("pointerdown", mexer, true); addEventListener("keydown", mexer, true);
    // ficou aberto no fundo e a pessoa voltou bem depois: é como abrir de novo
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") { saiu = Date.now(); return; }
      if (saiu && Date.now() - saiu > 120000) { abriu = Date.now(); mexeu = digitou = false; }
    });
    // o sw.js pergunta se esta página sabe se atualizar (as antigas não sabiam, e ele recarrega por elas)
    navigator.serviceWorker.addEventListener("message", (e) => { if (e.data?.ispeak === "sabe-atualizar") e.ports[0]?.postMessage(true); });
  }
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!tinhaVersao) return; // primeira instalação: não precisa
    if (!quieto) return avisarNovaVersao();
    const naChamada = document.getElementById("video-dock"); // recarregar derrubaria a chamada desta página
    let ha = Infinity; try { ha = Date.now() - Number(sessionStorage.getItem("ispeak-recarregou") || 0); } catch {}
    if (Date.now() - abriu < 60000 && !mexeu && !digitou && !unsaved && !naChamada && ha > 20000) abrirNova();
  });

  // versao.json é minúsculo e vem sempre direto do servidor. Mudou → instala o sw.js daquela versão (que baixa só o que mudou).
  const conferir = async () => {
    try {
      let v = null;
      try {
        const r = await fetch(`versao.json?_v=${Date.now().toString(36)}`, { cache: "no-store" });
        v = r.ok ? (await r.json()).v : null;
      } catch { if (navigator.serviceWorker.controller) return; } // sem internet: segue com a que está guardada
      // já é a última? (a ficha só é gravada quando todos os arquivos chegaram — sw.js)
      if (v && navigator.serviceWorker.controller && await caches.match(new URL("__arquivos", location.href).href, { cacheName: `ispeak-${v}` })) return;
      await navigator.serviceWorker.register(v ? `sw.js?v=${encodeURIComponent(v)}` : "sw.js", { updateViaCache: "none" });
    } catch {}
  };
  const start = () => {
    conferir();
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") conferir(); });
    setInterval(conferir, 10 * 60 * 1000);
  };
  if (document.readyState === "complete") start();
  else addEventListener("load", start);
}

export function setTitle(page) {
  document.title = page ? `${page} · ${APP_NAME}` : APP_NAME;
  document.querySelectorAll("[data-app-name]").forEach((el) => (el.textContent = APP_NAME));
}
