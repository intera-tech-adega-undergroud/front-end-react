const URL_LOCAL_PADRAO = "http://localhost:8080";

const urlDoAmbiente = (
  import.meta.env.VITE_API_URL ?? ""
).trim();

export const API_BASE_URL = (
  urlDoAmbiente || URL_LOCAL_PADRAO
).replace(/\/+$/, "");

export const API_TIMEOUT_MS = 15000;

export const API_TIMEOUT_UPLOAD_MS = 120000;