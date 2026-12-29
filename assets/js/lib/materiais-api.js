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
import { LINK_DOCS } from "../config.js";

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
export async function converterPdf(file, { aoProgresso, largura = LARGURA, qualidade = 0.82 } = {}) {
  const Lib = await pdfjs();
  const doc = await Lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const meta = await doc.getMetadata().catch(() => null);
  const paginas = [];
  let capa = "";
  for (let n = 1; n <= doc.numPages; n++) {
    aoProgresso?.(n, doc.numPages);
    const page = await doc.getPage(n);
    const { canvas, viewport } = await desenhar(page, largura, Lib);
    let q = qualidade, img = canvas.toDataURL("image/jpeg", q);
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

// ---------- PDF já preenchido → o que foi feito nele (para o Board de um aluno) ----------
const hex = (c, padrao) => (c && c.length >= 3 ? "#" + [...c].slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, "0")).join("") : padrao);
const rid = () => Math.random().toString(36).slice(2, 9);
/** Pontos do traço, aceitando os dois formatos do pdf.js ([{x,y}] ou [x0,y0,x1,y1…]). */
function pontosDe(lista) {
  if (!lista) return [];
  if (lista.length && typeof lista[0] === "object" && "x" in lista[0]) return [...lista].map((p) => [p.x, p.y]);
  const r = []; for (let i = 0; i + 1 < lista.length; i += 2) r.push([lista[i], lista[i + 1]]);
  return r;
}
/**
 * Lê as anotações de um PDF preenchido (texto digitado, caneta, marca-texto) e devolve
 * o estado do Board, página por página: { n: { campos, textos, tracos } }.
 * O texto que cai em cima de um campo de resposta vira a resposta daquele campo.
 */
