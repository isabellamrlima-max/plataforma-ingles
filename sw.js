// Service worker: permite instalar o app e abrir as telas sem internet.
// Ao publicar uma versão nova, aumente o número abaixo: é isso que faz
// os celulares e computadores avisarem "nova versão" e atualizarem sozinhos.
const CACHE = "ispeak-v173";
const SHELL = [
  "./",
  "aluno-agenda.html",
  "aluno-conteudos.html",
  "aluno-financeiro.html",
  "aluno-homework-fazer.html",
  "aluno-homework.html",
  "aluno-materiais.html",
  "aluno-tips.html",
  "aluno.html",
  "assets/css/app.css",
  "assets/css/brand.css",
  "assets/css/site.css",
  "assets/fonts/bodoni-moda-latin-400-italic.woff2",
  "assets/fonts/bodoni-moda-latin-400-normal.woff2",
  "assets/fonts/bodoni-moda-latin-500-italic.woff2",
  "assets/fonts/bodoni-moda-latin-500-normal.woff2",
  "assets/fonts/bodoni-moda-latin-600-normal.woff2",
  "assets/fonts/jost-latin-300-normal.woff2",
  "assets/fonts/jost-latin-400-normal.woff2",
  "assets/fonts/jost-latin-500-normal.woff2",
  "assets/icons/icon-192.png",
  "assets/icons/icon-512.png",
  "assets/icons/sprite.svg",
  "assets/img/isabella.jpg",
  "assets/js/config.js",
  "assets/js/lib/agenda-api.js",
  "assets/js/lib/alunos-api.js",
  "assets/js/lib/apresentacao.js",
  "assets/js/lib/aulas-api.js",
  "assets/js/lib/busca-homework.js",
  "assets/js/lib/celebrar.js",
  "assets/js/lib/video-board.js",
  "assets/js/lib/video-leve.js",
  "assets/js/lib/video-pip.js",
  "assets/js/lib/level-up.js",
  "assets/js/lib/aniversarios-api.js",
  "assets/js/lib/acessos-api.js", "assets/js/lib/seguranca-api.js",
  "assets/js/lib/relatorios-api.js",
  "assets/js/lib/audios-api.js",
  "assets/js/pages/prof-relatorios.js",
  "prof-relatorios.html",
  "assets/js/lib/caminho.js",
  "assets/sons/palminhas.mp3",
  "assets/js/lib/convites-api.js",
  "assets/js/lib/core.js",
  "assets/js/lib/comentarios-ui.js",
  "assets/js/lib/comunidade-api.js",
  "assets/js/lib/correcao-ui.js",
  "assets/js/lib/encerrar-aula.js",
  "assets/js/lib/enviar-hw-ui.js",
  "assets/js/lib/envios-api.js",
  "assets/js/lib/externos-api.js",
  "assets/js/lib/financeiro-api.js",
  "assets/js/lib/financeiro-ui.js",
  "assets/js/lib/firebase.js",
  "assets/js/lib/folhas-api.js",
  "assets/js/lib/foto-ui.js",
  "assets/js/lib/homework-api.js",
  "assets/js/lib/importar.js",
  "assets/js/lib/instalar.js",
  "assets/js/lib/gcal.js",
  "assets/js/lib/lista-ui.js",
  "assets/js/lib/lousa.js",
  "assets/js/lib/materiais-api.js",
  "assets/js/lib/mensal-api.js",
  "assets/js/lib/mural-api.js",
  "assets/js/lib/pendencias-api.js",
  "assets/js/lib/pix.js",
  "assets/js/lib/plano-ui.js",
  "assets/js/lib/push-ui.js",
  "assets/js/lib/questoes.js",
  "assets/js/lib/relatorio-api.js",
  "assets/js/lib/rotina-api.js",
  "assets/js/lib/seletor-alunos.js",
  "assets/js/lib/senha-ui.js",
  "assets/js/lib/sininho.js",
  "assets/js/lib/tip-whats.js",
  "assets/js/lib/video-ui.js",
  "assets/js/lib/whats-ui.js",
  "assets/js/pages/aluno-agenda.js",
  "assets/js/pages/aluno-conteudos.js",
  "assets/js/pages/aluno-financeiro.js",
  "assets/js/pages/aluno-homework-fazer.js",
  "assets/js/pages/aluno-homework.js",
  "assets/js/pages/aluno-materiais.js",
  "assets/js/pages/aluno-tips.js",
  "assets/js/pages/aluno.js",
  "assets/js/pages/configurar.js",
  "assets/js/pages/confirmar.js",
  "assets/js/pages/folha.js",
  "assets/js/pages/login.js",
  "assets/js/pages/perfil.js",
  "assets/js/pages/pix.js",
  "assets/js/pages/prof-agenda.js",
  "assets/js/pages/prof-aluno.js",
  "assets/js/pages/prof-alunos.js",
  "assets/js/pages/prof-conteudos.js",
  "assets/js/pages/prof-convites.js",
  "assets/js/pages/prof-financeiro.js",
  "assets/js/pages/prof-homework-editor.js",
  "assets/js/pages/prof-homework.js",
  "assets/js/pages/prof-materiais.js",
  "assets/js/pages/prof-material.js",
  "assets/js/pages/prof-pendencias.js",
  "assets/js/pages/prof-tips.js",
  "assets/js/pages/professora.js",
  "assets/js/pages/relatorio.js",
  "assets/js/pages/aula.js",
  "assets/js/pages/video.js",
  "assets/js/vendor/qrcode.js",
  "assets/js/vigia.js",
  "confirmar.html",
  "folha.html",
  "index.html",
  "manifest.webmanifest",
  "perfil.html",
  "pix.html",
  "privacidade.html",
  "prof-agenda.html",
  "prof-aluno.html",
  "prof-alunos.html",
  "prof-conteudos.html",
  "prof-convites.html",
  "prof-financeiro.html",
  "prof-homework-editor.html",
  "prof-homework.html",
  "prof-materiais.html",
  "prof-material.html",
  "prof-pendencias.html",
  "prof-tips.html",
  "professora.html",
  "relatorio.html",
  "aula.html",
  "video.html",
];

