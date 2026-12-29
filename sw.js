// Service worker: o app abre com a cópia guardada no aparelho (rápido, e também sem internet).
// NÃO é preciso mudar número de versão: a publicação (scripts/versao.mjs, chamado em .github/workflows/publicar.yml)
// preenche as duas linhas abaixo com a "impressão digital" de cada arquivo do site.
//  • abrir uma página → vem da cópia guardada, sem esperar a rede
//  • publicou algo novo → o app confere a cada abertura (core.js › registerSW), baixa SÓ os arquivos que mudaram,
//    confere um por um e troca todos de uma vez (nunca mistura versão velha com nova)
const VERSAO = "local";
const ARQUIVOS = null; // { "caminho": "impressão" } · com "~" na frente: guarda só depois do primeiro uso (arquivos grandes)
const CACHE = `ispeak-${VERSAO}`;
const FICAM = ["ispeak-boards", "ispeak-audios"]; // páginas dos Boards e Listening: não saem a cada atualização do site
const BASE = new URL("./", self.location.href).href;
const FICHA = `${BASE}__arquivos`; // dentro de cada cache: a lista de impressões daquela versão

const impressao = async (b) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", b))].slice(0, 6).map((x) => x.toString(16).padStart(2, "0")).join("");
const esperar = (ms) => new Promise((r) => setTimeout(r, ms));

/** Um arquivo da versão nova: aproveita o que já está no aparelho se for igual; senão baixa e confere. */
async function trazer(nome, imp, nova, velhas) {
  const url = BASE + nome;
  for (const v of velhas) {
    if (v.lista[nome]?.replace("~", "") !== imp) continue;
    const r = await v.cache.match(url);
    if (r && await impressao(await r.clone().arrayBuffer()) === imp) return nova.put(url, r);
  }
  return null;
}
async function baixar(nome, imp, nova) {
  const url = BASE + nome;
  for (const pausa of [0, 1500, 4000]) {
    if (pausa) await esperar(pausa);
    const r = await fetch(`${url}?_v=${Date.now().toString(36)}`, { cache: "no-store" }).catch(() => null); // sempre direto do servidor
    if (!r?.ok || r.redirected) continue;
    if (await impressao(await r.clone().arrayBuffer()) === imp) return nova.put(url, r);
  }
  throw new Error(`não veio: ${nome}`); // a instalação para aqui e a versão antiga continua valendo, inteira
}

self.addEventListener("install", (e) => {
  e.waitUntil((async () => {
    if (ARQUIVOS) {
      // o endereço pede uma versão (?v=) e o servidor ainda entregou a que já está aqui: tenta de novo na próxima conferida
      const pedida = new URL(self.location.href).searchParams.get("v");
      if (pedida && pedida !== VERSAO && await caches.has(CACHE)) throw new Error("versão antiga");
      const velhas = [];
      for (const k of await caches.keys()) {
        if (!k.startsWith("ispeak-") || FICAM.includes(k)) continue;
        const cache = await caches.open(k), f = await cache.match(FICHA);
        if (f) velhas.push({ cache, lista: await f.json().catch(() => ({})) });
      }
      const nova = await caches.open(CACHE);
      try {
        await Promise.all(Object.entries(ARQUIVOS).map(async ([nome, v]) => {
          const depois = v.startsWith("~"), imp = v.replace("~", "");
          if (await trazer(nome, imp, nova, velhas) === null && !depois) await baixar(nome, imp, nova);
        }));
      } catch (err) { if (!velhas.some((v) => v.lista.__versao === VERSAO)) await caches.delete(CACHE); throw err; }
      await nova.put(FICHA, new Response(JSON.stringify({ ...ARQUIVOS, __versao: VERSAO }), { headers: { "content-type": "application/json" } }));
    }
    await self.skipWaiting();
  })());
});

// Ativa: apaga versões antigas e assume as páginas abertas na hora.
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => {
        const velhas = keys.filter((k) => k !== CACHE && !FICAM.includes(k));
        return Promise.all(velhas.map((k) => caches.delete(k))).then(() => self.clients.claim()).then(() => { if (velhas.length) atualizarBoards(); }); // (sem esperar: recarregar aqui dentro travaria a ativação)
      })
  );
});

// Board aberto com o app ainda antigo: aquela versão não se atualizava sozinha nessa tela. Pergunta à página; sem resposta, recarrega por ela.
async function atualizarBoards() {
  const abertas = await self.clients.matchAll({ type: "window" });
  for (const c of abertas) {
    if (!/\/folha(\.html)?$/.test(new URL(c.url).pathname)) continue;
    const canal = new MessageChannel();
    const sabe = new Promise((ok) => { canal.port1.onmessage = () => ok(true); setTimeout(() => ok(false), 1500); });
    c.postMessage({ ispeak: "sabe-atualizar" }, [canal.port2]);
    sabe.then((s) => { if (!s) return c.navigate(c.url); }).catch(() => {});
  }
}

