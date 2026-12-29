// ============================================================
// MOTOR DE QUESTÕES — usado pelo editor (professora), pela prévia
// e pela página do aluno. Cada tipo de questão tem:
//   fonte    → o que a professora preenche no editor
//   dados    → o que o aluno recebe (sem respostas)
//   gabarito → respostas certas (só professora / correção no banco)
// ============================================================

const SPRITE = "assets/icons/sprite.svg";
export const icon = (name, cls = "") => `<svg${cls ? ` class="${cls}"` : ""} aria-hidden="true"><use href="${SPRITE}#${name}"/></svg>`;
export const esc = (s = "") => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export const TIPOS = {
  multipla:  { label: "Múltipla escolha",   desc: "Uma opção correta entre várias.",            icon: "q-multipla" },
  completar: { label: "Completar frase",    desc: "Lacunas para o aluno digitar.",              icon: "q-completar" },
  figura:    { label: "Marcar figura",      desc: "O aluno escolhe a imagem certa.",            icon: "q-figura" },
  associar:  { label: "Associar",           desc: "Ligar palavras às frases ou significados.",  icon: "q-associar" },
  vf:        { label: "Verdadeiro ou falso", desc: "True or false.",                            icon: "q-vf" },
  ordenar:   { label: "Ordenar palavras",   desc: "Montar a frase na ordem certa.",             icon: "q-ordenar" },
  escrita:   { label: "Resposta escrita",   desc: "Texto livre — você corrige depois.",         icon: "q-escrita" },
};
export const AUTO = (tipo) => tipo !== "escrita";

// ---------- Modelos em branco para o editor ----------
export function blankFonte(tipo) {
  switch (tipo) {
    case "multipla": return { opcoes: ["", "", ""], correta: 0 };
    case "vf": return { valor: true };
    case "figura": return { imagens: [{ url: "", legenda: "" }, { url: "", legenda: "" }], correta: 0 };
    case "completar": return { texto: "" };
    case "associar": return { pares: [{ a: "", b: "" }, { a: "", b: "" }, { a: "", b: "" }] };
    case "ordenar": return { frase: "" };
    default: return {};
  }
}

// ---------- Completar: "I [wake up] at [7|seven]." ----------
export function parseLacunas(texto = "") {
  const partes = [];
  const lacunas = [];
  let last = 0;
  for (const m of texto.matchAll(/\[([^\]]*)\]/g)) {
    partes.push(texto.slice(last, m.index));
    lacunas.push(m[1].split("|").map((s) => s.trim()).filter(Boolean));
    last = m.index + m[0].length;
  }
  partes.push(texto.slice(last));
  return { partes, lacunas };
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
// embaralha garantindo que não fique igual à ordem original (quando possível)
function shuffleDifferent(arr) {
  if (arr.length < 2) return [...arr];
  let out, tries = 0;
  do { out = shuffle(arr); tries++; } while (out.every((v, i) => v === arr[i]) && tries < 20);
  return out;
}

// ---------- Validação (antes de salvar) ----------
export function validar(q) {
  const f = q.fonte || {};
  const filled = (s) => String(s || "").trim().length > 0;
  switch (q.tipo) {
    case "multipla": {
      const ops = f.opcoes.filter(filled);
      if (ops.length < 2) return "Preencha pelo menos 2 opções.";
      if (!filled(f.opcoes[f.correta])) return "Marque qual opção é a correta.";
      break;
    }
    case "figura":
      if (f.imagens.filter((i) => i.url).length < 2) return "Envie pelo menos 2 imagens.";
      if (!f.imagens[f.correta]?.url) return "Marque qual imagem é a correta.";
      break;
    case "completar": {
      const { lacunas } = parseLacunas(f.texto);
      if (!lacunas.length) return "Coloque pelo menos uma resposta entre [colchetes].";
      if (lacunas.some((l) => !l.length)) return "Há colchetes vazios: escreva a resposta dentro deles.";
      break;
    }
    case "associar":
      if (f.pares.filter((p) => filled(p.a) && filled(p.b)).length < 2) return "Preencha pelo menos 2 pares completos.";
      break;
    case "ordenar":
      if (String(f.frase || "").trim().split(/\s+/).length < 2) return "Escreva uma frase com pelo menos 2 palavras.";
      break;
  }
  if (!filled(q.enunciado) && q.tipo !== "completar") return "Escreva o enunciado da questão.";
  return null;
}

