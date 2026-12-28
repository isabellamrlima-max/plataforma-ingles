// ============================================================
// VERSÃO DO SITE — roda na publicação (.github/workflows/publicar.yml), sobre a cópia que vai para o ar.
//  1. carimba estilos e scripts nas páginas (?v=impressão do arquivo): só muda a página se o arquivo dela mudou
//  2. escreve no sw.js a impressão digital de cada arquivo (o app baixa só o que mudou)
//  3. cria versao.json, que o app consulta a cada abertura
// Uso: node scripts/versao.mjs <pasta do site>
// ============================================================
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";

const raiz = process.argv[2] || ".";
const imp = (b) => createHash("sha256").update(b).digest("hex").slice(0, 12);
const ler = (n) => readFileSync(join(raiz, n));
function* andar(dir) {
  for (const n of readdirSync(join(raiz, dir)).sort()) {
    const p = dir ? `${dir}/${n}` : n;
    if (statSync(join(raiz, p)).isDirectory()) yield* andar(p);
    else yield p.split(sep).join("/");
  }
}
const paginas = readdirSync(raiz).filter((n) => n.endsWith(".html")).sort();

// 1. carimbo nas páginas
for (const n of paginas) {
  const antes = ler(n).toString();
  const depois = antes.replace(/((?:href|src)=")(assets\/(?:css|js\/pages)\/[\w-]+\.(?:css|js))(?:\?v=\w*)?"/g, (t, a, f) => {
    if (!existsSync(join(raiz, f))) throw new Error(`${n} usa ${f}, que não existe`);
    return `${a}${f}?v=${imp(ler(f)).slice(0, 8)}"`;
  });
  if (depois !== antes) writeFileSync(join(raiz, n), depois);
}

// 2. lista de arquivos. Os grandes, ou que poucos usam, só ficam guardados depois do primeiro uso ("~")
const DEPOIS = /vendor\/(pdfjs\/|daily-iframe)|icon-maskable|apple-touch|icons\/vd-|og-ispeak/;
const FORA = /(^|\/)\.|LICENSE|\.md$|^assets\/aulas\//; // áudios das aulas: só baixa quem apertar o play
const arquivos = {};
for (const n of [...paginas, "manifest.webmanifest", ...andar("assets")]) if (!FORA.test(n)) arquivos[n] = (DEPOIS.test(n) ? "~" : "") + imp(ler(n));

const sw = ler("sw.js").toString();
const versao = imp(JSON.stringify(arquivos) + sw);
const trocar = (t, de, para) => { if (t.split(de).length !== 2) throw new Error(`sw.js: não achei "${de}"`); return t.replace(de, () => para); };
let novo = trocar(sw, 'const VERSAO = "local";', `const VERSAO = "${versao}";`);
novo = trocar(novo, "const ARQUIVOS = null;", `const ARQUIVOS = ${JSON.stringify(arquivos)};`);
writeFileSync(join(raiz, "sw.js"), novo);

// 3. o que o app consulta
writeFileSync(join(raiz, "versao.json"), JSON.stringify({ v: versao }) + "\n");
console.log(`versão ${versao}: ${Object.keys(arquivos).length} arquivos`);
