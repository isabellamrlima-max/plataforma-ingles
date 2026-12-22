import { convidarInstalacao } from "../lib/instalar.js";
import {
  HOME, PAPEL_LABEL, requireRole, logout, renderAvatar, atualizarPerfil, instalarAvatarTopo,
  toast, friendlyError, registerSW, setTitle, forceUpdate,
} from "../lib/core.js";
import { imagemParaTexto } from "../lib/firebase.js";

setTitle("Meu perfil");
registerSW();

const $ = (id) => document.getElementById(id);
let p = await requireRole(); // aluno ou professora

// ---------- Utilidades ----------
const fmtSince = (iso) => {
  if (!iso) return "—";
  const s = new Date(iso).toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const maskPhone = (v) => {
  const d = v.replace(/\D/g, "").slice(0, 11);
  return d.length > 6 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
    : d.length > 2 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d;
};
function say(msg, kind = "err") {
  const a = $("a-profile");
  a.className = `alert ${kind} show`;
  a.textContent = msg;
}

// ---------- Mostrar dados ----------
function paint() {
  renderAvatar($("avatar"), p);
  instalarAvatarTopo(p);
  $("btn-remove").hidden = !p.avatar_url;
  $("p-name").textContent = p.nome || "—";
  $("p-role").textContent = PAPEL_LABEL[p.papel] || "";
  $("p-since").textContent = fmtSince(p.criado_em);
  const lv = $("p-level");
  if (lv && p.papel === "aluno") lv.textContent = p.nivel || "A definir";
  else if (lv) lv.closest("div").remove(); // professora não tem nível
}

function fillForm() {
  $("f-name").value = p.nome || "";
  $("f-birth").value = p.data_nascimento || "";
  $("f-phone").value = maskPhone(p.telefone || "");
  $("f-email").value = p.email || "";
  $("f-role").value = PAPEL_LABEL[p.papel] || "";
  if (p.papel === "aluno") $("f-level").value = p.nivel || "A definir";
  else $("level-field").remove();
}

// ---------- Foto: recorte quadrado 400px, guardado como texto no próprio perfil ----------
// (sem Cloud Storage: funciona no plano gratuito do Firebase)
const toSquareJpeg = (source) =>
  imagemParaTexto(source, { max: 400, quadrado: true, qualidade: 0.82, espelhar: source instanceof HTMLVideoElement });

// ---------- Foto: salvar ----------
async function savePhoto(source) {
  $("photo-busy").hidden = false;
  try {
    const url = typeof source === "string" ? source : await toSquareJpeg(source);
    await atualizarPerfil(p, { avatar_url: url });
    p = { ...p, avatar_url: url };
    paint();
    toast("Foto atualizada ✨");
  } catch (err) {
    toast(err?.message === "formato" ? "Não consegui abrir essa imagem. Tente outra (JPG ou PNG)." : friendlyError(err));
  }
  $("photo-busy").hidden = true;
}

async function removePhoto() {
  if (!confirm("Remover sua foto de perfil?")) return;
  try {
    await atualizarPerfil(p, { avatar_url: null });
    p = { ...p, avatar_url: null };
    paint();
    toast("Foto removida.");
  } catch (err) { toast(friendlyError(err)); }
}

// ---------- Câmera ----------
// Celular: abre a câmera do aparelho. Computador: usa a webcam numa janela.
const isTouch = matchMedia("(pointer: coarse)").matches;
let stream = null;

async function openCamera() {
  if (isTouch || !navigator.mediaDevices?.getUserMedia) return $("file-camera").click();
  // computador: webcam numa janela
  const dlg = $("cam");
  $("cam-msg").textContent = "Permita o acesso à câmera no navegador.";
  dlg.showModal();
  try {
    stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1024 } }, audio: false });
    $("cam-video").srcObject = stream;
    $("cam-msg").textContent = "";
  } catch {
    $("cam-msg").textContent = "Não foi possível usar a câmera. Use “Enviar foto”.";
  }
}
function closeCamera() {
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  $("cam-video").srcObject = null;
  if ($("cam").open) $("cam").close();
}