// O servidor do GitHub guarda cada arquivo por até 10 min. Um parâmetro único
// faz cada pedido ir direto à versão publicada, então mudanças aparecem na hora.
// Fontes e imagens quase nunca mudam: essas continuam vindo do cache normal.
const MUDA = /\.(html|m?js|css|webmanifest|svg|json|mp3)$|\/$/i;
function fresco(url) {
  if (!MUDA.test(url.pathname)) return url.href;
  const u = new URL(url.href);
  u.searchParams.set("_v", Date.now().toString(36));
  return u.href;
}

// Áudio ou vídeo do Listening já guardado no aparelho, entregue em pedaços (o iPhone pede vídeo assim)
async function midiaGuardada(req, url) {
  const r = await (await caches.open("ispeak-audios")).match(url.origin + url.pathname);
  if (!r) return new Response(null, { status: 404 });
  const b = await r.blob(), h = { "content-type": b.type, "accept-ranges": "bytes" };
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get("range") || "");
  if (!m || (!m[1] && !m[2])) return new Response(b, { headers: { ...h, "content-length": String(b.size) } });
  const ini = m[1] ? Number(m[1]) : Math.max(0, b.size - Number(m[2])), fim = m[1] && m[2] ? Math.min(Number(m[2]), b.size - 1) : b.size - 1;
  if (ini > fim) return new Response(null, { status: 416, headers: { "content-range": `bytes */${b.size}` } });
  return new Response(b.slice(ini, fim + 1, b.type), { status: 206, headers: { ...h, "content-range": `bytes ${ini}-${fim}/${b.size}`, "content-length": String(fim - ini + 1) } });
}

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.startsWith("/__audios/")) return e.respondWith(midiaGuardada(e.request, url));
  let chave = url.origin + url.pathname;
  if (chave.endsWith("/")) chave += "index.html";
  if (ARQUIVOS) {
    const nome = chave.startsWith(BASE) ? decodeURIComponent(chave.slice(BASE.length)) : "";
    if (!(nome in ARQUIVOS)) return; // fora da lista (ex.: versao.json): direto da internet
    e.respondWith(caches.open(CACHE).then((c) => c.match(chave)).catch(() => null).then((guardado) => guardado || daRede(e.request, url, chave)));
  } else e.respondWith(daRede(e.request, url, chave)); // no computador de quem desenvolve: sempre o arquivo atual
});

/** Pela internet, guardando a cópia. Sem internet, o que houver guardado. */
function daRede(req, url, chave) {
  const pagina = req.mode === "navigate";
  return fetch(fresco(url), { cache: "no-store", credentials: "same-origin", redirect: pagina ? "manual" : "follow" })
    .then((res) => {
      // O site mudou de endereço (ex.: domínio próprio): o navegador segue o desvio sozinho.
      // Pede de novo sem o _v, para o endereço final ficar limpo.
      if (res.type === "opaqueredirect") return fetch(url.href, { cache: "no-store", redirect: "manual" });
      if (res.ok && !res.redirected) {
        const copy = res.clone();
        caches.open(CACHE).then((c) => c.put(chave, copy)).catch(() => {});
      }
      return res;
    })
    .catch(() => caches.match(chave).then((r) => r || caches.match(req, { ignoreSearch: true }) || Response.error()));
}

// ---------- Avisos no celular (enviados pelas funções do servidor e pelo lembrete diário) ----------
self.addEventListener("push", (e) => {
  let d = {};
  try { const j = e.data ? e.data.json() : {}; d = { ...(j.notification || {}), ...(j.data || {}) }; } catch { d = { body: e.data?.text() }; }
  const titulo = d.title || "ISpeak";
  e.waitUntil(self.registration.showNotification(titulo, {
    body: d.body || "",
    icon: "assets/icons/icon-192.png",
    badge: "assets/icons/icon-192.png",
    tag: d.tag || "ispeak",
    data: { url: d.url || "aluno.html" },
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || "aluno.html", self.registration.scope).href;
  e.waitUntil(clients.matchAll({ type: "window", includeUncontrolled: true }).then((ws) => {
    const w = ws.find((x) => x.url.startsWith(self.registration.scope));
    if (w) { w.navigate(url); return w.focus(); }
    return clients.openWindow(url);
  }));
});
