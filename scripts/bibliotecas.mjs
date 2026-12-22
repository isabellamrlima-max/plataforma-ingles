// ============================================================
// BIBLIOTECAS — toda semana confere se alguma peça de fora usada no app tem falha conhecida
// (servidor, robôs e site). Gravidade alta ou crítica: e-mail para a teacher. As outras ficam no registro.
// SO_TESTAR=1 → só mostra, não manda e-mail.
// ============================================================
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const raiz = new URL("../", import.meta.url).pathname;
const ler = (p) => readFileSync(join(raiz, p), "utf8");
const versao = (arq, re) => { const m = re.exec(ler(arq)); if (!m) throw new Error(`Não achei a versão em ${arq}`); return m[1]; };
const deps = (p) => JSON.parse(ler(p)).dependencies;
const grupos = {
  servidor: deps("functions/package.json"),
  "robôs": deps("scripts/package.json"),
  site: { // versões lidas do próprio código
    firebase: versao("assets/js/lib/firebase.js", /firebasejs\/([\d.]+)/),
    "pdfjs-dist": versao("assets/js/vendor/pdfjs/pdf.min.mjs", /const Ot="(\d+\.\d+\.\d+)"/),
    "@daily-co/daily-js": versao("assets/js/vendor/daily-iframe.js", /daily-js ([\d.]+)/),
    "qrcode-generator": versao("assets/js/vendor/qrcode.js", /qrcode-generator ([\d.]+)/),
  },
};
// Vêm no pacote mas não rodam no navegador
const NAO_USADAS = { site: ["@grpc/grpc-js"] };

const achados = [];
for (const [onde, dependencies] of Object.entries(grupos)) {
  const cwd = mkdtempSync(join(tmpdir(), "bib-"));
  writeFileSync(join(cwd, "package.json"), JSON.stringify({ name: "conferir", version: "1.0.0", private: true, dependencies }));
  execFileSync("npm", ["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"], { cwd, stdio: "pipe" });
  let txt;
  try { txt = execFileSync("npm", ["audit", "--json"], { cwd, stdio: "pipe" }).toString(); }
  catch (err) { txt = err.stdout?.toString() || ""; } // sai com erro quando encontra falhas
  const r = JSON.parse(txt);
  if (!r.vulnerabilities) throw new Error(`npm audit não respondeu (${onde})`);
  const vistos = new Set();
  for (const v of Object.values(r.vulnerabilities)) for (const a of v.via) {
    if (typeof a !== "object" || vistos.has(a.url) || NAO_USADAS[onde]?.includes(a.name)) continue;
    vistos.add(a.url);
    achados.push({ onde, pacote: a.name, grave: ["high", "critical"].includes(a.severity), gravidade: { low: "baixa", moderate: "média", high: "alta", critical: "crítica" }[a.severity] || a.severity, titulo: a.title, url: a.url });
  }
  console.log(`${onde}: ${Object.entries(dependencies).map(([n, v]) => `${n} ${v}`).join(", ")} → ${vistos.size} falha(s)`);
}
for (const a of achados) console.log(`- [${a.gravidade}] ${a.pacote} (${a.onde}): ${a.titulo} ${a.url}`);
const graves = achados.filter((a) => a.grave);
if (!graves.length) console.log("Nada grave. Nenhum e-mail enviado.");
else if (process.env.SO_TESTAR === "1") console.log(`Teste: ${graves.length} grave(s), e-mail não enviado.`);
else {
  const [{ initializeApp, cert }, { getFirestore }, { emailBibliotecas, enviarEmail }] = await Promise.all([import("firebase-admin/app"), import("firebase-admin/firestore"), import("../functions/emails.js")]);
  initializeApp({ credential: cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
  const prof = await getFirestore().collection("perfis").where("papel", "==", "professora").limit(1).get();
  const m = emailBibliotecas(graves);
  const id = await enviarEmail({ para: prof.docs[0].data().email, ...m });
  if (!id) throw new Error("E-mail não enviado: falta RESEND_API_KEY.");
  console.log("E-mail enviado.");
}
