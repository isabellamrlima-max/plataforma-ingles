// ============================================================
// IMPORTAR HOMEWORK — lê um arquivo .json e transforma cada
// homework no mesmo formato que o editor usa, conferindo tudo
// antes de gravar. Formato do arquivo:
//
// {
//   "formato": "ispeak-homework",
//   "homeworks": [
//     {
//       "titulo": "Present Perfect – Practice",
//       "nivel": "Intermediário",
//       "conteudo": "Unit 7 – Present Perfect",
//       "instrucoes": "Read each question carefully.",
//       "listening": true,              (opcional: Listening — o áudio ou vídeo é anexado na tela de importar)
//       "transcricao": "…",             (opcional: o aluno vê depois de enviar)
//       "questoes": [
//         { "tipo": "multipla",  "enunciado": "...", "opcoes": ["a", "b", "c"], "correta": 1 },
//         { "tipo": "completar", "enunciado": "...", "texto": "I [have seen|'ve seen] it." },
//         { "tipo": "associar",  "enunciado": "...", "pares": [["word", "meaning"], ...] },
//         { "tipo": "vf",        "enunciado": "...", "valor": true },
//         { "tipo": "ordenar",   "enunciado": "...", "frase": "She has never been to Paris" },
//         { "tipo": "escrita",   "enunciado": "..." },
//         { "tipo": "figura",    "enunciado": "...", "imagens": [{ "url": "https://...", "legenda": "" }], "correta": 0 },
//         { "tipo": "multipla",  "enunciado": "Listen. Where is she going?", "audio": "viagem.mp3",
//           "transcricao": "Hi! I'm going to...", "opcoes": ["Paris", "Rome", "London"], "correta": "Rome" }
//       ]
//     }
//   ]
// }
// ============================================================
import { TIPOS, validar, compilar } from "./questoes.js";
import { NIVEIS } from "./homework-api.js";

const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36));
const tira = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
const txt = (s) => String(s ?? "").trim();

// Nomes alternativos aceitos para cada tipo
const ALIAS = {
  multipla: ["multipla", "multipla escolha", "multiple", "multiple choice", "multiple_choice", "mc", "escolha"],
  completar: ["completar", "completar frase", "fill", "fill in", "fill_in", "gap", "gaps", "cloze", "lacuna", "lacunas"],
  figura: ["figura", "marcar figura", "imagem", "image", "picture"],
  associar: ["associar", "match", "matching", "ligar", "pares"],
  vf: ["vf", "v/f", "verdadeiro ou falso", "verdadeiro falso", "true false", "true_false", "true/false", "tf"],
  ordenar: ["ordenar", "ordenar palavras", "order", "ordering", "unscramble", "word order"],
  escrita: ["escrita", "resposta escrita", "writing", "open", "aberta", "dissertativa"],
};
const TIPO_POR_NOME = Object.fromEntries(Object.entries(ALIAS).flatMap(([t, l]) => l.map((n) => [n, t])));

function nivelValido(n) {
  const alvo = tira(n);
  return NIVEIS.find((x) => tira(x) === alvo) || null;
}

function booleano(v) {
  if (typeof v === "boolean") return v;
  const t = tira(v);
  if (["true", "verdadeiro", "v", "t", "sim", "yes"].includes(t)) return true;
  if (["false", "falso", "f", "nao", "no"].includes(t)) return false;
  return null;
}

// "correta" pode vir como número (0 = primeira opção) ou como o texto da opção certa
function indiceCorreto(correta, opcoes) {
  if (Number.isInteger(correta)) return correta;
  if (typeof correta === "string") {
    if (/^\d+$/.test(correta.trim())) return Number(correta);
    const i = opcoes.findIndex((o) => tira(o) === tira(correta));
    if (i >= 0) return i;
    const letra = correta.trim().toLowerCase();
    if (/^[a-f]$/.test(letra)) return letra.charCodeAt(0) - 97;
  }
  return -1;
}

