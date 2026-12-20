// ============================================================
// Página pública do Pix (vem do e-mail de cobrança, sem login).
// O código Pix vem depois do # do endereço — não vai para nenhum servidor.
// Mostra valor, recebedor, QR Code e o botão de copiar.
// ============================================================
import qrcode from "../vendor/qrcode.js";
import "../lib/caminho.js";

const box = document.getElementById("box");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}
/** Lê os campos do BR Code (id → valor); null se o código estiver quebrado. */
export function lerBrCode(c) {
  if (!/^000201/.test(c) || c.length < 30 || crc16(c.slice(0, -4)) !== c.slice(-4)) return null;
  const campos = {};
  for (let i = 0; i < c.length - 4;) {
    const id = c.slice(i, i + 2), n = Number(c.slice(i + 2, i + 4));
    if (!Number.isFinite(n)) return null;
    campos[id] = c.slice(i + 4, i + 4 + n);
    i += 4 + n;
  }
  return campos;
}

function mostrar() {
  let codigo = "";
  try { codigo = decodeURIComponent(location.hash.slice(1)).trim(); } catch {}
  const f = codigo ? lerBrCode(codigo) : null;
  if (!f) {
    box.innerHTML = `<div class="empty"><strong>Código Pix não encontrado</strong>Abra pelo botão do e-mail, ou entre no app para pagar.<br><br><a class="btn btn-primary" href="aluno-financeiro.html">Abrir o app</a></div>`;
    return;
  }
  const valor = Number(f["54"] || 0);
  const brl = valor ? valor.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }) : "valor a combinar";
  const q = qrcode(0, "M"); q.addData(codigo); q.make();
  box.innerHTML = `
    <section class="pix-box">
      <div class="pix-head">
        <span class="eyebrow">Pagar com Pix</span>
        <strong>${esc(brl)}</strong>
        <small>Recebedor: ${esc(f["59"] || "")}</small>
      </div>
      <button class="btn btn-primary" type="button" id="copiar">Copiar código Pix</button>
      <ol class="pix-steps">
        <li>Toque em <b>Copiar código Pix</b>.</li>
        <li>No app do seu banco, escolha <b>Pix → Pix Copia e Cola</b> e cole. O valor já vem preenchido.</li>
        <li>Confira o recebedor: <b>${esc(f["59"] || "")}</b>.</li>
        <li>Depois de pagar, toque em <b>Já paguei</b> no app ISpeak.</li>
      </ol>
      <div class="pix-qr" role="img" aria-label="QR Code Pix de ${esc(brl)}">${q.createSvgTag({ cellSize: 6, margin: 2, scalable: true, alt: "QR Code Pix" })}</div>
      <p class="hint" style="text-align:center;margin:-4px 0 0">Pagando pelo computador? Leia o QR Code com o celular.</p>
      <label class="pix-label" for="pix-code">Pix Copia e Cola</label>
      <textarea class="input pix-code" id="pix-code" readonly rows="4">${esc(codigo)}</textarea>
      <a class="btn btn-soft" style="width:100%;justify-content:center;text-align:center" href="aluno-financeiro.html">Já paguei · abrir o app</a>
      <p class="hint pix-msg" role="status" aria-live="polite"></p>
    </section>`;
  document.getElementById("copiar").addEventListener("click", async (e) => {
    const ta = document.getElementById("pix-code");
    try { await navigator.clipboard.writeText(codigo); }
    catch { ta.select(); document.execCommand("copy"); }
    e.target.textContent = "✓ Código copiado — cole no app do banco";
    box.querySelector(".pix-msg").textContent = "Código copiado. Abra o app do seu banco → Pix → Pix Copia e Cola.";
  });
}
mostrar();
addEventListener("hashchange", mostrar);
