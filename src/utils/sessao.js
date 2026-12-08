const CHAVES_SESSAO = [
  "tokenAdega",
  "idFuncionario",
  "nomeUsuario",
  "cargoUsuario",
  "permissoesUsuario",
  "caixaPdv",
];

function lerTexto(chave) {
  const valor = localStorage.getItem(chave);

  return valor === null || valor === "undefined" || valor === "null"
    ? ""
    : valor.trim();
}

export function usuarioLogado() {
  return {
    nome: lerTexto("nomeUsuario"),
    cargo: lerTexto("cargoUsuario"),
  };
}

export function limparSessao() {
  CHAVES_SESSAO.forEach((chave) => localStorage.removeItem(chave));
  sessionStorage.removeItem("pdvCarrinho");
}

export function tokenValido(token) {
  if (typeof token !== "string") {
    return false;
  }

  try {
    const partes = token.split(".");

    if (partes.length !== 3 || partes.some((parte) => !parte)) {
      return false;
    }

    const base64 = partes[1].replace(/-/g, "+").replace(/_/g, "/");
    const preenchido = base64.padEnd(
      Math.ceil(base64.length / 4) * 4,
      "=",
    );

    const { exp } = JSON.parse(atob(preenchido));

    return (
      typeof exp === "number" &&
      Number.isFinite(exp) &&
      exp * 1000 > Date.now()
    );
  } catch {
    return false;
  }
}