// ---------- Compilar fonte → dados (aluno) + gabarito ----------
export function compilar(q) {
  const f = q.fonte || {};
  // Listening: áudio (e a transcrição, que o aluno vê depois de enviar) valem para qualquer tipo de questão
  const base = { ...(q.imagem ? { imagem: q.imagem } : {}), ...(q.audio ? { audio: q.audio } : {}), ...(q.audio && q.transcricao ? { transcricao: q.transcricao } : {}) };
  switch (q.tipo) {
    case "multipla": {
      const idx = f.opcoes.map((o, i) => (String(o).trim() ? i : -1)).filter((i) => i >= 0);
      const opcoes = idx.map((i) => f.opcoes[i].trim());
      return { dados: { ...base, opcoes }, gabarito: { correta: idx.indexOf(f.correta), fonte: f } };
    }
    case "vf":
      return { dados: base, gabarito: { valor: !!f.valor, fonte: f } };
    case "figura": {
      const idx = f.imagens.map((im, i) => (im.url ? i : -1)).filter((i) => i >= 0);
      const imagens = idx.map((i) => ({ url: f.imagens[i].url, legenda: (f.imagens[i].legenda || "").trim() }));
      return { dados: { ...base, imagens }, gabarito: { correta: idx.indexOf(f.correta), fonte: f } };
    }
    case "completar": {
      const { partes, lacunas } = parseLacunas(f.texto);
      return { dados: { ...base, partes }, gabarito: { lacunas, fonte: f } };
    }
    case "associar": {
      const pares = f.pares.filter((p) => String(p.a).trim() && String(p.b).trim());
      const ordem = shuffleDifferent(pares.map((_, i) => i));
      return {
        dados: { ...base, esquerda: pares.map((p) => p.a.trim()), direita: ordem.map((i) => pares[i].b.trim()) },
        gabarito: { pares: pares.map((_, i) => ordem.indexOf(i)), fonte: f },
      };
    }
    case "ordenar": {
      const frase = String(f.frase).trim().replace(/\s+/g, " ");
      return { dados: { ...base, palavras: shuffleDifferent(frase.split(" ")) }, gabarito: { frase, fonte: f } };
    }
    default:
      return { dados: base, gabarito: { fonte: f } };
  }
}

