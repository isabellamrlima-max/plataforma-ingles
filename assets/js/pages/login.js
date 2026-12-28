import { convidarInstalacao } from "../lib/instalar.js";
import { DEMO, HOME, getProfile, store, friendlyError, registerSW, destinoDepoisLogin } from "../lib/core.js";
import { fb, etapa } from "../lib/firebase.js";
import { verificarConvite, criarConta } from "../lib/convites-api.js";

// título vem do index.html (página inicial do curso)
registerSW();

const $ = (id) => document.getElementById(id);
const views = [...document.querySelectorAll(".view")];
let checked = null; // { email, nascimento } após o passo 1

function show(id) {
  views.forEach((v) => (v.hidden = v.id !== id));
  document.querySelectorAll(".alert").forEach((a) => a.classList.remove("show"));
  const caixa = $("entrar"); // página inicial: a caixa de login fica no meio da apresentação
  if (caixa && caixa.getBoundingClientRect().top < 0) caixa.scrollIntoView({ behavior: "smooth", block: "start" });
  else if (!caixa) scrollTo({ top: 0, behavior: "smooth" });
  const first = $(id).querySelector("input:not([readonly])");
  if (first && matchMedia("(min-width: 760px)").matches) first.focus();
}

function alertMsg(id, msg, kind = "err") {
  const el = $(id);
  el.className = `alert ${kind} show`;
  el.textContent = msg;
}

function busy(form, on, label) {
  const btn = form.querySelector("button[type=submit]");
  if (on) {
    btn.dataset.label = btn.textContent;
    btn.disabled = true;
    btn.innerHTML = `<span class="spin"></span>${label || "Aguarde..."}`;
  } else {
    btn.disabled = false;
    btn.textContent = btn.dataset.label;
  }
}

const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);

// Botão "Entrar" do topo: leva até a caixa de login e já deixa pronto para digitar
$("btn-entrar")?.addEventListener("click", (e) => {
  e.preventDefault();
  show("v-login");
  $("entrar").scrollIntoView({ behavior: "smooth", block: "center" });
  setTimeout(() => $("l-email").focus({ preventScroll: true }), 450);
});

// Navegação entre telas
document.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => show(b.dataset.go)));

// Link do convite (WhatsApp): abre direto em "Primeiro acesso"
if (location.hash === "#primeiro-acesso") {
  show("v-check");
  $("entrar")?.scrollIntoView({ block: "center" });
}

// Mostrar / ocultar senha
document.querySelectorAll("[data-peek]").forEach((b) =>
  b.addEventListener("click", () => {
    const inp = $(b.dataset.peek);
    inp.type = inp.type === "password" ? "text" : "password";
    b.setAttribute("aria-label", inp.type === "password" ? "Mostrar senha" : "Ocultar senha");
  })
);

// Limita a data de nascimento a hoje
$("c-birth").max = new Date().toISOString().slice(0, 10);

// Se já está logado, vai direto para a área certa
getProfile().then((p) => { if (p) location.replace(destinoDepoisLogin(p.papel)); });

// ---------- Modo demonstração ----------
if (DEMO) {
  $("demo-box").hidden = false;
  document.querySelectorAll("[data-demo]").forEach((b) =>
    b.addEventListener("click", () => {
      store.set("demo_papel", b.dataset.demo);
      location.href = HOME[b.dataset.demo];
    })
  );
}

// ---------- 1. Entrar ----------
$("f-login").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("l-email").value.trim().toLowerCase();
  const password = $("l-pass").value;
  if (!validEmail(email) || !password) return alertMsg("a-login", "Preencha e-mail e senha.");

  if (DEMO) {
    store.set("demo_papel", email.startsWith("prof") ? "professora" : "aluno");
    return location.replace(HOME[store.get("demo_papel")]);
  }

  busy(e.target, true, "Entrando...");
  try {
    // sem resposta em 25 s: avisa em vez de ficar "Entrando..." para sempre
    let passo = "conexao";
    const limite = (pr) => Promise.race([pr, new Promise((_, rej) => setTimeout(() => rej(Object.assign(new Error("sem-resposta"), { code: "sem-resposta", passo })), 25000))]);
    const { auth, A } = await limite(fb());
    passo = "login";
    await limite(A.signInWithEmailAndPassword(auth, email, password));
    passo = "perfil";
    const p = await limite(getProfile());
    if (!p) { await (await fb()).auth.signOut(); throw new Error("Perfil não encontrado."); }
    location.replace(destinoDepoisLogin(p.papel));
  } catch (err) {
    alertMsg("a-login", err.message === "Perfil não encontrado." ? "Sua conta não tem perfil. Fale com a professora."
      : err.code === "sem-resposta" ? `O servidor não respondeu. Feche o navegador por completo (deslize para cima) e abra de novo. (passo: ${err.passo === "conexao" ? "conexao-" + etapa : err.passo})`
      : `${friendlyError(err)}${err?.code ? ` (${err.code})` : ""}`);
    busy(e.target, false);
  }
});

