// ============================================================
// ÁUDIOS DO LISTENING — a teacher escolhe o MP3 no app; ele fica guardado no banco
// em partes (cada documento tem limite de ~1 MB) e vira a referência "aud:<id>".
// No aparelho de quem ouve, o áudio fica guardado depois da primeira vez.
// ============================================================
import { fb } from "./firebase.js";
import { DEMO } from "./core.js";

const PARTE = 700_000;            // caracteres (base64) por documento
const MAX = 12 * 1024 * 1024;     // 12 MB (um Listening de alguns minutos tem 1–3 MB)
const CACHE = "ispeak-audios";
const urls = new Map();           // id → blob: URL já pronta nesta página

const paraBase64 = (buf) => { let s = ""; const b = new Uint8Array(buf); for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const deBase64 = (t) => { const s = atob(t); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };

/** Duração do áudio (s), lida pelo navegador. */
export function duracao(file) {
  return new Promise((ok) => {
    const a = document.createElement("audio"); const u = URL.createObjectURL(file);
    a.preload = "metadata"; a.src = u;
    a.onloadedmetadata = () => { ok(Math.round(a.duration || 0)); URL.revokeObjectURL(u); };
    a.onerror = () => { ok(0); URL.revokeObjectURL(u); };
  });
}

/** Teacher: guarda o MP3 e devolve "aud:<id>". */
export async function enviarAudio(file, { aoProgresso } = {}) {
  if (!file || !/^audio\//.test(file.type || "audio/mpeg") && !/\.(mp3|m4a|wav|ogg|aac)$/i.test(file.name)) throw new Error("Escolha um arquivo de áudio (MP3).");
  if (file.size > MAX) throw new Error("O áudio passa de 12 MB. Exporte em MP3 (128 kbps basta).");
  if (DEMO) { const u = URL.createObjectURL(file); return u; }
  const b64 = paraBase64(await file.arrayBuffer());
  const n = Math.ceil(b64.length / PARTE);
  const { fs, F } = await fb();
  const ref = F.doc(F.collection(fs, "audios"));
  for (let i = 0; i < n; i++) {
    aoProgresso?.(i + 1, n);
    await F.setDoc(F.doc(fs, "audios", ref.id, "partes", String(i)), { d: b64.slice(i * PARTE, (i + 1) * PARTE) });
  }
  // o documento principal vem por último: só existe quando todas as partes já estão lá
  await F.setDoc(ref, { nome: String(file.name || "audio.mp3").slice(0, 120), tipo: file.type || "audio/mpeg", tamanho: file.size, partes: n, duracao: await duracao(file), criado_em: F.serverTimestamp() });
  urls.set(ref.id, URL.createObjectURL(file));
  return `aud:${ref.id}`;
}

/** Endereço tocável de um áudio guardado ("aud:<id>"). */
export async function urlDoAudio(refTxt) {
  const id = String(refTxt || "").replace(/^aud:/, "");
  if (!id) return "";
  if (urls.has(id)) return urls.get(id);
  const chave = `${location.origin}/__audios/${encodeURIComponent(id)}`;
  try {
    const r = await (await caches.open(CACHE)).match(chave);
    if (r) { const u = URL.createObjectURL(await r.blob()); urls.set(id, u); return u; }
  } catch {}
  const { fs, F } = await fb();
  const meta = await F.getDoc(F.doc(fs, "audios", id));
  if (!meta.exists()) throw new Error("Áudio não encontrado.");
  const { partes, tipo } = meta.data();
  const docs = await Promise.all(Array.from({ length: partes }, (_, i) => F.getDoc(F.doc(fs, "audios", id, "partes", String(i)))));
  const blob = new Blob([deBase64(docs.map((d) => d.data()?.d || "").join(""))], { type: tipo || "audio/mpeg" });
  try { await (await caches.open(CACHE)).put(chave, new Response(blob, { headers: { "content-type": blob.type } })); } catch {}
  const u = URL.createObjectURL(blob); urls.set(id, u);
  return u;
}

/** Áudio guardado como data: URL (plano B para o iPhone, que às vezes não toca blob:). */
async function dataUrlDoAudio(id) {
  const { fs, F } = await fb();
  const meta = await F.getDoc(F.doc(fs, "audios", id));
  const { partes, tipo } = meta.data();
  const docs = await Promise.all(Array.from({ length: partes }, (_, i) => F.getDoc(F.doc(fs, "audios", id, "partes", String(i)))));
  return `data:${tipo || "audio/mpeg"};base64,${docs.map((d) => d.data()?.d || "").join("")}`;
}

/** Liga os players da página que apontam para áudios guardados (<audio data-aud="aud:…">). */
export function prepararAudios(root = document) {
  root.querySelectorAll("audio[data-aud]:not([src])").forEach((a) => {
    const box = a.closest(".q-audio");
    const pronto = () => { box?.classList.remove("carregando"); if (a.dataset.tocar) { delete a.dataset.tocar; a.play().catch(() => {}); } };
    const erro = () => {
      box?.classList.remove("carregando");
      if (!box?.querySelector(".q-audio-erro")) box?.insertAdjacentHTML("beforeend", `<small class="q-audio-erro">Não foi possível carregar o áudio. Feche e abra o homework de novo.</small>`);
    };
    let tentouPlanoB = false;
    a.addEventListener("error", async () => {
      if (tentouPlanoB || DEMO) return erro();
      tentouPlanoB = true;
      try { a.src = await dataUrlDoAudio(String(a.dataset.aud).replace(/^aud:/, "")); a.load(); } catch { erro(); }
    });
    a.addEventListener("loadedmetadata", pronto, { once: true });
    urlDoAudio(a.dataset.aud).then((u) => { a.src = u; a.load(); }).catch(erro);
  });
}
