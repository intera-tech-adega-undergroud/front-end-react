export function obterPermissoes() {
  try {
    const salvas = JSON.parse(
      localStorage.getItem("permissoesUsuario"),
    );

    return Array.isArray(salvas)
      ? salvas.filter((permissao) => typeof permissao === "string")
      : [];
  } catch {
    return [];
  }
}

export function temPermissao(codigo) {
  return obterPermissoes().includes(codigo);
}

export const GRUPOS_PERMISSAO = [
  {
    titulo: "Usuários",
    itens: [
      ["usuarios_ver", "Visualizar usuários"],
      ["usuarios_criar", "Cadastrar usuários"],
      ["usuarios_editar", "Editar usuários"],
      ["usuarios_desativar", "Desativar / ativar usuários"],
      ["usuarios_reset", "Redefinir senha"],
    ],
  },
  {
    titulo: "Produtos",
    itens: [
      ["produtos_ver", "Visualizar produtos"],
      ["produtos_criar", "Cadastrar produtos"],
      ["produtos_preco", "Alterar preços"],
      ["produtos_excluir", "Excluir / inativar produtos"],
    ],
  },
  {
    titulo: "Estoque",
    itens: [
      ["estoque_ver", "Visualizar estoque"],
      ["estoque_entrada", "Entrada / recebimento"],
      ["estoque_ajuste", "Ajuste manual"],
      ["estoque_perdas", "Perdas / quebras"],
      ["estoque_historico", "Histórico de movimentações"],
    ],
  },
  {
    titulo: "Vendas",
    itens: [
      ["vendas_registrar", "Registrar venda"],
      ["vendas_desconto", "Aplicar desconto"],
      ["vendas_cancelar", "Cancelar venda"],
      ["vendas_historico", "Histórico de vendas e dashboard"],
      ["vendas_atribuir", "Escolher o responsável pela venda"],
    ],
  },
  {
    titulo: "Caixa",
    itens: [
      ["caixa_abrir_fechar", "Abrir e fechar caixa"],
      ["caixa_movimentar", "Sangria e entrada adicional"],
    ],
  },
];

export const TODAS_PERMISSOES = GRUPOS_PERMISSAO.flatMap(
  (grupo) => grupo.itens.map(([codigo]) => codigo),
);

// Mantém o formato usado pelos formulários de colaboradores.
export const GRUPOS_PERMISSOES = GRUPOS_PERMISSAO.map((grupo) => ({
  titulo: grupo.titulo,
  opcoes: grupo.itens.map(([codigo, rotulo]) => ({ codigo, rotulo })),
}));
