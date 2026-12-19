// ============================================================
// ROTINA DA PROFESSORA — link da sala (Teams), horário de costume de cada
// aluno e mensagens prontas para o WhatsApp.
//
// config/aulas:     { link_sala }                      (alunos logados leem)
// rotinas/<uid>:    { horarios: [{ dia 1-7 (seg-dom), hora "HH:MM", duracao }] }
// O WhatsApp é "semiautomático": o botão abre o WhatsApp com a mensagem
// pronta e a professora só aperta enviar (sem custo, sem servidor).
// ============================================================
import { DEMO, store } from "./core.js";
import { fb } from "./firebase.js";
import { listarPeriodo, salvarItem, somarDias, segundaDe, hojeTexto, deTexto } from "./agenda-api.js";

const ehLink = (s) => /^https?:\/\//i.test(String(s || "").trim());

// ---------- Link da sala ----------
export async function lerSala() {
  if (DEMO) return store.get("demo_sala") || "";
  const { fs, F } = await fb();
  const d = await F.getDoc(F.doc(fs, "config", "aulas"));
  return d.exists() ? d.data().link_sala || "" : "";
}
export async function salvarSala(link) {
  const l = String(link || "").trim();
  if (l && !ehLink(l)) throw new Error("Cole o link completo da sala (começa com https://).");
  if (DEMO) return store.set("demo_sala", l);
  const { fs, F } = await fb();
  await F.setDoc(F.doc(fs, "config", "aulas"), { link_sala: l, atualizado_em: F.serverTimestamp() });
}
/** Link da aula: o "Local ou link" da própria aula, se for um link; senão a sala padrão. */
export const linkDaAula = (aula, sala) => (ehLink(aula?.local) ? aula.local.trim() : sala || "");

// ---------- Horário de costume ----------
export const DIAS = ["", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];
export async function listarRotinas() {
  if (DEMO) { try { return JSON.parse(store.get("demo_rotinas")) || {}; } catch { return {}; } }
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.collection(fs, "rotinas"));
  return Object.fromEntries(snap.docs.map((d) => [d.id, d.data().horarios || []]));
}
export async function salvarRotina(uid, horarios) {
  const limpo = horarios.filter((h) => h.dia >= 1 && h.dia <= 7 && /^\d\d:\d\d$/.test(h.hora))
    .map((h) => ({ dia: Number(h.dia), hora: h.hora, duracao: Number(h.duracao) || 60 }));
  if (DEMO) { const r = await listarRotinas(); r[uid] = limpo; return store.set("demo_rotinas", JSON.stringify(r)); }
  const { fs, F } = await fb();
  await F.setDoc(F.doc(fs, "rotinas", uid), { horarios: limpo, atualizado_em: F.serverTimestamp() });
}
/**
 * Cria na agenda as aulas do horário de costume para as próximas `semanas`, a partir de `inicio`.
 * Não duplica: pula se o aluno já tem aula naquele dia e horário. Devolve quantas criou.
 */
export async function agendarPelaRotina(rotinas, { inicio = hojeTexto(), semanas = 4 } = {}) {
  const fim = somarDias(inicio, semanas * 7 - 1);
  const existentes = await listarPeriodo(inicio, fim);
  let n = 0;
  for (const [uid, hs] of Object.entries(rotinas)) {
    for (const h of hs) {
      for (let s = 0; s < semanas + 1; s++) {
        const data = somarDias(segundaDe(inicio), s * 7 + (h.dia - 1));
        if (data < inicio || data > fim) continue;
        if (existentes.some((x) => x.data === data && x.hora === h.hora && x.alunos.includes(uid) && x.status !== "cancelada")) continue;
        await salvarItem({ data, hora: h.hora, duracao: h.duracao, alunos: [uid], local: "", obs: "", status: "agendada" });
        n++;
      }
    }
  }
  return n;
}

// ---------- WhatsApp ----------
/** Só dígitos, com 55 do Brasil quando faltar. Vazio = sem número. */
export function numeroWhats(tel) {
  const d = String(tel || "").replace(/\D/g, "");
  if (d.length < 10) return "";
  return d.length <= 11 ? "55" + d : d;
}
export const linkWhats = (tel, texto) => {
  const n = numeroWhats(tel);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(texto)}` : "";
};
const diaLongo = (data) => {
  const t = deTexto(data).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" });
  return data === hojeTexto() ? `hoje (${t})` : t;
};
// "T052 - Luiz Souza" (código da empresa) → "Luiz"
const primeiro = (nome) => String(nome || "").trim().replace(/^[A-Za-z]{0,3}\d+\s*[-–—:]\s*/, "").split(/\s+/)[0] || "";
const quandoCurto = (data) => (data === hojeTexto() ? "hoje" : deTexto(data).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" }));
// em inglês, para a confirmação: "today" / "tomorrow" / "on Monday (12/21)"; 19:00 → "7 o’clock", 19:30 → "7:30"
const quandoEn = (data) => {
  if (data === hojeTexto()) return "today";
  if (data === somarDias(hojeTexto(), 1)) return "tomorrow";
  const d = deTexto(data);
  return `on ${d.toLocaleDateString("en-US", { weekday: "long" })} (${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")})`;
};
const horaEn = (hora) => {
  const [h, m] = String(hora || "").split(":").map(Number);
  if (!Number.isFinite(h)) return hora;
  const h12 = h % 12 || 12;
  return m ? `${h12}:${String(m).padStart(2, "0")}` : `${h12} o’clock`;
};
export const urlConfirmar = (aulaId) => new URL(`confirmar.html?id=${encodeURIComponent(aulaId)}`, location.href).href;

export const mensagens = {
  agendada: (aluno, aula) => `Olá, ${primeiro(aluno.nome)}! Sua aula de inglês ficou marcada para ${diaLongo(aula.data)}, às ${aula.hora}. Até lá! — Teacher Isabella`,
  confirmar: (aluno, aula) => `Hello, we have a class ${quandoEn(aula.data)} at ${horaEn(aula.hora)}. Click here to confirm: ${urlConfirmar(aula.id)}`,
  link: (aluno, aula, link) => `Hello! See you at ${aula.hora}: ${link}`,
  // aluno sem app: confirma respondendo na própria conversa — sem link e sem nada do ISpeak
  // Board do aluno (a cópia dele), logo antes da aula
  board: (f, link) => `Hello, ${primeiro(f.aluno_nome)}! 👋\nAqui está o Board da nossa aula${f.data ? ` ${quandoCurto(f.data)}${f.hora ? ` às ${f.hora}` : ""}` : ""}: *${f.titulo}*\n${link}\nÉ só abrir e tocar em *Aula ao vivo* para entrarmos na chamada. See you soon! 😊`,
  confirmarWhats: (aluno, aula) => `Hello, ${primeiro(aluno.nome)}! 👋\nTemos aula ${quandoCurto(aula.data)} às ${aula.hora}. Posso confirmar?\nResponda *Sim* ou *Não* 🙂`,


};