// ---------- Início ----------
if (p) {
  // "Início" e logo levam para a área certa
  document.querySelectorAll("[data-home]").forEach((a) => (a.href = HOME[p.papel]));
  $("logout").addEventListener("click", logout);
  $("btn-install").addEventListener("click", () => convidarInstalacao({ forcar: true }));
  $("btn-update").addEventListener("click", () => { $("btn-update").textContent = "Atualizando…"; forceUpdate(); });
  if (p.papel === "professora") {
    const dlg = $("dlg-sair"), al = $("st-alert"), ok = $("st-ok");
    $("btn-sair-todos").hidden = false;
    $("btn-sair-todos").addEventListener("click", () => { al.className = "alert"; dlg.showModal(); });
    dlg.querySelectorAll("[data-close]").forEach((b) => b.addEventListener("click", () => dlg.close()));
    $("f-sair").addEventListener("submit", async (e) => {
      e.preventDefault();
      ok.disabled = true; ok.textContent = "Saindo…";
      try { await (await import("../lib/seguranca-api.js")).sairDeTodos(); await logout(); }
      catch (err) { al.className = "alert err show"; al.textContent = friendlyError(err); ok.disabled = false; ok.textContent = "Sair de todos"; }
    });
  }
  paint();
  fillForm();

  // Botão da câmera na foto → menu com as opções
  const menu = $("photo-menu");
  const badge = $("btn-photo");
  const setMenu = (open) => {
    menu.hidden = !open;
    badge.setAttribute("aria-expanded", open);
    if (open) menu.querySelector("button:not([hidden])").focus();
  };
  badge.addEventListener("click", (e) => { e.stopPropagation(); setMenu(menu.hidden); });
  document.addEventListener("click", (e) => { if (!menu.hidden && !menu.contains(e.target)) setMenu(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { setMenu(false); badge.focus(); } });
  const pick = (fn) => () => { setMenu(false); fn(); };
  $("btn-camera").addEventListener("click", pick(openCamera));
  $("btn-upload").addEventListener("click", pick(() => $("file-upload").click()));
  $("btn-remove").addEventListener("click", pick(removePhoto));
  ["file-camera", "file-upload"].forEach((id) =>
    $(id).addEventListener("change", (e) => {
      const f = e.target.files?.[0];
      e.target.value = "";
      if (!f) return;
      if (f.size > 15 * 1024 * 1024) return toast("Imagem muito grande (máx. 15 MB).");
      savePhoto(f);
    })
  );
  $("cam-cancel").addEventListener("click", closeCamera);
  $("cam").addEventListener("close", closeCamera);
  $("cam-shot").addEventListener("click", async () => {
    const v = $("cam-video");
    if (!stream || !v.videoWidth) return;
    const shot = await toSquareJpeg(v);
    closeCamera();
    savePhoto(shot);
  });

  $("f-phone").addEventListener("input", (e) => (e.target.value = maskPhone(e.target.value)));
  $("f-birth").max = new Date().toISOString().slice(0, 10);

  $("f-profile").addEventListener("submit", async (e) => {
    e.preventDefault();
    const nome = $("f-name").value.trim();
    const data_nascimento = $("f-birth").value;
    const telefone = $("f-phone").value.trim() || null;
    if (nome.length < 3) return say("Digite seu nome completo.");
    if (!data_nascimento) return say("Informe a data de nascimento.");
    if (telefone && telefone.replace(/\D/g, "").length < 10) return say("Telefone incompleto. Use DDD + número.");

    const btn = e.target.querySelector("button[type=submit]");
    btn.disabled = true;
    try {
      const changes = { nome, data_nascimento, telefone };
      await atualizarPerfil(p, changes);
      p = { ...p, ...changes };
      paint();
      say("Cadastro atualizado!", "ok");
    } catch (err) {
      say(friendlyError(err));
    }
    btn.disabled = false;
  });
}