// ---------- 2. Primeiro acesso: conferir pré-cadastro ----------
$("f-check").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("c-email").value.trim().toLowerCase();
  const nascimento = $("c-birth").value; // AAAA-MM-DD
  if (!validEmail(email)) return alertMsg("a-check", "Digite um e-mail válido.");
  if (!nascimento) return alertMsg("a-check", "Informe sua data de nascimento.");

  busy(e.target, true, "Conferindo...");
  try {
    const status = await verificarConvite(email, nascimento);
    if (status === "nao_encontrado") {
      alertMsg("a-check", "Não encontramos um convite com esses dados. Confira o e-mail e a data, ou fale com a professora.");
    } else if (status === "ja_cadastrado") {
      alertMsg("a-check", "Este convite já foi usado. Volte e entre com seu e-mail e senha.");
    } else {
      checked = { email, nascimento, professora: status === "ok_professora" };
      $("s-email").value = email;
      show("v-signup");
    }
  } catch (err) {
    alertMsg("a-check", friendlyError(err));
  }
  busy(e.target, false);
});

// Máscara simples de celular
$("s-phone").addEventListener("input", (e) => {
  const d = e.target.value.replace(/\D/g, "").slice(0, 11);
  e.target.value = d.length > 6 ? `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
    : d.length > 2 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : d;
});

// ---------- 3. Primeiro acesso: criar conta ----------
// @ sugerido pelo nome (Nome + Sobrenome), até a pessoa mexer nele
let userMexido = false;
const sugerirUsuario = (nome) => {
  const ps = nome.trim().split(/\s+/).filter(Boolean).map((w) => w.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]/g, ""));
  const cap = (w) => (w ? w[0].toUpperCase() + w.slice(1).toLowerCase() : "");
  if (checked?.professora) return ("Teacher" + cap(ps[0])).slice(0, 20);
  return (cap(ps[0]) + (ps.length > 1 ? cap(ps.at(-1)) : "")).slice(0, 20);
};
$("s-name").addEventListener("input", () => { if (!userMexido) $("s-user").value = sugerirUsuario($("s-name").value); });
$("s-user").addEventListener("input", (e) => {
  userMexido = true;
  const limpo = e.target.value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^A-Za-z0-9]/g, "").slice(0, 20);
  if (limpo !== e.target.value) e.target.value = limpo;
});
$("f-signup").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!checked) return show("v-check");
  const nome = $("s-name").value.trim();
  const usuario = $("s-user").value.trim().replace(/^@/, "");
  const telefone = $("s-phone").value.trim();
  const pass = $("s-pass").value;
  if (nome.length < 3) return alertMsg("a-signup", "Digite seu nome completo.");
  if (!/^[A-Za-z0-9]{3,20}$/.test(usuario)) return alertMsg("a-signup", "Escolha seu @: só letras e números, sem espaço nem acento (3 a 20).");
  if (pass.length < 8) return alertMsg("a-signup", "A senha precisa ter pelo menos 8 caracteres.");
  if (pass !== $("s-pass2").value) return alertMsg("a-signup", "As senhas não são iguais.");

  if (DEMO) {
    store.set("demo_papel", "aluno");
    return location.replace(HOME.aluno);
  }

  busy(e.target, true, "Criando conta...");
  try {
    // O banco confere o convite de novo antes de criar o perfil (regras do Firestore)
    const papel = await criarConta({ email: checked.email, nascimento: checked.nascimento, nome, usuario, telefone, senha: pass });
    return location.replace(HOME[papel] || "index.html");
  } catch (err) {
    alertMsg("a-signup", friendlyError(err));
  }
  busy(e.target, false);
});

// ---------- 4. Esqueci a senha ----------
$("f-forgot").addEventListener("submit", async (e) => {
  e.preventDefault();
  const email = $("r-email").value.trim().toLowerCase();
  if (!validEmail(email)) return alertMsg("a-forgot", "Digite um e-mail válido.");
  busy(e.target, true, "Enviando...");
  try {
    if (!DEMO) {
      const { auth, A } = await fb();
      try {
        await A.sendPasswordResetEmail(auth, email, { url: new URL("index.html", location.href).href });
      } catch (err) {
        // não revela se o e-mail tem cadastro
        if (err?.code !== "auth/user-not-found") throw err;
      }
    }
    alertMsg("a-forgot", "Se este e-mail tiver cadastro, você receberá o link em instantes.", "ok");
  } catch (err) {
    alertMsg("a-forgot", friendlyError(err));
  }
  busy(e.target, false);
});

// Convite para instalar como app (iPhone: passo a passo; Android: botão)
convidarInstalacao();
