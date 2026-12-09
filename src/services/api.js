import axios from "axios";
import { API_BASE_URL, API_TIMEOUT_MS } from "../config/api";
import { limparSessao } from "../utils/sessao";

// Instância única do Axios usada por todo o front-end.
// Use sempre caminhos relativos: api.get("/produtos"), api.post("/fiados/pagamento", corpo)...
const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: API_TIMEOUT_MS,
});

// Anexa o token a toda requisição que ainda não traz o cabeçalho (as telas antigas passam o próprio
// Authorization; o PDV novo usa só a instância). O login nunca leva token.
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("tokenAdega");
  const requisicaoDeLogin = (config.url ?? "").includes("/funcionarios/login");
  if (token && !requisicaoDeLogin && !config.headers?.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Token vencido, inválido ou de usuário desativado: o back responde 401.
// Limpa a sessão e volta para o login. O próprio login (senha errada) também
// devolve 401, por isso fica de fora.
api.interceptors.response.use(
  (resposta) => resposta,
  (erro) => {
    const url = erro?.config?.url ?? "";
    const tinhaSessao = Boolean(localStorage.getItem("tokenAdega"));
    if (erro?.response?.status === 401 && tinhaSessao && !url.includes("/funcionarios/login")) {
      limparSessao();
      window.location.replace("/");
    }
    return Promise.reject(erro);
  },
);

// Converte o corpo de uma resposta de erro em texto, equivalente ao antigo `await resposta.text()`.
// O Axios já faz o parse de JSON, então objetos são serializados de volta para string.
export function textoDoErro(data) {
  if (data === undefined || data === null) return "";
  return typeof data === "string" ? data : JSON.stringify(data);
}

export { API_TIMEOUT_UPLOAD_MS } from "../config/api";

export default api;
