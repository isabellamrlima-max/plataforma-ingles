// ============================================================
// ÁUDIOS E VÍDEOS DO LISTENING — a teacher escolhe o arquivo no app; ele fica guardado no banco
// em partes (cada documento tem limite de ~1 MB) e vira a referência "aud:<id>" ou "vid:<id>".
// No aparelho de quem ouve, fica guardado depois da primeira vez.
// ============================================================
import { fb } from "./firebase.js";
import { DEMO } from "./core.js";
import { ehVideo } from "./questoes.js";

const PARTE = 525_000;             // bytes por documento (viram 700 mil caracteres em base64)
const MAX = 12 * 1024 * 1024;      // 12 MB (um Listening de alguns minutos tem 1–3 MB)
const MAX_VIDEO = 15 * 1024 * 1024; // 15 MB = 30 partes, o limite das regras do banco
const CACHE = "ispeak-audios";
const urls = new Map();            // id → blob: URL já pronta nesta página

const paraBase64 = (b) => { let s = ""; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); };
const deBase64 = (t) => { const s = atob(t); const b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
const idDe = (refTxt) => String(refTxt || "").replace(/^(aud|vid):/, "");
const enderecoGuardado = (id) => `${location.origin}/__audios/${encodeURIComponent(id)}`; // o sw.js responde a partir do que está no aparelho

/** O arquivo escolhido é vídeo? */
export const arquivoVideo = (f) => /^video\//.test(f?.type || "") || (!/^audio\//.test(f?.type || "") && /\.(mp4|m4v|mov|webm)$/i.test(f?.name || ""));

/** Duração do áudio ou vídeo em segundos, lida pelo navegador (0 = não deu para ler; -1 = o navegador não abre o arquivo). */
export function duracao(file) {
  return new Promise((ok) => {
    const a = document.createElement(arquivoVideo(file) ? "video" : "audio"); const u = URL.createObjectURL(file);
    const fim = (v) => { clearTimeout(t); ok(v); URL.revokeObjectURL(u); };
    const t = setTimeout(() => fim(0), 8000);
    a.preload = "metadata"; a.muted = true;
    a.onloadedmetadata = () => fim(Number.isFinite(a.duration) ? Math.round(a.duration) : 0);
    a.onerror = () => fim(-1);
    a.src = u;
  });
}

/** Vídeo em HEVC (padrão do iPhone) não abre em muitos celulares Android e computadores. */
function ehHevc(b) {
  for (let i = 0; i < b.length - 24; i++) {
    if (b[i] !== 0x73 || b[i + 1] !== 0x74 || b[i + 2] !== 0x73 || b[i + 3] !== 0x64) continue; // "stsd"
    if (/hvc1|hev1|dvh1/.test(String.fromCharCode(...b.subarray(i + 4, i + 24)))) return true;
  }
  return false;
}

/** Confere o arquivo antes de enviar. Devolve a duração; se não servir, lança o erro com a explicação. */
export async function conferirMidia(file) {
  const video = arquivoVideo(file);
  if (!file || (!video && !/^audio\//.test(file.type || "") && !/\.(mp3|m4a|wav|ogg|aac)$/i.test(file.name))) throw new Error("Escolha um áudio (MP3) ou um vídeo (MP4).");
  if (video && file.size > MAX_VIDEO) throw new Error(`O vídeo tem ${Math.ceil(file.size / 1048576)} MB e o limite é 15 MB. Exporte em 720p e tente de novo.`);
  if (!video && file.size > MAX) throw new Error("O áudio passa de 12 MB. Exporte em MP3 (128 kbps basta).");
  const s = await duracao(file);
  if (video && (s < 0 || ehHevc(new Uint8Array(await file.arrayBuffer())))) throw new Error("Este vídeo não abre em todos os aparelhos. Exporte em MP4 (H.264) e tente de novo.");
  return Math.max(0, s);
}

/** O id vem do próprio conteúdo: o mesmo arquivo, enviado de novo ou em outro homework, é sempre o mesmo áudio no banco. */
const idDoConteudo = async (b) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].slice(0, 16).map((x) => x.toString(16).padStart(2, "0")).join("");

/** Teacher: guarda o áudio ou vídeo e devolve "aud:<id>" ou "vid:<id>". Se ele já está guardado, só aproveita. */
export async function enviarMidia(file, { aoProgresso } = {}) {
  const dur = await conferirMidia(file), video = arquivoVideo(file);
  if (DEMO) return URL.createObjectURL(file) + (video ? "#video.mp4" : "");
  const b = new Uint8Array(await file.arrayBuffer());
  const n = Math.ceil(b.length / PARTE);
  const { fs, F } = await fb();
  const ref = F.doc(fs, "audios", await idDoConteudo(b)), pronto = `${video ? "vid" : "aud"}:${ref.id}`;
  if ((await F.getDoc(ref)).exists()) { aoProgresso?.(n, n); if (!urls.has(ref.id)) urls.set(ref.id, URL.createObjectURL(file)); return pronto; }
  const parte = (i) => F.doc(fs, "audios", ref.id, "partes", String(i));
  let feitas = 0;
  try {
    for (; feitas < n; feitas++) {
      aoProgresso?.(feitas, n);
      const d = { d: paraBase64(b.subarray(feitas * PARTE, (feitas + 1) * PARTE)) };
      // pedaço que sobrou de um envio interrompido (página fechada no meio): as regras não deixam regravar, então troca
      await F.setDoc(parte(feitas), d).catch(async () => { await F.deleteDoc(parte(feitas)); await F.setDoc(parte(feitas), d); });
    }
    aoProgresso?.(n, n);
    // o documento principal vem por último: só existe quando todas as partes já estão lá
    await F.setDoc(ref, { nome: String(file.name || (video ? "video.mp4" : "audio.mp3")).slice(0, 120), tipo: video ? (/webm/.test(file.type) ? "video/webm" : "video/mp4") : file.type || "audio/mpeg", tamanho: file.size, partes: n, duracao: dur, criado_em: F.serverTimestamp() });
  } catch (err) {
    for (let i = 0; i < feitas; i++) F.deleteDoc(parte(i)).catch(() => {}); // parou no meio: não deixa pedaços soltos no banco
    throw err;
  }
  urls.set(ref.id, URL.createObjectURL(file));
  return pronto;
}

/** Endereço tocável de um áudio ou vídeo guardado. aoProgresso(partes que chegaram, total). */
export async function urlDaMidia(refTxt, aoProgresso) {
  const id = idDe(refTxt);
  if (!id) return "";
  if (urls.has(id)) return urls.get(id);
  try {
    const r = await (await caches.open(CACHE)).match(enderecoGuardado(id));
    if (r) { const u = URL.createObjectURL(await r.blob()); urls.set(id, u); return u; }
  } catch {}
  const { fs, F } = await fb();
  const meta = await F.getDoc(F.doc(fs, "audios", id));
  if (!meta.exists()) throw new Error("Arquivo não encontrado.");
  const { partes, tipo } = meta.data();
  let chegaram = 0;
  const pedacos = await Promise.all(Array.from({ length: partes }, async (_, i) => {
    const d = (await F.getDoc(F.doc(fs, "audios", id, "partes", String(i)))).data()?.d;
    if (!d) throw new Error("Arquivo incompleto.");
    aoProgresso?.(++chegaram, partes);
    return deBase64(d);
  }));
  const blob = new Blob(pedacos, { type: tipo || "audio/mpeg" });
  try { await (await caches.open(CACHE)).put(enderecoGuardado(id), new Response(blob, { headers: { "content-type": blob.type } })); } catch {}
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
/** Plano B do vídeo: o mesmo arquivo, servido pelo sw.js em pedaços (como um site de vídeo faz). */
async function videoGuardado(id) {
  if (!navigator.serviceWorker?.controller || !(await (await caches.open(CACHE)).match(enderecoGuardado(id)))) throw new Error("sem cópia");
  return enderecoGuardado(id);
}

/** Liga os players da página que apontam para arquivos guardados (<audio|video data-aud="aud:… | vid:…">). */
export function prepararAudios(root = document) {
  root.querySelectorAll("audio[data-aud]:not([src]), video[data-aud]:not([src])").forEach((a) => {
    const box = a.closest(".q-audio, .q-video"), video = ehVideo(a.dataset.aud), carga = box?.querySelector(".qv-carga");
    if (video) box?.classList.add("carregando");
    const pronto = () => { box?.classList.remove("carregando"); if (a.videoWidth) a.parentElement.style.aspectRatio = `${a.videoWidth} / ${a.videoHeight}`; // vídeo em pé também cabe
      if (a.dataset.tocar) { delete a.dataset.tocar; a.play().catch(() => {}); } };
    const erro = () => {
      box?.classList.remove("carregando"); if (video) box?.classList.add("com-erro");
      if (!box?.querySelector(".q-audio-erro")) box?.insertAdjacentHTML("beforeend", `<small class="q-audio-erro">Não foi possível carregar o ${video ? "vídeo" : "áudio"}. Feche e abra o homework de novo.</small>`);
    };
    let tentouPlanoB = false;
    a.addEventListener("error", async () => {
      if (tentouPlanoB || DEMO) return erro();
      tentouPlanoB = true;
      try { a.src = await (video ? videoGuardado : dataUrlDoAudio)(idDe(a.dataset.aud)); a.load(); } catch { erro(); }
    });
    a.addEventListener("loadedmetadata", pronto, { once: true });
    urlDaMidia(a.dataset.aud, (i, n) => { if (carga) carga.textContent = `Carregando o vídeo… ${Math.round((i / n) * 100)}%`; })
      .then((u) => { a.src = video ? `${u}#t=0.1` : u; a.load(); }).catch(erro); // #t: mostra a primeira cena (no iPhone ficaria preto)
  });
}
