// ============================================================
// PIX — gera o "Pix Copia e Cola" (BR Code, padrão do Banco Central)
// e o QR Code com o valor de cada pacote. Tudo no aparelho, sem servidor:
// o dinheiro vai direto para a chave da professora.
// A chave fica no banco de dados (config/pix), nunca no código do site.
// ============================================================
import { DEMO, store } from "./core.js";
import { fb } from "./firebase.js";
import qrcode from "../vendor/qrcode.js";

// ---------- Configuração (chave, nome, cidade) ----------
const KEY = "demo_pix_v1";
export async function lerPix() {
  if (DEMO) { try { return JSON.parse(store.get(KEY)); } catch { return null; } }
  const { fs, F } = await fb();
  const d = await F.getDoc(F.doc(fs, "config", "pix"));
  return d.exists() ? d.data() : null;
}
export async function salvarPix({ chave, nome, cidade }) {
  const dados = { chave: normalizarChave(chave), nome: nome.trim(), cidade: cidade.trim() };
  if (DEMO) return store.set(KEY, JSON.stringify(dados));
  const { fs, F } = await fb();
  await F.setDoc(F.doc(fs, "config", "pix"), { ...dados, atualizado_em: F.serverTimestamp() });
}

// ---------- Chave ----------
const soDigitos = (s) => String(s || "").replace(/\D/g, "");
export function cpfValido(s) {
  const c = soDigitos(s);
  if (c.length !== 11 || /^(\d)\1{10}$/.test(c)) return false;
  const dv = (n) => { let t = 0; for (let i = 0; i < n; i++) t += Number(c[i]) * (n + 1 - i); return ((t * 10) % 11) % 10; };
  return dv(9) === Number(c[9]) && dv(10) === Number(c[10]);
}
/** Tipo da chave e forma correta para o BR Code. */
export function normalizarChave(chave) {
  const s = String(chave || "").trim();
  if (/@/.test(s)) return s.toLowerCase();                                   // e-mail
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return s.toLowerCase(); // aleatória
  const d = soDigitos(s);
  if (s.startsWith("+")) return "+" + d;                                     // celular já com +55
  if (d.length === 11 && cpfValido(d)) return d;                             // CPF
  if (d.length === 14) return d;                                             // CNPJ
  if (d.length === 10 || d.length === 11) return "+55" + d;                  // celular com DDD
  return s;
}
export function tipoChave(chave) {
  const c = normalizarChave(chave);
  if (c.includes("@")) return "e-mail";
  if (c.startsWith("+")) return "celular";
  if (/^\d{11}$/.test(c)) return "CPF";
  if (/^\d{14}$/.test(c)) return "CNPJ";
  if (/^[0-9a-f-]{36}$/.test(c)) return "chave aleatória";
  return "inválida";
}

// ---------- BR Code ----------
const semAcento = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9 .,-]/g, "").toUpperCase().trim();
const campo = (id, valor) => `${id}${String(valor.length).padStart(2, "0")}${valor}`;
function crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * Monta o "Pix Copia e Cola".
 * valor em reais (number); txid: até 25 letras/números (identifica o pacote).
 */
export function brCode({ chave, nome, cidade, valor, txid }) {
  const conta = campo("00", "br.gov.bcb.pix") + campo("01", normalizarChave(chave));
  const id = (String(txid || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 25)) || "***";
  let s = campo("00", "01")
    + campo("26", conta)
    + campo("52", "0000")
    + campo("53", "986")
    + (valor > 0 ? campo("54", Number(valor).toFixed(2)) : "")
    + campo("58", "BR")
    + campo("59", semAcento(nome).slice(0, 25) || "RECEBEDOR")
    + campo("60", semAcento(cidade).slice(0, 15) || "BRASIL")
    + campo("62", campo("05", id))
    + "6304";
  return s + crc16(s);
}

/** Desenho do QR Code (SVG) para o código. */
export function qrSvg(texto) {
  const q = qrcode(0, "M");
  q.addData(texto);
  q.make();
  return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true, alt: "QR Code Pix" });
}

/** Identificador curto para o pacote (vai no txid do Pix). */
export const txidPacote = (pacoteId) => ("ISPEAK" + String(pacoteId).replace(/[^A-Za-z0-9]/g, "")).slice(0, 25);
