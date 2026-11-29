// Sessão da conta única (contas-api), dividida por todos os apps web.
//
// Os apps ficam todos em https://jooemanoel.github.io/<app>/, e o localStorage é um só
// para a origem inteira. Por isso a sessão fica numa chave comum, SEM o prefixo do app:
// entrar (ou sair) em um app web vale para todos (Listas, Fatura e Questões). O evento
// "storage" avisa as outras abas abertas, e elas acompanham sem recarregar.
//
// Transição: a sessão antiga deste app ("sessao", token da listas-api) continua
// valendo, só aqui, até o token vencer (no máximo 2026-12-29). Ela não é renovada e
// não vai para a chave comum, porque os outros apps não a aceitam.
//
// Nada sensível fica no navegador: só o token (assinado pela contas-api) e o nome.
import { computed, ref } from "vue";

export const CHAVE_SESSAO = "contas:sessao";
const CHAVE_ANTIGA = "sessao";

/** Faltando menos que isso para vencer, o token é trocado por um novo (ver services/api.js). */
const RENOVAR_COM = 15 * 24 * 60 * 60_000;

/** Lê a carga do token (sem conferir a assinatura: isso é papel das APIs). */
function carga(token) {
  try {
    const base64 = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4)));
  } catch {
    return null;
  }
}

const valido = (sessao) => {
  const exp = sessao?.usuario?.id && carga(sessao.token ?? "")?.exp;
  return typeof exp === "number" && exp * 1000 > Date.now();
};

function lerChave(chave) {
  try {
    const sessao = JSON.parse(localStorage.getItem(chave));
    return valido(sessao) ? { token: sessao.token, usuario: sessao.usuario } : null;
  } catch {
    return null;
  }
}

function ler() {
  const comum = lerChave(CHAVE_SESSAO);
  if (comum) return comum;
  const antiga = lerChave(CHAVE_ANTIGA);
  return antiga ? { ...antiga, antiga: true } : null;
}

const sessao = ref(ler());

export const token = computed(() => sessao.value?.token ?? null);
/** Conta logada ({ id, nome }) ou null. */
export const usuario = computed(() => sessao.value?.usuario ?? null);

export function iniciarSessao({ token, usuario }) {
  sessao.value = { token, usuario };
  try {
    localStorage.setItem(CHAVE_SESSAO, JSON.stringify(sessao.value));
    localStorage.removeItem(CHAVE_ANTIGA);
  } catch {}
}

/** A contas-api mandou um token novo (o atual estava perto de vencer): troca sem sair. */
export function renovarToken(novo) {
  if (!sessao.value || sessao.value.antiga) return;
  iniciarSessao({ ...sessao.value, token: novo });
}

/** Só o token da conta única é renovado, e só quando faltam menos de 15 dias. */
export function precisaRenovar() {
  if (!sessao.value || sessao.value.antiga) return false;
  const exp = carga(sessao.value.token)?.exp;
  return typeof exp === "number" && exp * 1000 - Date.now() < RENOVAR_COM;
}

export function encerrarSessao() {
  const eraAntiga = sessao.value?.antiga;
  sessao.value = null;
  try {
    // Sair da sessão antiga não desconecta os outros apps.
    localStorage.removeItem(CHAVE_ANTIGA);
    if (!eraAntiga) localStorage.removeItem(CHAVE_SESSAO);
  } catch {}
}

// Login ou logout feito em outra aba (deste ou de outro app web).
if (typeof window !== "undefined") {
  window.addEventListener("storage", (evento) => {
    if (evento.key === CHAVE_SESSAO || evento.key === CHAVE_ANTIGA || evento.key === null) {
      const nova = ler();
      if (nova?.token !== sessao.value?.token) sessao.value = nova;
    }
  });
}
