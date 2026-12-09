import axios from "axios";
import { API_BASE_URL, API_TIMEOUT_MS } from "../config/api";

// Instância compartilhada para requisições autenticadas ao backend.
const api = axios.create({
  baseURL: API_BASE_URL,
  timeout: API_TIMEOUT_MS,
});

api.interceptors.request.use((config) => {
  const token = localStorage.getItem("tokenAdega");
  const requisicaoDeLogin = config.url === "/funcionarios/login";

  if (token && !requisicaoDeLogin) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

export function textoDoErro(data) {
  if (data === undefined || data === null) {
    return "";
  }

  if (typeof data === "string") {
    return data;
  }

  const mensagem =
    data.message ?? data.mensagem ?? data.detail ?? data.erro;

  return typeof mensagem === "string"
    ? mensagem
    : JSON.stringify(data);
}

export { API_TIMEOUT_UPLOAD_MS } from "../config/api";

export default api;