// ---------- Correção local (prévia da professora e modo demonstração) ----------
// Mesma regra da função enviar_homework do banco.
export const normalizar = (t) =>
  String(t ?? "").replace(/[’‘`´]/g, "'").trim().toLowerCase().replace(/\s+/g, " ").replace(/[\s.!?,;:]+$/, "");

export function corrigirLocal(questoes, respostas) {
  let soma = 0, total = 0, pendente = false;
  const detalhes = questoes.map((q) => {
    const r = respostas[q.id];
    const g = q.gabarito || {};
    let pts = null;
    switch (q.tipo) {
      case "multipla": case "figura": pts = Number.isInteger(r) && r === g.correta ? 1 : 0; break;
      case "vf": pts = typeof r === "boolean" && r === g.valor ? 1 : 0; break;
      case "completar": {
        const n = g.lacunas.length;
        const ok = g.lacunas.filter((alts, i) => Array.isArray(r) && alts.some((a) => normalizar(a) === normalizar(r[i]))).length;
        pts = n ? ok / n : 0; break;
      }
      case "associar": {
        const n = g.pares.length;
        const ok = g.pares.filter((v, i) => Array.isArray(r) && r[i] === v).length;
        pts = n ? ok / n : 0; break;
      }
      case "ordenar": pts = typeof r === "string" && normalizar(r) === normalizar(g.frase) ? 1 : 0; break;
      default: pendente = true;
    }
    if (pts !== null) { soma += pts; total++; }
    const { fonte, ...gab } = g;
    return { id: q.id, pontos: pts, gabarito: gab };
  });
  return { nota: total ? Math.round((soma / total) * 100) / 10 : null, pendente, detalhes };
}

// ---------- Desenhar a questão para o aluno ----------
// q = { id, tipo, enunciado, dados }
/** Endereço do áudio: nome solto (ex.: "listening-1.mp3") fica na pasta de áudios do site. */
export const urlAudio = (a) => (!a ? "" : /^(https?:|data:|blob:|\/|assets\/)/i.test(a) ? a : `assets/audio/${a}`);
/** É vídeo? (vídeo enviado no app, "vid:<id>", ou um endereço que termina em .mp4, .webm…) */
export const ehVideo = (a) => /^vid:/.test(a || "") || /\.(mp4|m4v|mov|webm)([?#]|$)/i.test(a || "");
/** Áudio ou vídeo de um homework de Listening: o do homework inteiro ou o da primeira questão que tiver. */
export const midiaListening = (h) => h?.listening || h?.audio || h?.questoes?.find((q) => q.dados?.audio)?.dados.audio || null;
/** Selo que marca o homework de Listening em todas as telas. h = homework ou a própria mídia. */
export const seloListening = (h) => { const m = typeof h === "string" ? h : midiaListening(h); return m ? `<span class="tag listening">${ehVideo(m) ? "🎬" : "🎧"} Listening</span>` : ""; };
/** Aviso no alto do homework, antes de começar. */
export const avisoListening = (h) => { const s = seloListening(h); return s ? `<div class="aviso-listening">${s}<span>Separe um fone de ouvido antes de começar.</span></div>` : ""; };
const fonteMidia = (src) => (/^(aud|vid):/.test(src) ? `data-aud="${esc(src)}"` : `src="${esc(urlAudio(src))}"`);
const ICONE_VOLTAR = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 4.5v5h5M5 9.3A8 8 0 1 1 4.2 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const playerVideo = (src) => `<div class="q-video" data-player>
    <div class="qv-tela">
      <video controls controlslist="nodownload" preload="metadata" playsinline ${fonteMidia(src)}></video>
      <button type="button" class="qv-play" data-qa="play" aria-label="Assistir ao vídeo"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg></button>
      <span class="qv-carga" role="status">Carregando o vídeo…</span>
    </div>
    <div class="qv-barra"><span class="q-audio-tag">🎬 Vídeo</span>
      <button type="button" class="qa-voltar" data-qa="voltar" aria-label="Voltar 5 segundos" title="Voltar 5 s">${ICONE_VOLTAR}5 s</button>
      <button type="button" class="q-audio-vel" data-vel title="Velocidade do vídeo">1×</button></div>
  </div>`;
/** Player do Listening (com velocidade mais lenta para quem precisa). */
// (áudio escolhido no app, "aud:<id>": o endereço vem depois — prepararAudios() em audios-api.js)
// Player nosso (o do navegador muda muito de um aparelho para outro — no iPhone vira só um botão cinza)
export const playerAudio = (src) => ehVideo(src) ? playerVideo(src) : `<div class="q-audio" data-player>
    <button type="button" class="qa-play" data-qa="play" aria-label="Ouvir o áudio"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="qa-i-play" d="M8 5.5v13l11-6.5z" fill="currentColor"/><g class="qa-i-pause" fill="currentColor"><rect x="6.5" y="5" width="4" height="14" rx="1.2"/><rect x="13.5" y="5" width="4" height="14" rx="1.2"/></g></svg></button>
    <div class="qa-meio">
      <span class="q-audio-tag">🎧 Listening</span>
      <input class="qa-barra" type="range" min="0" max="1000" value="0" step="1" aria-label="Posição do áudio" data-qa="barra">
      <span class="qa-tempo"><span data-qa="agora">0:00</span> / <span data-qa="total">–:––</span></span>
    </div>
    <button type="button" class="qa-voltar" data-qa="voltar" aria-label="Voltar 5 segundos" title="Voltar 5 s">${ICONE_VOLTAR}5 s</button>
    <button type="button" class="q-audio-vel" data-vel title="Velocidade do áudio">1×</button>
    <audio preload="metadata" playsinline ${fonteMidia(String(src))}></audio>
  </div>`;
/** Listening do homework inteiro: o áudio no início, para todas as questões; a transcrição só depois de enviar. */
export const blocoListening = (hw) => !hw?.audio ? "" : `<section class="hw-listening">
    <p class="hw-listening-tit">${ehVideo(hw.audio) ? "Assista ao vídeo e responda às questões. Pode ver" : "Ouça o áudio e responda às questões. Pode ouvir"} quantas vezes quiser.</p>
    ${playerAudio(hw.audio)}
    ${hw.transcricao ? `<details class="q-transcricao" hidden><summary>Ver a transcrição do ${ehVideo(hw.audio) ? "vídeo" : "áudio"}</summary><p>${esc(hw.transcricao).replace(/\n/g, "<br>")}</p></details>` : ""}
  </section>`;
// (ant = a questão anterior: várias questões seguidas do mesmo áudio mostram o player uma vez só)
export function renderQuestao(q, n, ant = null) {
  const d = q.dados || {};
  const mesmoAudio = d.audio && ant?.dados?.audio === d.audio;
  const name = `q-${q.id}`;
  let body = "";
  switch (q.tipo) {
    case "multipla":
      body = `<div class="opts">${(d.opcoes || []).map((o, i) => `
        <label class="opt"><input type="radio" name="${name}" value="${i}"><span class="opt-mark"></span><span class="opt-text">${esc(o)}</span></label>`).join("")}</div>`;
      break;
    case "vf":
      body = `<div class="opts vf">
        <label class="opt"><input type="radio" name="${name}" value="true"><span class="opt-mark"></span><span class="opt-text">True</span></label>
        <label class="opt"><input type="radio" name="${name}" value="false"><span class="opt-mark"></span><span class="opt-text">False</span></label></div>`;
      break;
    case "figura":
      body = `<div class="figs">${(d.imagens || []).map((im, i) => `
        <label class="fig"><input type="radio" name="${name}" value="${i}">
          <img src="${esc(im.url)}" alt="${esc(im.legenda || `Imagem ${i + 1}`)}" loading="lazy">
          ${im.legenda ? `<span class="fig-cap">${esc(im.legenda)}</span>` : ""}<span class="fig-check">${icon("check")}</span></label>`).join("")}</div>`;
      break;
    case "completar": {
      const partes = d.partes || [];
      body = `<p class="cloze">${partes.map((p, i) => esc(p) + (i < partes.length - 1
        ? `<span class="gap"><input class="gap-input" type="text" data-gap="${i}" autocomplete="off" autocapitalize="off" spellcheck="false" aria-label="Lacuna ${i + 1}"></span>` : "")).join("")}</p>`;
      break;
    }
    case "associar":
      body = `<div class="match">${(d.esquerda || []).map((a, i) => `
        <div class="match-row" data-row="${i}">
          <span class="match-a">${esc(a)}</span>
          <select class="input match-b" data-pair="${i}" aria-label="Par de ${esc(a)}">
            <option value="">Escolha…</option>
            ${(d.direita || []).map((b, j) => `<option value="${j}">${esc(b)}</option>`).join("")}
          </select>
        </div>`).join("")}</div>`;
      break;
    case "ordenar":
      body = `<div class="order">
        <div class="order-line" data-line aria-label="Sua frase"><span class="order-ph">Toque nas palavras na ordem certa</span></div>
        <div class="order-bank" data-bank>${(d.palavras || []).map((w, i) => `<button type="button" class="chip-word" data-w="${i}">${esc(w)}</button>`).join("")}</div>
      </div>`;
      break;
    case "escrita":
      body = `<textarea class="input textarea" rows="5" data-text placeholder="Write your answer here…"></textarea>`;
      break;
  }
  return `<article class="q" data-q="${q.id}" data-tipo="${q.tipo}">
    <header class="q-head"><span class="eyebrow">Questão ${n}</span><span class="q-type">${TIPOS[q.tipo]?.label || ""}</span></header>
    ${q.enunciado ? `<h3 class="q-title">${esc(q.enunciado)}</h3>` : ""}
    ${d.audio ? (mesmoAudio ? `<p class="q-audio-mesmo">${ehVideo(d.audio) ? "🎬 Sobre o mesmo vídeo" : "🎧 Sobre o mesmo áudio"} da questão anterior</p>` : playerAudio(d.audio)) : ""}
    ${d.imagem ? `<img class="q-img" src="${esc(d.imagem)}" alt="" loading="lazy">` : ""}
    <div class="q-body">${body}</div>
    ${d.transcricao && !mesmoAudio ? `<details class="q-transcricao" hidden><summary>Ver a transcrição do ${ehVideo(d.audio) ? "vídeo" : "áudio"}</summary><p>${esc(d.transcricao).replace(/\n/g, "<br>")}</p></details>` : ""}
    <div class="q-feedback" hidden></div>
  </article>`;
}

/** Liga a interação (ordenar palavras) e avisa quando algo muda. */
// ---------- Player do Listening (play/pausa, barra, voltar 5 s, velocidade) ----------
const mmss = (t) => (Number.isFinite(t) ? `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}` : "–:––");
const pintarPlayer = (a) => {
  const box = a.closest?.(".q-audio[data-player]"); if (!box) return;
  box.classList.toggle("tocando", !a.paused);
  box.querySelector('[data-qa="agora"]').textContent = mmss(a.currentTime || 0);
  box.querySelector('[data-qa="total"]').textContent = mmss(a.duration);
  const barra = box.querySelector('[data-qa="barra"]');
  if (document.activeElement !== barra && a.duration) barra.value = String(Math.round((a.currentTime / a.duration) * 1000));
};
["timeupdate", "loadedmetadata", "durationchange", "play", "pause", "ended"].forEach((ev) =>
  document.addEventListener(ev, (e) => { if (e.target?.tagName === "AUDIO") pintarPlayer(e.target); }, true));
// começou a tocar (por qualquer botão): para os outros e, no vídeo, tira o botão grande da frente
document.addEventListener("play", (e) => {
  const box = e.target?.closest?.(".q-audio, .q-video"); if (!box) return;
  document.querySelectorAll(".q-audio audio, .q-video video").forEach((o) => { if (o !== e.target) o.pause(); });
  if (box.matches(".q-video")) box.classList.add("tocou");
}, true);
document.addEventListener("click", (e) => {
  const box = e.target.closest?.(".q-audio[data-player], .q-video[data-player]"); if (!box) return;
  const a = box.querySelector("audio, video");
  if (e.target.closest("[data-vel]")) {
    const prox = { 1: 0.75, 0.75: 0.5, 0.5: 1 }[a.playbackRate] || 1;
    a.playbackRate = prox; e.target.closest("[data-vel]").textContent = `${String(prox).replace(".", ",")}×`;
  } else if (e.target.closest('[data-qa="play"]')) {
    if (a.paused) {
      if (!a.src) { box.classList.add("carregando"); a.dataset.tocar = "1"; return; } // ainda chegando: toca assim que estiver pronto
      a.play().catch(() => box.classList.add("com-erro"));
    } else a.pause();
  } else if (e.target.closest('[data-qa="voltar"]')) a.currentTime = Math.max(0, (a.currentTime || 0) - 5);
});
document.addEventListener("input", (e) => {
  const barra = e.target.closest?.('.q-audio [data-qa="barra"]'); if (!barra) return;
  const a = barra.closest(".q-audio").querySelector("audio");
  if (a.duration) a.currentTime = (Number(barra.value) / 1000) * a.duration;
});
export function wireQuestoes(root, onChange = () => {}) {
  root.addEventListener("input", onChange);
  root.addEventListener("change", onChange);
  root.addEventListener("click", (e) => {
    const chip = e.target.closest(".chip-word");
    if (!chip || chip.disabled) return;
    const q = chip.closest(".q");
    const line = q.querySelector("[data-line]");
    const bank = q.querySelector("[data-bank]");
    (chip.parentElement === bank ? line : bank).appendChild(chip);
    line.querySelector(".order-ph").hidden = !!line.querySelector(".chip-word");
    onChange();
  });
}

/** Lê a resposta de uma questão (undefined = não respondida). */
export function lerResposta(el) {
  const tipo = el.dataset.tipo;
  const checked = el.querySelector("input[type=radio]:checked");
  switch (tipo) {
    case "multipla": case "figura": return checked ? Number(checked.value) : undefined;
    case "vf": return checked ? checked.value === "true" : undefined;
    case "completar": {
      const vals = [...el.querySelectorAll("[data-gap]")].map((i) => i.value.trim());
      return vals.some(Boolean) ? vals : undefined;
    }
    case "associar": {
      const vals = [...el.querySelectorAll("[data-pair]")].map((s) => (s.value === "" ? null : Number(s.value)));
      return vals.some((v) => v !== null) ? vals : undefined;
    }
    case "ordenar": {
      const words = [...el.querySelectorAll("[data-line] .chip-word")].map((c) => c.textContent);
      return words.length ? words.join(" ") : undefined;
    }
    case "escrita": {
      const t = el.querySelector("[data-text]").value.trim();
      return t || undefined;
    }
  }
}

export function lerTodas(root) {
  const out = {};
  root.querySelectorAll(".q").forEach((el) => {
    const v = lerResposta(el);
    if (v !== undefined) out[el.dataset.q] = v;
  });
  return out;
}

/**
 * Mostra certo/errado depois do envio.
 * revelar=false (aluno que ainda não acertou tudo): marca só o que errou, sem mostrar a resposta certa.
 */
export function mostrarCorrecao(root, questoes, resultado, { revelar = true } = {}) {
  const byId = Object.fromEntries(resultado.detalhes.map((d) => [d.id, d]));
  root.querySelectorAll(".q-transcricao").forEach((x) => { x.hidden = false; }); // depois de enviar: a transcrição aparece
  root.querySelectorAll(".q").forEach((el) => {
    const q = questoes.find((x) => x.id === el.dataset.q);
    const det = byId[el.dataset.q];
    if (!q || !det) return;
    const g = det.gabarito || {};
    const d = q.dados || {};
    el.querySelectorAll("input, select, textarea, button").forEach((i) => (i.disabled = true));
    const pts = det.pontos;
    const state = pts === null ? "wait" : pts >= 1 ? "ok" : pts > 0 ? "part" : "bad";
    el.classList.add(`is-${state}`);
    let resp = "";

    switch (q.tipo) {
      case "multipla": case "figura": case "vf": {
        const correctVal = q.tipo === "vf" ? String(g.valor) : String(g.correta);
        el.querySelectorAll("input[type=radio]").forEach((r) => {
          const lab = r.closest("label");
          if (r.value === correctVal && (revelar || r.checked)) lab.classList.add("right");
          else if (r.checked) lab.classList.add("wrong");
        });
        if (state !== "ok" && revelar) resp = q.tipo === "vf" ? (g.valor ? "True" : "False")
          : q.tipo === "multipla" ? esc(d.opcoes?.[g.correta]) : esc(d.imagens?.[g.correta]?.legenda || "a imagem destacada");
        break;
      }
      case "completar":
        el.querySelectorAll("[data-gap]").forEach((inp, i) => {
          const alts = g.lacunas?.[i] || [];
          const ok = alts.some((a) => normalizar(a) === normalizar(inp.value));
          inp.classList.add(ok ? "right" : "wrong");
          if (!ok && revelar) inp.insertAdjacentHTML("afterend", `<span class="gap-fix">${esc(alts[0] || "")}</span>`);
        });
        break;
      case "associar":
        el.querySelectorAll("[data-pair]").forEach((s, i) => {
          const ok = s.value !== "" && Number(s.value) === g.pares?.[i];
          s.classList.add(ok ? "right" : "wrong");
          if (!ok && revelar) s.insertAdjacentHTML("afterend", `<span class="match-fix">${icon("check")}${esc(d.direita?.[g.pares?.[i]])}</span>`);
        });
        break;
      case "ordenar":
        if (state !== "ok" && revelar) resp = esc(g.frase);
        break;
    }

    const label = { ok: "Correct!", part: `Quase lá · ${Math.round(pts * 100)}%`, bad: "Incorrect", wait: "Aguardando correção da teacher" }[state];
    const fb = el.querySelector(".q-feedback");
    fb.hidden = false;
    const dica = !revelar && (state === "bad" || state === "part") ? "Tente de novo — a resposta certa aparece quando você acertar todas." : "";
    fb.innerHTML = `<b>${label}</b>${resp ? `<span>Resposta: ${resp}</span>` : dica ? `<span>${dica}</span>` : ""}`;
  });
}

/** Preenche as questões com as respostas que o aluno enviou (área da professora). */
export function preencherRespostas(root, respostas = {}) {
  root.querySelectorAll(".q").forEach((el) => {
    const r = respostas[el.dataset.q];
    if (r === undefined || r === null) return;
    switch (el.dataset.tipo) {
      case "multipla": case "figura": case "vf": {
        const radio = el.querySelector(`input[type=radio][value="${String(r)}"]`);
        if (radio) radio.checked = true;
        break;
      }
      case "completar":
        el.querySelectorAll("[data-gap]").forEach((inp, i) => (inp.value = Array.isArray(r) ? r[i] ?? "" : ""));
        break;
      case "associar":
        el.querySelectorAll("[data-pair]").forEach((s, i) => (s.value = Array.isArray(r) && r[i] !== null && r[i] !== undefined ? String(r[i]) : ""));
        break;
      case "ordenar": {
        const line = el.querySelector("[data-line]");
        const bank = el.querySelector("[data-bank]");
        String(r).split(" ").forEach((w) => {
          const chip = [...bank.querySelectorAll(".chip-word")].find((c) => c.textContent === w);
          if (chip) line.appendChild(chip);
        });
        line.querySelector(".order-ph").hidden = !!line.querySelector(".chip-word");
        break;
      }
      case "escrita":
        el.querySelector("[data-text]").value = String(r);
        break;
    }
  });
}
