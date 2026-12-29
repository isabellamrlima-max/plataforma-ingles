// ============================================================
// CONFIGURAÇÃO DO SITE — único arquivo com os dados do Firebase.
// Onde achar: Firebase console → ⚙️ Configurações do projeto →
// Geral → "Seus apps" → app da Web → "Configuração do SDK".
// Cole os valores abaixo. Esses dados são públicos por natureza:
// quem protege o banco são as regras (firebase/firestore.rules).
// Sem esses dados, o site roda em MODO DEMONSTRAÇÃO.
// ============================================================

export const APP_NAME = "ISpeak";

// Notificações no celular (Firebase console → ⚙️ Configurações do projeto →
// Cloud Messaging → Certificados push da Web → "Par de chaves"). Chave pública:
// pode ficar aqui. Vazia = o site não oferece as notificações.
export const VAPID_KEY = "BEecIdkEcezaJa9FnrhW-ldgrZy3TiqnKFx72GvJNxcOxDyo14p4GQ3Hcyq0ZvZ2IPPttKQ55jBU1OW0shPhsF0";

export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyALkuFM9xNiDW1cF3QeO6cY0XanvObAEnM",
  authDomain: "ispeak-29067.firebaseapp.com",
  projectId: "ispeak-29067",
  storageBucket: "ispeak-29067.firebasestorage.app",
  messagingSenderId: "149598305478",
  appId: "1:149598305478:web:815fe2cffa860b668b2bc7",
};

// Google Agenda: "ID do cliente" OAuth (tipo Aplicativo da Web) criado no Google Cloud.
// É público (vai no navegador), como a chave do Firebase. Vazio = botão mostra como configurar.
export const GOOGLE_CLIENT_ID = "1029280543684-77p80dol9473dnj71e3sehbcdn25ph0v.apps.googleusercontent.com";

// Endereço curto das Tips para o WhatsApp (prévia com a foto). Vazio = usa o endereço do servidor.
export const LINK_TIPS = "https://tips.ispeakbyisabella.com.br";
// Endereço curto dos Boards para o WhatsApp (board.ispeakbyisabella.com.br/<id> → abre o Board do aluno no app).
export const LINK_BOARD = "https://board.ispeakbyisabella.com.br";
// Endereço curto dos documentos da biblioteca (docs.ispeakbyisabella.com.br/<nome>-<id> → abre o documento no app).
export const LINK_DOCS = "https://docs.ispeakbyisabella.com.br";
