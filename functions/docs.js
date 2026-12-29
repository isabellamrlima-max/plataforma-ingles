// Link curto dos documentos: docs.ispeakbyisabella.com.br/<nome>-<id> → prévia (nome e capa) e abre no app.
// O conteúdo continua pedindo login: aqui só saem o nome e a miniatura da capa.
const esc = (x) => String(x ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

/** O id é o que vem depois do último hífen; o nome na frente é só para a pessoa ler (pode mudar que o link continua valendo). */
export function idDoLink(parte) {
  const m = /^(?:[a-z0-9-]*-)?([A-Za-z0-9]{8,40})$/.exec(String(parte || ""));
  return m ? m[1] : "";
}

/** Decide a resposta, sem tocar em rede: { ir } | { foto: { tipo, dados } } | { semFoto } | { html } */
export function respostaDocumento({ partes, host, doc, site }) {
  const id = idDoLink(partes[0]);
  if (!id || !doc || doc.nivel !== "Documento") return { ir: site };
  const capa = /^data:(image\/[\w+.-]+);base64,(.+)$/.exec(String(doc.capa || ""));
  if (/\.(jpe?g|png|webp)$/i.test(partes[partes.length - 1] || "")) return capa ? { foto: { tipo: capa[1], dados: capa[2] } } : { semFoto: true };
  const destino = `${site}documento.html?id=${encodeURIComponent(id)}`;
  const url = `https://${host}/${partes[0]}`;
  const foto = capa ? `${url}/foto.jpg` : `${site}assets/img/og-ispeak.jpg`;
  const titulo = doc.titulo || "Documento";
  return { html: `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8">
<title>${esc(titulo)} · ISpeak</title>
<meta property="og:type" content="website"><meta property="og:site_name" content="ISpeak by Isabella">
<meta property="og:title" content="${esc(titulo)}"><meta property="og:description" content="Toque para abrir o documento no app ISpeak.">
<meta property="og:image" content="${esc(foto)}"><meta property="og:url" content="${esc(url)}">
<meta name="twitter:card" content="summary_large_image"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="refresh" content="0;url=${esc(destino)}"></head>
<body style="font-family:sans-serif;padding:24px"><p>Abrindo o documento no app ISpeak… <a href="${esc(destino)}">toque aqui</a> se não abrir.</p>
<script>location.replace(${JSON.stringify(destino)})</script></body></html>` };
}
