// ============================================================
// MATERIAIS — PDFs viram atividades web.
// O PDF só é usado no momento do cadastro, no navegador da professora:
// cada página vira uma imagem leve (sem as anotações do PDF) e as lacunas
// "_____" viram campos de resposta. O PDF não é guardado em lugar nenhum.
//
// materiais/<id>:                 { titulo, nivel, paginas, capa, criado_em, atualizado_em }
// materiais/<id>/paginas/<pNNN>: { n, img, w, h, campos: [{id,x,y,w,h}], links: [{x,y,w,h,url}] }
// Coordenadas dos campos e links são frações (0–1) da página: valem em qualquer tela.
// ============================================================
import { DEMO, store } from "./core.js";
import { fb, iso } from "./firebase.js";

const LARGURA = 1600;          // largura da imagem de cada página (px)
const LIMITE_IMG = 850_000;    // cabe com folga no limite de 1 MB por documento do Firestore
const pid = (n) => `p${String(n).padStart(3, "0")}`;
const uid = () => Math.random().toString(36).slice(2, 9);

// ---------- Modo demonstração ----------
const KEY = "demo_materiais_v1";
const demoList = () => { try { return JSON.parse(store.get(KEY)) || []; } catch { return []; } };
const demoSave = (l) => store.set(KEY, JSON.stringify(l));

// ---------- Conversão (só no navegador da professora) ----------
let _pdfjs = null;
async function pdfjs() {
  if (_pdfjs) return _pdfjs;
  const base = new URL("../vendor/pdfjs/", import.meta.url);
  _pdfjs = await import(new URL("pdf.min.mjs", base).href);
  _pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdf.worker.min.mjs", base).href;
  return _pdfjs;
}

function tituloDoArquivo(nome) {
  return String(nome || "Material").replace(/\.pdf$/i, "").replace(/^ESL[_ ]Brains[_ -]*-?[_ ]*/i, "")
    .replace(/[-_]+\d+([-_]\d+)*$/, "").replace(/[_]+/g, " ").replace(/\s+/g, " ").trim() || "Material";
}

/** Lacunas "____" do texto da página → retângulos (em frações da página). */
function lacunas(textContent, viewport, Util) {
  const campos = [];
  // textos com letras (para saber se a lacuna já vem preenchida, como no gabarito do PDF)
  const palavras = [];
  for (const it of textContent.items) {
    const s = it.str || "";
    if (s.includes("_") || !/[\p{L}\d]/u.test(s)) continue; // só texto solto, sem a própria lacuna
    const [, , , , x, y] = Util.transform(viewport.transform, it.transform);
    const h = Math.hypot(it.transform[2], it.transform[3]) * viewport.scale;
    palavras.push({ x, y, w: it.width * viewport.scale, h });
  }
  const preenchida = (x0, w, yBase, h) => palavras.some((p) => {
    const sobreX = Math.min(x0 + w, p.x + p.w) - Math.max(x0, p.x);
    const sobreY = Math.min(yBase, p.y) - Math.max(yBase - h, p.y - p.h);
    return sobreX > w * 0.3 && sobreY > h * 0.3;
  });
  for (const it of textContent.items) {
    const s = it.str || "";
    if (!/_{3,}/.test(s)) continue;
    const [, , , , x, y] = Util.transform(viewport.transform, it.transform);
    const altura = Math.hypot(it.transform[2], it.transform[3]) * viewport.scale;
    const larguraTotal = it.width * viewport.scale;
    const re = /_{3,}/g;
    let m;
    while ((m = re.exec(s))) {
      const x0 = x + larguraTotal * (m.index / s.length);
      const w = larguraTotal * (m[0].length / s.length);
      const h = Math.max(altura * 1.5, 18);
      if (preenchida(x0, w, y, altura)) continue; // resposta já impressa: não vira campo
      campos.push({ id: uid(), x: x0 / viewport.width, y: (y - h * 0.82) / viewport.height, w: w / viewport.width, h: h / viewport.height });
    }
  }
  return campos;
}

/** Links (ex.: vídeo do YouTube do listening) → botões na página. */
async function linksDaPagina(page, viewport) {
  const out = [];
  for (const a of await page.getAnnotations()) {
    if (a.subtype !== "Link" || !a.url) continue;
    const [x1, y1, x2, y2] = viewport.convertToViewportRectangle(a.rect);
    out.push({ x: Math.min(x1, x2) / viewport.width, y: Math.min(y1, y2) / viewport.height,
      w: Math.abs(x2 - x1) / viewport.width, h: Math.abs(y2 - y1) / viewport.height, url: a.url });
  }
  return out;
}

async function desenhar(page, largura, Lib) {
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: largura / base.width });
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  // sem as anotações do PDF: a página sai limpa, sem o que foi preenchido
  await page.render({ canvasContext: ctx, viewport, annotationMode: Lib.AnnotationMode.DISABLE }).promise;
  return { canvas, viewport };
}

/**
 * Converte o PDF (File) em material: páginas limpas + campos detectados.
 * aoProgresso(atual, total) acompanha página a página.
 */
