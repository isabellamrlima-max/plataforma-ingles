// Documento em página própria: quando o link é aberto fora do Board (nova aba, mensagem).
import { requireRole, registerSW, setTitle } from "../lib/core.js";
import { abrirDocumento } from "../lib/documento.js";

setTitle("Documento");
registerSW();
if (await requireRole()) abrirDocumento(new URLSearchParams(location.search).get("id") || "", { pai: document.getElementById("doc"), inteira: true });