// Instala: baixa a versão nova ignorando o cache do navegador.
self.addEventListener("install", (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => Promise.all(SHELL.map((u) => fetch(fresco(new URL(u, location.href)), { cache: "no-store" }).then((r) => { if (r.ok && !r.redirected) return c.put(new URL(u, location.href).href.split("?")[0], r); }).catch(() => {}))))
      .then(() => self.skipWaiting())
  );
});

// Ativa: apaga versões antigas e assume as páginas abertas na hora.
self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      // "ispeak-boards" (páginas dos Boards) e "ispeak-audios" (Listening): não apaga a cada atualização do site
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k !== "ispeak-boards" && k !== "ispeak-audios").map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Rede primeiro, sempre conferindo com o servidor ("no-cache"): se o arquivo
// mudou no GitHub, vem o novo na hora; se não mudou, a conferência é rápida.
// Sem internet, usa a cópia guardada. Firebase e outros sites nunca são guardados.
// O servidor do GitHub guarda cada arquivo por até 10 min. Um parâmetro único
// faz cada pedido ir direto à versão publicada, então mudanças aparecem na hora.
// Fontes e imagens quase nunca mudam: essas continuam vindo do cache normal.
const MUDA = /\.(html|js|css|webmanifest|svg|json)$|\/$/i;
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
  const pagina = e.request.mode === "navigate";
  e.respondWith(
    fetch(fresco(url), { cache: "no-store", credentials: "same-origin", redirect: pagina ? "manual" : "follow" })
      .then((res) => {
        // O site mudou de endereço (ex.: domínio próprio): o navegador segue o desvio sozinho.
        // Pede de novo sem o _v, para o endereço final ficar limpo.
        if (res.type === "opaqueredirect") return fetch(url.href, { cache: "no-store", redirect: "manual" });
        if (res.ok && !res.redirected) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(url.origin + url.pathname, copy));
        }
        return res;
      })
      .catch(() => caches.match(url.origin + url.pathname).then((r) => r || caches.match(e.request, { ignoreSearch: true }) || Response.error()))
  );
});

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
