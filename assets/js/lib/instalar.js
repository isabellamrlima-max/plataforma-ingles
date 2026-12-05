// ============================================================
// INSTALAR COMO APP (PWA)
// iPhone/iPad: passo a passo (a Apple não deixa o site instalar sozinho).
// Android/Chrome: botão "Instalar app" (usa o aviso do navegador).
// Quem já abriu pelo app instalado não vê nada.
// ============================================================
const KEY = "ispeak_instalar_dispensado";
const ESPERA_DIAS = 7;

const ua = navigator.userAgent || "";
export const aparelho = {
  ios: /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1),
  android: /Android/i.test(ua),
  // abriu pelo navegador interno do Instagram, WhatsApp, Facebook…
  dentroDeApp: /FBAN|FBAV|Instagram|WhatsApp|Line\/|LinkedInApp|Twitter|GSA\//i.test(ua),
  safari: /Safari/i.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|GSA\//i.test(ua),
};
export const jaInstalado = () =>
  matchMedia("(display-mode: standalone)").matches || matchMedia("(display-mode: fullscreen)").matches || navigator.standalone === true;

const ic = (n) => `<svg aria-hidden="true"><use href="assets/icons/sprite.svg#${n}"/></svg>`;

function dispensadoRecentemente() {
  try { return Date.now() - Number(localStorage.getItem(KEY) || 0) < ESPERA_DIAS * 864e5; } catch { return false; }
}

function montar(conteudo, { botao = null } = {}) {
  document.querySelector(".install-sheet")?.remove();
  const el = document.createElement("div");
  el.className = "install-sheet";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-label", "Instalar o ISpeak como app");
  el.innerHTML = `
    <button class="icon-x install-x" type="button" aria-label="Fechar">${ic("x")}</button>
    <div class="install-head">
      <img src="assets/icons/icon-192.png" alt="" width="52" height="52">
      <div><strong>Instale o ISpeak</strong><small>Abra direto da tela inicial, como um app.</small></div>
    </div>
    ${conteudo}
    <div class="install-actions">
      <button class="btn btn-soft" type="button" data-depois>Agora não</button>
      ${botao ? `<button class="btn btn-primary" type="button" data-instalar>${ic("download")}${botao}</button>` : `<button class="btn btn-primary" type="button" data-ok>Entendi</button>`}
    </div>`;
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add("show"));
  const fechar = (lembrar) => {
    if (lembrar) try { localStorage.setItem(KEY, String(Date.now())); } catch {}
    el.classList.remove("show");
    setTimeout(() => el.remove(), 250);
  };
  el.querySelector(".install-x").addEventListener("click", () => fechar(true));
  el.querySelector("[data-depois]").addEventListener("click", () => fechar(true));
  el.querySelector("[data-ok]")?.addEventListener("click", () => fechar(true));
  el.querySelector("[data-instalar]")?.addEventListener("click", async () => {
    const ev = window.__ispeakInstalar;
    if (!ev) return fechar(false);
    ev.prompt();
    const { outcome } = await ev.userChoice.catch(() => ({ outcome: "dismissed" }));
    window.__ispeakInstalar = null;
    fechar(outcome !== "accepted");
  });
  return el;
}

const passosIphone = () => `
  <ol class="install-steps">
    ${aparelho.safari
      ? `<li><span class="install-ico">${ic("share-ios")}</span><span>Toque em <b>Compartilhar</b> na barra do Safari.<small>Se não aparecer, toque primeiro em <b>•••</b>.</small></span></li>`
      : `<li><span class="install-ico">${ic("share-ios")}</span><span>Toque em <b>Compartilhar</b> ao lado do endereço do site.<small>Se não encontrar, abra este site no <b>Safari</b>.</small></span></li>`}
    <li><span class="install-ico">${ic("add-box")}</span><span>Role a lista e toque em <b>Adicionar à Tela de Início</b>.</span></li>
    <li><span class="install-ico num">✓</span><span>Toque em <b>Adicionar</b>. Pronto: o ISpeak aparece na sua tela!</span></li>
  </ol>`;

const passosAndroid = () => `
  <ol class="install-steps">
    <li><span class="install-ico">${ic("dots-v")}</span><span>Toque no menu <b>⋮</b> do Chrome, no canto de cima.</span></li>
    <li><span class="install-ico">${ic("download")}</span><span>Toque em <b>Instalar app</b> ou <b>Adicionar à tela inicial</b>.</span></li>
    <li><span class="install-ico num">✓</span><span>Confirme. O ISpeak aparece junto com seus apps.</span></li>
  </ol>`;

const abrirNoNavegador = () => `
  <p class="install-note">Você abriu o link por dentro de outro app (WhatsApp, Instagram…). Para instalar:</p>
  <ol class="install-steps">
    <li><span class="install-ico">${ic("dots-v")}</span><span>Toque no menu <b>⋮</b> ou <b>•••</b> desta tela.</span></li>
    <li><span class="install-ico">${ic("globe")}</span><span>Escolha <b>Abrir no navegador</b> (${aparelho.ios ? "Safari" : "Chrome"}).</span></li>
    <li><span class="install-ico num">✓</span><span>Lá, este convite aparece de novo com o passo a passo.</span></li>
  </ol>`;

/**
 * Mostra o convite para instalar, se fizer sentido neste aparelho.
 * forcar = true ignora o "Agora não" (botão "Instalar o app" do Perfil).
 */
const appJaUsado = (perfil) => {
  try { if (localStorage.getItem("ispeak_app_instalado") === "1") return true; } catch {}
  return !!perfil?.app_instalado;
};

export function convidarInstalacao({ forcar = false, atraso = 1500, perfil = null } = {}) {
  // Já instalou (neste aparelho ou em qualquer aparelho desta conta): não convida mais
  if (!forcar && appJaUsado(perfil)) return null;
  if (jaInstalado()) return forcar ? montar(`<p class="install-note">O ISpeak já está instalado e aberto como app neste aparelho. 🎉</p>`) : null;
  if (!forcar && dispensadoRecentemente()) return null;

  const mostrar = () => {
    if (aparelho.dentroDeApp) return montar(abrirNoNavegador());
    if (aparelho.ios) return montar(passosIphone());
    if (window.__ispeakInstalar) return montar(`<p class="install-note">Ocupa pouco espaço, abre mais rápido e funciona mesmo com internet fraca.</p>`, { botao: "Instalar app" });
    if (aparelho.android) return montar(passosAndroid());
    if (forcar) return montar(`<p class="install-note">No computador, use o ícone de instalar na barra de endereço do Chrome ou do Edge. No celular, abra este site e toque em <b>Instalar o app</b> no seu Perfil.</p>`);
    return null; // computador sem suporte: não incomoda
  };

  // Android/computador: o aviso do navegador pode chegar um pouco depois
  if (!window.__ispeakInstalar && !aparelho.ios && !aparelho.dentroDeApp) {
    let feito = false;
    const pronto = () => { if (!feito) { feito = true; mostrar(); } };
    document.addEventListener("ispeak:instalavel", pronto, { once: true });
    setTimeout(pronto, forcar ? 300 : Math.max(atraso, 3000));
    return null;
  }
  setTimeout(mostrar, forcar ? 0 : atraso);
  return null;
}

window.addEventListener("appinstalled", () => {
  document.querySelector(".install-sheet")?.remove();
  try { localStorage.setItem("ispeak_app_instalado", "1"); } catch {}
});