/** Converte uma questão do arquivo para { tipo, enunciado, fonte, imagem } do editor. */
function questaoDoArquivo(q) {
  const tipo = TIPO_POR_NOME[tira(q?.tipo)];
  if (!tipo) return { erro: `tipo de questão desconhecido: “${txt(q?.tipo) || "vazio"}”` };
  const enunciado = txt(q.enunciado ?? q.pergunta ?? q.instrucao);
  const imagem = txt(q.imagem) || null;
  // Listening: áudio em qualquer tipo de questão (link ou nome do arquivo) e a transcrição (opcional)
  const audio = txt(q.audio ?? q.audio_url ?? q.listening) || null;
  const transcricao = txt(q.transcricao ?? q.transcript ?? q.transcription);
  let fonte;
  switch (tipo) {
    case "multipla": {
      const opcoes = (q.opcoes ?? q.alternativas ?? []).map(txt).slice(0, 6);
      fonte = { opcoes, correta: indiceCorreto(q.correta ?? q.resposta, opcoes) };
      break;
    }
    case "vf": {
      const valor = booleano(q.valor ?? q.resposta ?? q.correta);
      if (valor === null) return { erro: "verdadeiro ou falso sem a resposta (use \"valor\": true ou false)" };
      fonte = { valor };
      break;
    }
    case "figura": {
      const imagens = (q.imagens ?? []).slice(0, 6).map((im) => (typeof im === "string" ? { url: txt(im), legenda: "" } : { url: txt(im?.url), legenda: txt(im?.legenda) }));
      fonte = { imagens, correta: indiceCorreto(q.correta ?? q.resposta, imagens.map((i) => i.legenda)) };
      if (imagens.some((i) => i.url && !/^https:\/\//.test(i.url) && !i.url.startsWith("data:image/"))) return { erro: "as imagens precisam de endereço https://" };
      break;
    }
    case "completar":
      fonte = { texto: txt(q.texto ?? q.frase) };
      break;
    case "associar": {
      const pares = (q.pares ?? []).slice(0, 8).map((p) => (Array.isArray(p) ? { a: txt(p[0]), b: txt(p[1]) } : { a: txt(p?.a ?? p?.palavra), b: txt(p?.b ?? p?.significado ?? p?.frase) }));
      fonte = { pares };
      break;
    }
    case "ordenar":
      fonte = { frase: txt(q.frase ?? q.resposta).replace(/\s+/g, " ") };
      break;
    default:
      fonte = {};
  }
  if ((tipo === "multipla" || tipo === "figura") && (fonte.correta < 0 || fonte.correta >= (fonte.opcoes || fonte.imagens).length)) {
    return { erro: "não foi possível saber qual opção é a correta" };
  }
  return { q: { id: uuid(), tipo, enunciado, fonte, imagem, audio, transcricao } };
}

/**
 * Lê o texto do arquivo. Retorna uma lista de homeworks, cada um com:
 *   { titulo, nivel, conteudo, instrucoes, questoes (prontas p/ salvar), erros: [texto] }
 * Lança erro se o arquivo não for um JSON válido.
 */
export function lerArquivo(texto) {
  let dados;
  try {
    dados = JSON.parse(String(texto).replace(/^﻿/, ""));
  } catch {
    throw new Error("O arquivo não é um .json válido.");
  }
  const lista = Array.isArray(dados) ? dados : Array.isArray(dados?.homeworks) ? dados.homeworks : dados?.questoes ? [dados] : null;
  if (!lista || !lista.length) throw new Error("Não encontrei nenhum homework no arquivo.");

  return lista.map((h, n) => {
    const erros = [];
    const titulo = txt(h?.titulo) || `Homework ${n + 1}`;
    if (!txt(h?.titulo)) erros.push("sem título");
    const nivel = nivelValido(h?.nivel);
    if (!nivel) erros.push(`nível inválido: “${txt(h?.nivel) || "vazio"}” (use ${NIVEIS.join(", ")})`);
    const conteudo = txt(h?.conteudo);
    if (!conteudo) erros.push("sem conteúdo (ex.: Unit 4 – Daily Routine)");
    const brutas = Array.isArray(h?.questoes) ? h.questoes : [];
    if (!brutas.length) erros.push("sem questões");

    const questoes = [];
    brutas.forEach((b, i) => {
      const r = questaoDoArquivo(b);
      const problema = r.erro || validar(r.q);
      if (problema) erros.push(`questão ${i + 1}: ${problema}`);
      else questoes.push({ id: r.q.id, tipo: r.q.tipo, enunciado: r.q.enunciado, ...compilar(r.q) });
    });

    const tipos = [...new Set(questoes.map((q) => TIPOS[q.tipo].label))];
    // Listening: o áudio do homework (no início, vale para todas as questões). Pode vir no arquivo
    // (nome ou link) ou ser anexado na tela de importar; "listening": true só lembra de anexar.
    const audio = txt(h?.audio ?? h?.audio_url ?? h?.video) || null;
    const listening = !!audio || h?.listening === true || /listening/i.test(`${titulo} ${conteudo}`);
    return { titulo, nivel: nivel || NIVEIS[0], nivelTexto: nivel || txt(h?.nivel) || "sem nível", conteudo, instrucoes: txt(h?.instrucoes), questoes, tipos, erros,
      audio, listening, transcricao: txt(h?.transcricao ?? h?.transcript) };
  });
}