export async function converterPdf(file, { aoProgresso } = {}) {
  const Lib = await pdfjs();
  const doc = await Lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const meta = await doc.getMetadata().catch(() => null);
  const paginas = [];
  let capa = "";
  for (let n = 1; n <= doc.numPages; n++) {
    aoProgresso?.(n, doc.numPages);
    const page = await doc.getPage(n);
    const { canvas, viewport } = await desenhar(page, LARGURA, Lib);
    let q = 0.82, img = canvas.toDataURL("image/jpeg", q);
    while (img.length > LIMITE_IMG && q > 0.4) { q -= 0.1; img = canvas.toDataURL("image/jpeg", q); }
    const campos = lacunas(await page.getTextContent(), viewport, Lib.Util);
    const links = await linksDaPagina(page, viewport);
    if (n === 1) {
      const c = document.createElement("canvas");
      c.width = 480; c.height = Math.round(480 * canvas.height / canvas.width);
      c.getContext("2d").drawImage(canvas, 0, 0, c.width, c.height);
      capa = c.toDataURL("image/jpeg", 0.75);
    }
    paginas.push({ n, img, w: canvas.width, h: canvas.height, campos, links });
    page.cleanup();
  }
  await doc.destroy();
  const titulo = (meta?.info?.Title && !/^untitled|^microsoft/i.test(meta.info.Title) ? meta.info.Title : tituloDoArquivo(file.name)).trim();
  return { titulo, capa, paginas };
}

// ---------- Banco ----------
const daBase = (d) => {
  const a = d.data();
  return { id: d.id, titulo: a.titulo, nivel: a.nivel || null, paginas: a.paginas || 0, capa: a.capa || "",
    campos: a.campos || 0, criado_em: iso(a.criado_em) || "", atualizado_em: iso(a.atualizado_em) || "" };
};

export async function listarMateriais() {
  if (DEMO) return demoList().map(({ paginasDados, ...m }) => m);
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.collection(fs, "materiais"));
  return snap.docs.map(daBase).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
}

/** Grava o material convertido (página por página, para caber nos limites). */
export async function salvarMaterial({ titulo, nivel = null, capa, paginas }, { aoProgresso } = {}) {
  const total = paginas.reduce((s, p) => s + p.campos.length, 0);
  if (DEMO) {
    const l = demoList();
    const id = "m" + Date.now();
    l.unshift({ id, titulo, nivel, capa, paginas: paginas.length, campos: total, criado_em: new Date().toISOString(), paginasDados: paginas });
    demoSave(l);
    return id;
  }
  const { fs, F } = await fb();
  const ref = F.doc(F.collection(fs, "materiais"));
  // a capa entra por último: material sem capa = cadastro interrompido
  await F.setDoc(ref, { titulo, nivel, paginas: paginas.length, campos: total, capa: "", criado_em: F.serverTimestamp(), atualizado_em: F.serverTimestamp() });
  for (const p of paginas) {
    aoProgresso?.(p.n, paginas.length);
    await F.setDoc(F.doc(fs, "materiais", ref.id, "paginas", pid(p.n)), p);
  }
  await F.updateDoc(ref, { capa });
  return ref.id;
}

export async function carregarMaterial(id) {
  if (DEMO) {
    const m = demoList().find((x) => x.id === id);
    if (!m) throw new Error("Material não encontrado.");
    const { paginasDados, ...meta } = m;
    return { ...meta, paginasDados };
  }
  const { fs, F } = await fb();
  const [d, ps] = await Promise.all([
    F.getDoc(F.doc(fs, "materiais", id)),
    F.getDocs(F.collection(fs, "materiais", id, "paginas")),
  ]);
  if (!d.exists()) throw new Error("Material não encontrado.");
  const paginasDados = ps.docs.map((x) => x.data()).sort((a, b) => a.n - b.n);
  return { ...daBase(d), paginasDados };
}

export async function atualizarMaterial(id, { titulo, nivel }) {
  if (DEMO) { const l = demoList(); const m = l.find((x) => x.id === id); Object.assign(m, { titulo, nivel }); return demoSave(l); }
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "materiais", id), { titulo, nivel: nivel || null, atualizado_em: F.serverTimestamp() });
}

/** Salva os campos ajustados de uma página. */
export async function salvarCampos(id, n, campos, totalCampos) {
  if (DEMO) {
    const l = demoList(); const m = l.find((x) => x.id === id);
    m.paginasDados.find((p) => p.n === n).campos = campos;
    m.campos = m.paginasDados.reduce((s, p) => s + p.campos.length, 0);
    return demoSave(l);
  }
  const { fs, F } = await fb();
  const b = F.writeBatch(fs);
  b.update(F.doc(fs, "materiais", id, "paginas", pid(n)), { campos });
  b.update(F.doc(fs, "materiais", id), { campos: totalCampos, atualizado_em: F.serverTimestamp() });
  await b.commit();
}

export async function excluirMaterial(id) {
  if (DEMO) return demoSave(demoList().filter((x) => x.id !== id));
  const { fs, F } = await fb();
  const ps = await F.getDocs(F.collection(fs, "materiais", id, "paginas"));
  for (const d of ps.docs) await F.deleteDoc(d.ref);
  await F.deleteDoc(F.doc(fs, "materiais", id));
}

export const novoCampoId = uid;
