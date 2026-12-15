// ============================================================
// "Link de nova senha": a teacher gera na ficha do aluno e manda pelo
// WhatsApp — não depende do e-mail do Firebase chegar (às vezes cai no spam).
// ============================================================
import { chamarFuncao } from "./firebase.js";
import { toast } from "./core.js";
import { esc, icon } from "./questoes.js";
import { ICONE_WHATS } from "./whats-ui.js";
import { numeroWhats } from "./tip-whats.js";

const ERROS = {
  "functions/permission-denied": "Só a teacher pode gerar o link.",
  "functions/not-found": "Este aluno não tem conta de login no app.",
  "functions/unauthenticated": "Entre no app de novo e tente outra vez.",
  "functions/unavailable": "Sem conexão com o servidor. Tente de novo.",
  "functions/deadline-exceeded": "O servidor demorou. Tente de novo.",
};

let dlg = null;
function montar() {
  if (dlg) return dlg;
  dlg = document.createElement("dialog");
  dlg.className = "sheet whats-dlg senha-dlg";
  dlg.innerHTML = `
    <div class="sheet-head">
      <div><span class="eyebrow">Acesso ao app</span><h2>Link de nova senha</h2></div>
      <button class="icon-x" type="button" data-close aria-label="Fechar">${icon("x")}</button>
    </div>
    <div class="pv-body sd-corpo"></div>`;
  document.body.appendChild(dlg);
  dlg.querySelector("[data-close]").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  return dlg;
}

/** aluno = { id, nome, email, telefone } */
export async function abrirLinkSenha(aluno) {
  const d = montar();
  const corpo = d.querySelector(".sd-corpo");
  corpo.innerHTML = `<p class="hint"><span class="spin"></span> Gerando o link…</p>`;
  d.showModal();
  let r;
  try { r = await chamarFuncao("linkNovaSenha", { uid: aluno.id }); }
  catch (err) {
    corpo.innerHTML = `<p class="alert err show">${esc(ERROS[err?.code] || err?.message || "Não foi possível gerar o link.")}</p>`;
    return;
  }
  const nome = String(aluno.nome || "").split(" ")[0];
  const google = r.provedores.includes("google.com");
  const senha = r.provedores.includes("password");
  const msg = `Oi, ${nome}! 👋\n\nAqui está o link para criar uma nova senha no app ISpeak:\n${r.link}\n\nO link vale por 1 hora. Depois é só entrar com o e-mail ${r.email} e a senha nova.`;
  const num = numeroWhats(aluno.telefone);
  const url = `https://wa.me/${num}?text=${encodeURIComponent(msg)}`;
  corpo.innerHTML = `
    <div class="sd-info">
      <div><span class="lbl">E-mail de login</span><b>${esc(r.email)}</b></div>
      <div><span class="lbl">Último acesso</span><span>${r.ultimoLogin ? esc(new Date(r.ultimoLogin).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })) : "nunca entrou"}</span></div>
    </div>
    ${r.desativado ? `<p class="alert err show">Esta conta está desativada no Firebase: mesmo com senha nova, não entra.</p>` : ""}
    ${google && !senha ? `<p class="alert warn show">${esc(nome)} entra com <b>“Continuar com Google”</b> e não tem senha. Talvez basta usar esse botão no login. Se preferir, o link abaixo cria uma senha também.</p>` : ""}
    <span class="lbl">Mensagem</span>
    <p class="whats-previa">${esc(msg)}</p>
    <div class="tw-grupo">
      <a class="btn-whats" href="${esc(url)}" target="_blank" rel="noopener">${ICONE_WHATS}${num ? `Enviar para ${esc(nome)}` : "Escolher conversa"}</a>
      <button class="act" type="button" data-copiar-link>${icon("copy")}Copiar link</button>
    </div>
    <p class="hint" style="margin-top:12px">O link vale por cerca de 1 hora e só funciona uma vez. Se vencer, gere outro aqui.</p>`;
  corpo.querySelector("[data-copiar-link]").onclick = async () => {
    try { await navigator.clipboard.writeText(r.link); toast("Link copiado."); } catch { toast("Não deu para copiar."); }
  };
}
