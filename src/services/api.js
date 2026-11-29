// Camada de acesso à listas-api (e à contas-api, para o login).
// Os componentes não chamam fetch diretamente: pedem os dados a estas funções.
import { computed, ref } from "vue";
import { encerrarSessao, precisaRenovar, renovarToken, token } from "../composables/useSessao.js";

const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:3000").replace(/\/$/, "");
// Login, cadastro e renovação do token: conta única, a mesma do Questões e do Fatura.
const CONTAS_URL = (import.meta.env.VITE_CONTAS_URL || "http://localhost:3001").replace(/\/$/, "");

export class ErroApi extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

const TEMPO_LIMITE = 15000; // ms

/** Requisições em andamento: alimenta o indicador de carregamento da barra superior. */
const pendentes = ref(0);
export const ocupado = computed(() => pendentes.value > 0);

async function chamar(metodo, caminho, corpo, base = API_URL) {
  const headers = {};
  if (corpo !== undefined) headers["Content-Type"] = "application/json";
  const enviado = token.value;
  if (enviado) headers.Authorization = `Bearer ${enviado}`;

  pendentes.value++;
  try {
    let resposta;
    try {
      resposta = await fetch(base + caminho, {
        method: metodo,
        headers,
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        // Conexão ruim (ou servidor "acordando" demais) conta como sem conexão: o app
        // segue no modo offline em vez de ficar esperando.
        signal: AbortSignal.timeout(TEMPO_LIMITE),
      });
    } catch {
      // status 0 = sem conexão: quem chamou decide se entra no modo offline.
      throw new ErroApi(0, "Sem conexão com o servidor. Verifique a internet.");
    }

    if (resposta.status === 204) return null;
    const dados = await resposta.json().catch(() => null);

    if (!resposta.ok) {
      // Token vencido ou inválido: volta para a tela de login. Se o token mudou no meio
      // do caminho (renovado, ou login em outra aba), a recusa era do antigo.
      if (resposta.status === 401 && enviado && enviado === token.value) encerrarSessao();
      throw new ErroApi(resposta.status, dados?.erro || `Erro inesperado (HTTP ${resposta.status})`);
    }
    if (enviado && base === API_URL) renovarSePreciso();
    return dados;
  } finally {
    pendentes.value--;
  }
}

const id = encodeURIComponent;

// Quem usa o app com frequência não é mandado para o login: perto de vencer, o token é
// trocado por um novo. Uma tentativa por hora no máximo; sem internet, fica para depois.
let ultimaRenovacao = 0;
function renovarSePreciso() {
  if (!precisaRenovar() || Date.now() - ultimaRenovacao < 60 * 60_000) return;
  ultimaRenovacao = Date.now();
  chamar("POST", "/auth/renovar", undefined, CONTAS_URL)
    .then((r) => r?.token && renovarToken(r.token))
    .catch(() => {});
}

export const entrar = (nome, senha) => chamar("POST", "/auth/login", { nome, senha }, CONTAS_URL);
export const cadastrar = (nome, senha) => chamar("POST", "/auth/cadastro", { nome, senha }, CONTAS_URL);

export const buscarListas = () => chamar("GET", "/listas");
export const buscarLista = (listaId) => chamar("GET", `/listas/${id(listaId)}`);

/**
 * Envia a fila de alterações do aparelho (veja useListas.js). Só os campos que a API
 * usa: o rótulo do histórico e a hora local ficam no aparelho.
 */
export const sincronizar = (operacoes) =>
  chamar("POST", "/listas/sincronizar", {
    operacoes: operacoes.map(({ id, tipo, listaId, base, itemId, nome, marcado, formato }) => ({
      id,
      tipo,
      listaId,
      base,
      itemId,
      nome,
      marcado,
      formato,
    })),
  });
