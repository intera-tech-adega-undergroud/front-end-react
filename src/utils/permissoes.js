export const GRUPOS_PERMISSOES = [
  {
    titulo: "Usuários",
    opcoes: [
      { codigo: "usuarios_ver", rotulo: "Ver usuários" },
      { codigo: "usuarios_criar", rotulo: "Cadastrar usuário" },
      { codigo: "usuarios_editar", rotulo: "Editar usuário" },
      { codigo: "usuarios_desativar", rotulo: "Ativar / desativar usuário" },
      { codigo: "usuarios_reset", rotulo: "Redefinir senha" },
    ],
  },
  {
    titulo: "Produtos",
    opcoes: [
      { codigo: "produtos_ver", rotulo: "Ver produtos" },
      { codigo: "produtos_criar", rotulo: "Cadastrar / editar produto" },
      { codigo: "produtos_excluir", rotulo: "Excluir produto" },
    ],
  },
  {
    titulo: "Estoque",
    opcoes: [
      { codigo: "estoque_ver", rotulo: "Ver estoque" },
      { codigo: "estoque_entrada", rotulo: "Entrada / recebimento" },
      { codigo: "estoque_ajuste", rotulo: "Ajuste manual" },
      { codigo: "estoque_perdas", rotulo: "Perdas / quebras" },
      { codigo: "estoque_historico", rotulo: "Histórico de movimentações" },
    ],
  },
  {
    titulo: "Vendas",
    opcoes: [
      { codigo: "vendas_registrar", rotulo: "Registrar venda" },
      { codigo: "vendas_desconto", rotulo: "Aplicar desconto" },
      { codigo: "vendas_cancelar", rotulo: "Cancelar venda" },
      { codigo: "vendas_historico", rotulo: "Histórico de vendas" },
    ],
  },
];

export function obterPermissoes() {
  try {
    const salvas = JSON.parse(localStorage.getItem('permissoesUsuario'));
    return Array.isArray(salvas) ? salvas : [];
  } catch {
    return [];
  }
}

export function temPermissao(codigo) {
  return obterPermissoes().includes(codigo);
}