export async function lerPdfPreenchido(file, paginasDados) {
  const Lib = await pdfjs();
  const doc = await Lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
  const porN = Object.fromEntries(paginasDados.map((p) => [p.n, p]));
  const out = {};
  let total = 0;
  for (let n = 1; n <= Math.min(doc.numPages, paginasDados.length); n++) {
    const page = await doc.getPage(n);
    const vp = page.getViewport({ scale: 1 });
    const fr = ([x, y]) => { const [a, b] = vp.convertToViewportPoint(x, y); return [a / vp.width, b / vp.height]; };
    const pg = porN[n];
    const H = Math.round(1000 * pg.h / pg.w);
    const est = { campos: {}, textos: {}, tracos: {} };
    for (const a of await page.getAnnotations()) {
      if (a.subtype === "FreeText") {
        const t = String(a.contentsObj?.str || "").replace(/\r\n?/g, "\n").trim();
        if (!t) continue;
        const [x1, y1] = fr([a.rect[0], a.rect[3]]), [x2, y2] = fr([a.rect[2], a.rect[1]]);
        const box = { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) };
        const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
        const campo = !t.includes("\n") && (pg.campos || []).find((c) => cx >= c.x - 0.01 && cx <= c.x + c.w + 0.01 && cy >= c.y - 0.012 && cy <= c.y + c.h + 0.012);
        if (campo) est.campos[campo.id] = est.campos[campo.id] ? `${est.campos[campo.id]} ${t}` : t;
        else est.textos[rid()] = { x: box.x, y: box.y, t };
        total++;
      } else if (a.subtype === "Ink") {
        for (const linha of a.inkLists || []) {
          const pts = pontosDe(linha).map((p) => { const [x, y] = fr(p); return [x * 1000, y * H]; });
          if (!pts.length) continue;
          let d = `M${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
          for (let i = 1; i < pts.length; i++) d += ` L${pts[i][0].toFixed(1)} ${pts[i][1].toFixed(1)}`;
          if (pts.length === 1) d += ` L${(pts[0][0] + 0.5).toFixed(1)} ${(pts[0][1] + 0.5).toFixed(1)}`;
          est.tracos[rid()] = { tipo: "caneta", cor: hex(a.color, "#c0392b"), d };
          total++;
        }
      } else if (a.subtype === "Highlight") {
        const q = a.quadPoints ? [...a.quadPoints] : [];
        const quads = q.length && typeof q[0] === "object" ? q.map((p) => [p.x, p.y]).flat() : q;
        for (let i = 0; i + 7 < quads.length; i += 8) {
          const pts = [0, 2, 4, 6].map((k) => fr([quads[i + k], quads[i + k + 1]]));
          const xs = pts.map((p) => p[0] * 1000), ys = pts.map((p) => p[1] * H);
          const y = (Math.min(...ys) + Math.max(...ys)) / 2;
          est.tracos[rid()] = { tipo: "marca", cor: hex(a.color, "#ffe14d"), d: `M${Math.min(...xs).toFixed(1)} ${y.toFixed(1)} L${Math.max(...xs).toFixed(1)} ${y.toFixed(1)}` };
          total++;
        }
      }
    }
    if (Object.keys(est.campos).length || Object.keys(est.textos).length || Object.keys(est.tracos).length) out[n] = est;
    page.cleanup();
  }
  const paginasPdf = doc.numPages;
  await doc.destroy();
  return { paginas: out, total, paginasPdf };
}

// ---------- Banco ----------
const daBase = (d) => {
  const a = d.data();
  return { id: d.id, titulo: a.titulo, nivel: a.nivel || null, paginas: a.paginas || 0, capa: a.capa || "",
    campos: a.campos || 0, criado_em: iso(a.criado_em) || "", atualizado_em: iso(a.atualizado_em) || "" };
};

// Documentos (PDFs que abrem por cima do Board, documento.js) ficam no mesmo lugar dos Boards,
// com este "nível": assim usam as mesmas permissões e não aparecem na lista de Boards.
const DOCUMENTO = "Documento";

async function listarTudo() {
  let l;
  if (DEMO) l = demoList().map(({ paginasDados, ...m }) => m);
  else {
    const { fs, F } = await fb();
    const snap = await F.getDocs(F.collection(fs, "materiais"));
    l = snap.docs.map(daBase).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
  }
  return { boards: l.filter((m) => m.nivel !== DOCUMENTO), documentos: l.filter((m) => m.nivel === DOCUMENTO) };
}
export async function listarMateriais() { return (await listarTudo()).boards; }
/** Só os documentos (não baixa a lista de Boards junto). */
export async function listarDocumentos() {
  if (DEMO) return (await listarTudo()).documentos;
  const { fs, F } = await fb();
  const snap = await F.getDocs(F.query(F.collection(fs, "materiais"), F.where("nivel", "==", DOCUMENTO)));
  return snap.docs.map(daBase).sort((a, b) => b.criado_em.localeCompare(a.criado_em));
}
/** Aluno: nome e capa dos documentos das aulas dele. Os excluídos da biblioteca não voltam. */
export async function documentosPorId(ids) {
  if (DEMO) return (await listarTudo()).documentos.filter((d) => ids.includes(d.id));
  const { fs, F } = await fb();
  const l = await Promise.all(ids.map((id) => F.getDoc(F.doc(fs, "materiais", id)).catch(() => null)));
  return l.filter((d) => d?.exists()).map(daBase).filter((d) => d.nivel === DOCUMENTO && d.capa);
}

/** Guarda um PDF como documento: páginas leves, sem campos de resposta. Devolve { id, titulo, paginas }. */
export async function enviarDocumento(file, { aoProgresso } = {}) {
  if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) throw new Error("Escolha um arquivo PDF.");
  const d = await converterPdf(file, { largura: 1400, qualidade: 0.72, aoProgresso: (n, t) => aoProgresso?.(`Preparando página ${n} de ${t}…`, (n / t) * 0.6) });
  const paginas = d.paginas.map((p) => ({ ...p, campos: [], links: [] }));
  const id = await salvarMaterial({ titulo: d.titulo, nivel: DOCUMENTO, capa: d.capa, paginas },
    { aoProgresso: (n, t) => aoProgresso?.(`Salvando página ${n} de ${t}…`, 0.6 + (n / t) * 0.4) });
  return { id, titulo: d.titulo, paginas: paginas.length };
}
export const renomearDocumento = (id, titulo) => atualizarMaterial(id, { titulo, nivel: DOCUMENTO });
/** Link para copiar e mandar: com o nome na frente, para a pessoa saber o que é (vale só o código do final). */
export function linkDocumento(id, titulo = "") {
  if (!LINK_DOCS) return urlDocumento(id);
  const nome = String(titulo).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 36).replace(/-+$/, "");
  return `${LINK_DOCS.replace(/\/$/, "")}/${nome ? nome + "-" : ""}${encodeURIComponent(id)}`;
}
/** Endereço que vai no botão do Board. */
export const urlDocumento = (id) => new URL(`documento.html?id=${encodeURIComponent(id)}`, location.href).href;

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
    if (!m) throw new Error("Board não encontrado.");
    const { paginasDados, ...meta } = m;
    return { ...meta, paginasDados: ordenar(paginasDados) };
  }
  const { fs, F } = await fb();
  const d = await F.getDoc(F.doc(fs, "materiais", id));
  if (!d.exists()) throw new Error("Board não encontrado.");
  const meta = daBase(d);
  // As páginas são pesadas (imagens). Ficam guardadas no aparelho e só são baixadas
  // de novo quando o Board original muda (campos, links ou título).
  const chave = `${location.origin}/__boards/${encodeURIComponent(id)}?v=${encodeURIComponent(meta.atualizado_em || meta.criado_em || "1")}`;
  const guardado = await lerGuardado(chave);
  if (guardado && guardado.length === meta.paginas) return { ...meta, paginasDados: ordenar(guardado) };
  const ps = await F.getDocs(F.collection(fs, "materiais", id, "paginas"));
  const paginasDados = ordenar(ps.docs.map((x) => x.data()));
  guardar(chave, id, paginasDados);
  return { ...meta, paginasDados };
}

// ---------- Ordem das páginas e páginas em branco ----------
// Cada página tem um n que nunca muda (as respostas dos alunos ficam guardadas por ele).
// A ordem em que aparecem vem de "ordem" (páginas acrescentadas depois entram no meio sem renumerar nada).
const ordemDe = (p) => (typeof p.ordem === "number" ? p.ordem : p.n);
function ordenar(l) { return [...l].sort((a, b) => ordemDe(a) - ordemDe(b) || a.n - b.n); }

const BRANCA = { w: 1600, h: 900 }; // página em branco: retangular, como um slide (16:9)
let imgBranca = "";
function fundoBranco() {
  if (imgBranca) return imgBranca;
  const c = document.createElement("canvas"); c.width = BRANCA.w; c.height = BRANCA.h;
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
  return (imgBranca = c.toDataURL("image/jpeg", 0.8));
}
/** Página em branco nova (com o vídeo ocupando quase tudo, se vier um link). */
export function paginaBranca(n, ordem, video = null) {
  return { n, ordem, branca: true, img: fundoBranco(), w: BRANCA.w, h: BRANCA.h, campos: [],
    links: video ? [{ x: 0.06, y: 0.07, w: 0.88, h: 0.86, url: video, t: "▶ Vídeo" }] : [] };
}

/**
 * Acrescenta uma página em branco ao Board original.
 * pos = lugar que ela vai ocupar, contando como aparece na tela (1 = primeira; null = no final). video = link do YouTube (página de vídeo).
 * Devolve a página criada.
 */
export async function adicionarPaginaBranca(mat, { pos = null, video = null } = {}) {
  const l = ordenar(mat.paginasDados);
  const n = Math.max(0, ...l.map((p) => p.n)) + 1;
  const i = pos == null ? l.length : Math.min(Math.max(pos, 1), l.length + 1) - 1;
  const ant = l[i - 1], prox = l[i];
  const ordem = !ant ? (prox ? ordemDe(prox) - 1 : 1) : !prox ? ordemDe(ant) + 1 : (ordemDe(ant) + ordemDe(prox)) / 2;
  const pg = paginaBranca(n, ordem, video);
  const total = l.length + 1;
  if (DEMO) {
    const dl = demoList(); const m = dl.find((x) => x.id === mat.id);
    m.paginasDados.push(pg); m.paginas = total; m.atualizado_em = new Date().toISOString(); demoSave(dl);
  } else {
    const { fs, F } = await fb();
    const b = F.writeBatch(fs);
    b.set(F.doc(fs, "materiais", mat.id, "paginas", pid(n)), pg);
    b.update(F.doc(fs, "materiais", mat.id), { paginas: total, atualizado_em: F.serverTimestamp() });
    await b.commit();
  }
  return pg;
}

/** Tira uma página em branco do Board original (as do arquivo importado não saem). */
export async function excluirPaginaBranca(mat, n) {
  const pg = mat.paginasDados.find((p) => p.n === n);
  if (!pg?.branca) throw new Error("Só dá para excluir páginas em branco.");
  const total = mat.paginasDados.length - 1;
  if (total < 1) throw new Error("O Board precisa de pelo menos uma página.");
  const campos = mat.paginasDados.filter((p) => p.n !== n).reduce((s2, p) => s2 + (p.campos?.length || 0), 0);
  if (DEMO) {
    const dl = demoList(); const m = dl.find((x) => x.id === mat.id);
    m.paginasDados = m.paginasDados.filter((p) => p.n !== n); m.paginas = total; m.campos = campos; return demoSave(dl);
  }
  const { fs, F } = await fb();
  const b = F.writeBatch(fs);
  b.delete(F.doc(fs, "materiais", mat.id, "paginas", pid(n)));
  b.update(F.doc(fs, "materiais", mat.id), { paginas: total, campos, atualizado_em: F.serverTimestamp() });
  await b.commit();
}

/** Board novo, sem arquivo: uma página em branco e uma capa com o título. */
export async function criarBoardEmBranco(titulo, { video = null } = {}) {
  const c = document.createElement("canvas"); c.width = 480; c.height = 270;
  const x = c.getContext("2d");
  x.fillStyle = "#f5f1eb"; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = "#ebc6c0"; x.fillRect(0, c.height - 14, c.width, 14);
  x.fillStyle = "#1e1b1b"; x.textAlign = "center"; x.textBaseline = "middle";
  // título em até 3 linhas
  x.font = "500 30px 'Bodoni Moda', Georgia, serif";
  const linhas = []; let atual = "";
  for (const w of String(titulo).split(/\s+/)) { const t = atual ? `${atual} ${w}` : w; if (x.measureText(t).width > 420 && atual) { linhas.push(atual); atual = w; } else atual = t; }
  if (atual) linhas.push(atual);
  const ls = linhas.slice(0, 3);
  ls.forEach((t, i) => x.fillText(t, c.width / 2, c.height / 2 + (i - (ls.length - 1) / 2) * 38 - 6));
  const capa = c.toDataURL("image/jpeg", 0.8);
  return salvarMaterial({ titulo, capa, paginas: [paginaBranca(1, 1, video)] });
}

const CACHE_BOARDS = "ispeak-boards";
async function lerGuardado(chave) {
  try { const r = await (await caches.open(CACHE_BOARDS)).match(chave); return r ? await r.json() : null; } catch { return null; }
}
/** Guarda as páginas do Board (apaga versões antigas dele; mantém os 15 Boards mais recentes). */
async function guardar(chave, id, paginas) {
  try {
    const c = await caches.open(CACHE_BOARDS);
    const prefixo = `${location.origin}/__boards/${encodeURIComponent(id)}?`;
    for (const k of await c.keys()) if (k.url.startsWith(prefixo)) await c.delete(k);
    await c.put(chave, new Response(JSON.stringify(paginas), { headers: { "content-type": "application/json" } }));
    const ks = await c.keys();
    for (const k of ks.slice(0, Math.max(0, ks.length - 15))) await c.delete(k);
  } catch { /* sem espaço ou navegador sem cache: segue sem guardar */ }
}

export async function atualizarMaterial(id, { titulo, nivel }) {
  if (DEMO) { const l = demoList(); const m = l.find((x) => x.id === id); Object.assign(m, { titulo, nivel }); return demoSave(l); }
  const { fs, F } = await fb();
  await F.updateDoc(F.doc(fs, "materiais", id), { titulo, nivel: nivel || null, atualizado_em: F.serverTimestamp() });
}

/** Salva os campos ajustados de uma página. */
export async function salvarCampos(id, n, campos, totalCampos, links = null) {
  const lk = links ? links.filter((x) => x.url).map((x) => ({ x: x.x, y: x.y, w: x.w, h: x.h, url: x.url, ...(x.t ? { t: x.t } : {}) })) : null;
  if (DEMO) {
    const l = demoList(); const m = l.find((x) => x.id === id);
    m.paginasDados.find((p) => p.n === n).campos = campos;
    if (lk) m.paginasDados.find((p) => p.n === n).links = lk;
    m.campos = m.paginasDados.reduce((s, p) => s + p.campos.length, 0);
    return demoSave(l);
  }
  const { fs, F } = await fb();
  const b = F.writeBatch(fs);
  b.update(F.doc(fs, "materiais", id, "paginas", pid(n)), lk ? { campos, links: lk } : { campos });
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
