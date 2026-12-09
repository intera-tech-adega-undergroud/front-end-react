const CHAVES_SESSAO = [
  'tokenAdega',
  'idFuncionario',
  'nomeUsuario',
  'cargoUsuario',
  'permissoesUsuario',
];

// Usuário logado, como o login gravou (nome e cargo vêm da resposta do back). Valor ausente vira '':
// o login usa setItem direto, então um cargo que não veio fica salvo como o texto "undefined"/"null".
function lerTexto(chave) {
  const valor = localStorage.getItem(chave);
  return valor == null || valor === 'undefined' || valor === 'null' ? '' : valor.trim();
}

export function usuarioLogado() {
  return { nome: lerTexto('nomeUsuario'), cargo: lerTexto('cargoUsuario') };
}

export function limparSessao() {
  CHAVES_SESSAO.forEach((chave) => localStorage.removeItem(chave));
  sessionStorage.removeItem('pdvCarrinho'); // carrinho do PDV (Vendas.jsx) não passa para outra sessão
}

// Confere só o prazo (claim "exp") do JWT guardado. Quem decide se o token vale
// de verdade é o back-end; aqui evitamos abrir telas com um token já vencido.
export function tokenValido(token) {
  if (!token) return false;
  try {
    const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(payload));
    return typeof exp === 'number' && exp * 1000 > Date.now();
  } catch {
    return false;
  }
}
