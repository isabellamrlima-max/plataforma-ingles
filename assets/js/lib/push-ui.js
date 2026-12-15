// ============================================================
// AVISOS NO CELULAR — aluno e teacher ativam uma vez e passam a receber
// os avisos mesmo com o app fechado. Quem envia: as funções do servidor
// (functions/index.js, na hora) e o lembrete diário de pagamento (scripts/lembretes.mjs).
// Os aparelhos ficam em push/<uid>.
// ============================================================
import { VAPID_KEY } from "../config.js";
import { mensageria } from "./firebase.js";
import { toast, friendlyError, store } from "./core.js";

const instalado = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
const iPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent);
const temSuporte = () => "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;

/** Pega o código do aparelho e guarda em push/<uid>. */
async function registrar(p) {
  const m = await mensageria();
  if (!m) throw new Error("Este navegador não recebe notificações.");
  const reg = await navigator.serviceWorker.ready;
  const token = await m.M.getToken(m.messaging, { vapidKey: VAPID_KEY, serviceWorkerRegistration: reg });
  if (!token) throw new Error("Não foi possível ativar os avisos.");
  const { fs, F } = m;
  await F.setDoc(F.doc(fs, "push", p.id), {
    tokens: F.arrayUnion(token), aparelho: navigator.userAgent.slice(0, 180), atualizado_em: F.serverTimestamp(),
  }, { merge: true });
  store.set("ispeak_push_token", token);
  return token;
}

/** Na home do aluno: renova o código se já permitiu; senão mostra o cartão para ativar. */
export async function oferecerAvisos(p) {
  if (!VAPID_KEY || !temSuporte() || !p) return;
  if (Notification.permission === "granted") {
    // renova em silêncio (o código pode mudar)
    registrar(p).catch(() => {});
    return;
  }
  if (Notification.permission === "denied") return;
  const ate = Number(store.get("ispeak_push_depois") || 0);
  if (Date.now() < ate) return;
  const alvo = document.querySelector(".greet") || document.querySelector("main");
  if (!alvo || document.getElementById("avisos-card")) return;
  const card = document.createElement("div");
  card.className = "avisos-card";
  card.id = "avisos-card";
  const precisaInstalar = iPhone() && !instalado();
  card.innerHTML = `
    <span class="avisos-ico" aria-hidden="true">🔔</span>
    <div class="avisos-txt">
      <b>Receba os avisos no celular</b>
      <span>${precisaInstalar
        ? "No iPhone, primeiro instale o app: no Safari toque em Compartilhar → “Adicionar à Tela de Início”. Depois abra pelo ícone e ative aqui."
        : p.papel === "professora"
          ? "Comentários, marcações e reações nas Tips chegam na hora, mesmo com o app fechado."
          : "Homework novo, Board, correção, Tips e comentários chegam na hora, mesmo com o app fechado."}</span>
    </div>
    <div class="avisos-acoes">
      ${precisaInstalar ? "" : `<button class="btn btn-primary" type="button" id="avisos-sim">Ativar avisos</button>`}
      <button class="avisos-depois" type="button" id="avisos-nao">Agora não</button>
    </div>`;
  alvo.after(card);
  card.querySelector("#avisos-nao").onclick = () => { store.set("ispeak_push_depois", String(Date.now() + 7 * 86400000)); card.remove(); };
  card.querySelector("#avisos-sim")?.addEventListener("click", async (e) => {
    e.target.disabled = true;
    try {
      const r = await Notification.requestPermission();
      if (r !== "granted") { toast("Sem permissão, os avisos não chegam. Dá para mudar nos ajustes do celular."); card.remove(); return; }
      await registrar(p);
      card.remove();
      toast("Avisos ativados 🔔");
    } catch (err) { toast(friendlyError(err)); e.target.disabled = false; }
  });
}
