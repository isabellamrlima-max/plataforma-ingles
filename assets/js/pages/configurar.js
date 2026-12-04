import { DEMO, friendlyError, setTitle } from "../lib/core.js";
import { configurarProfessora } from "../lib/convites-api.js";

setTitle("Configuração inicial");
const $ = (id) => document.getElementById(id);
const say = (msg, kind = "err") => { const a = $("a-setup"); a.className = `alert ${kind} show`; a.textContent = msg; };
$("p-birth").max = new Date().toISOString().slice(0, 10);

if (DEMO) say("Preencha primeiro o arquivo assets/js/config.js com os dados do Firebase.", "info");

$("f-setup").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (DEMO) return say("Preencha primeiro o arquivo assets/js/config.js com os dados do Firebase.", "info");
  const email = $("p-email").value.trim().toLowerCase();
  const nascimento = $("p-birth").value;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return say("Digite um e-mail válido.");
  if (!nascimento) return say("Informe a data de nascimento.");
  const btn = e.target.querySelector("button[type=submit]");
  btn.disabled = true;
  try {
    const r = await configurarProfessora(email, nascimento);
    if (r === "ja_configurado") say("A professora já foi cadastrada antes. Use a página de login.", "info");
    else { say("Pronto! Agora vá ao login → Primeiro acesso com esse e-mail e data.", "ok"); e.target.reset(); }
  } catch (err) {
    say(friendlyError(err));
  }
  btn.disabled = false;
});
