// ============================================================
// FIREBASE — conexão única com o banco (Firestore) e o login (Auth).
// Todas as outras partes do site usam o Firebase só por aqui.
// ============================================================
import { FIREBASE_CONFIG } from "../config.js";

const SDK = "https://www.gstatic.com/firebasejs/11.10.0";

/** true quando config.js ainda não foi preenchido (site em modo demonstração). */
export const DEMO = !FIREBASE_CONFIG?.apiKey || !FIREBASE_CONFIG?.projectId;

let ready = null;

/** Em que passo da conexão estamos (aparece na mensagem de erro, para diagnóstico). */
export let etapa = "sdk";

/** Testa se o IndexedDB abre em até 3 s (no iOS ele às vezes trava sem erro). */
function idbFunciona() {
  return new Promise((resolve) => {
    let feito = false;
    const fim = (ok) => { if (!feito) { feito = true; resolve(ok); } };
    setTimeout(() => fim(false), 3000);
    try {
      const req = indexedDB.open("ispeak-teste", 1);
      req.onsuccess = () => { try { req.result.close(); } catch {} fim(true); };
      req.onerror = () => fim(false);
      req.onblocked = () => fim(false);
    } catch { fim(false); }
  });
}

/** Carrega o Firebase uma única vez e devolve { auth, fs, A (auth), F (firestore) }. */
export function fb() {
  if (DEMO) return Promise.resolve(null);
  if (!ready) {
    ready = (async () => {
      const [{ initializeApp }, A, F] = await Promise.all([
        import(`${SDK}/firebase-app.js`),
        import(`${SDK}/firebase-auth.js`),
        import(`${SDK}/firebase-firestore.js`),
      ]);
      etapa = "app";
      const app = initializeApp(FIREBASE_CONFIG);
      // No iPhone o armazenamento interno (IndexedDB) às vezes trava e o login
      // fica esperando para sempre. Testa antes; se não responder, guarda o
      // login no armazenamento simples do navegador.
      const idbOk = await idbFunciona();
      const auth = A.initializeAuth(app, {
        persistence: idbOk ? [A.indexedDBLocalPersistence, A.browserLocalPersistence] : [A.browserLocalPersistence, A.inMemoryPersistence],
        popupRedirectResolver: undefined,
      });
      etapa = "sessao";
      auth.languageCode = "pt-BR"; // e-mails do Firebase em português
      const fs = F.getFirestore(app);

      // Testes locais: ?emulador=1 liga o site ao simulador do Firebase
      if (/[?&]emulador=1/.test(location.search) || sessionStorage.getItem("emulador") === "1") {
        sessionStorage.setItem("emulador", "1");
        A.connectAuthEmulator(auth, "http://127.0.0.1:9099", { disableWarnings: true });
        F.connectFirestoreEmulator(fs, "127.0.0.1", 8080);
      }
      await Promise.race([auth.authStateReady(), new Promise((r) => setTimeout(r, 8000))]);
      etapa = "pronto";
      return { app, auth, fs, A, F };
    })();
  }
  return ready;
}

/** Chama uma função do servidor (Cloud Functions, região de São Paulo). */
export async function chamarFuncao(nome, dados = {}, timeout = 30000) {
  const base = await fb();
  if (!base) throw new Error("Indisponível no modo demonstração.");
  const Fn = await import(`${SDK}/firebase-functions.js`);
  const r = await Fn.httpsCallable(Fn.getFunctions(base.app, "southamerica-east1"), nome, { timeout })(dados);
  return r.data;
}

/** Mensagens no celular (Firebase Cloud Messaging). null quando o navegador não aceita. */
export async function mensageria() {
  const base = await fb();
  if (!base) return null;
  const M = await import(`${SDK}/firebase-messaging.js`);
  if (!(await M.isSupported().catch(() => false))) return null;
  return { ...base, M, messaging: M.getMessaging(base.app) };
}

/** Converte datas do Firestore em texto ISO (o resto do site usa texto). */
export function iso(v) {
  if (!v) return null;
  if (typeof v === "string") return v;
  if (typeof v.toDate === "function") return v.toDate().toISOString();
  if (v instanceof Date) return v.toISOString();
  return null;
}

/** Chave do convite: código gerado a partir do e-mail + data de nascimento.
 *  Só quem sabe os dois consegue encontrar o convite. */
export async function chaveConvite(email, nascimento) {
  const txt = `${String(email).trim().toLowerCase()}|${nascimento}`;
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(txt));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Reduz uma imagem e devolve como texto (data URL JPEG) para guardar no Firestore. */
export async function imagemParaTexto(source, { max = 900, quadrado = false, qualidade = 0.8, espelhar = false } = {}) {
  let img = source;
  let url = null;
  if (source instanceof Blob) {
    url = URL.createObjectURL(source);
    img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("formato")); i.src = url; });
  }
  try {
    const w = img.videoWidth || img.naturalWidth || img.width;
    const h = img.videoHeight || img.naturalHeight || img.height;
    const c = document.createElement("canvas");
    const ctx = c.getContext("2d");
    if (quadrado) {
      const side = Math.min(w, h);
      c.width = c.height = Math.min(max, side);
      if (espelhar) { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
      ctx.drawImage(img, (w - side) / 2, (h - side) / 2, side, side, 0, 0, c.width, c.height);
    } else {
      const s = Math.min(1, max / Math.max(w, h));
      c.width = Math.round(w * s);
      c.height = Math.round(h * s);
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
    }
    return c.toDataURL("image/jpeg", qualidade);
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}
