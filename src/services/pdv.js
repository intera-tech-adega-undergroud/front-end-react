import api from "./api";
import {
  paraCentavos,
  calcularPagamento,
} from "../utils/pagamento";

async function consultarLista(caminho, signal) {
  const { data } = await api.get(caminho, { signal });

  if (!Array.isArray(data)) {
    throw new Error(
      "O servidor retornou uma lista em formato inválido."
    );
  }

  return data;
}

export async function listarProdutosPdv(signal) {
  const [produtos, promocoes] = await Promise.all([
    consultarLista("/produtos", signal),
    consultarLista("/promocoes/vigentes", signal),
  ]);

  const promocoesPorProduto = new Map();

  for (const promocao of promocoes) {
    if (
      !Number.isSafeInteger(promocao.idProduto) ||
      promocao.idProduto <= 0 ||
      promocoesPorProduto.has(promocao.idProduto) ||
      !Number.isFinite(promocao.precoCheio) ||
      !Number.isFinite(promocao.precoPromocional) ||
      promocao.precoCheio < 0 ||
      promocao.precoPromocional < 0 ||
      paraCentavos(promocao.precoPromocional) >
      paraCentavos(promocao.precoCheio)
    ) {
      throw new Error(
        "O servidor retornou uma promoção com preço inválido.",
      );
    }

    promocoesPorProduto.set(promocao.idProduto, promocao);
  }

  return produtos
    .filter((produto) => produto.ativo !== false)
    .map((produto) => {
      const categoria =
        typeof produto.categoria === "string"
          ? produto.categoria
          : produto.categoria?.categoria;

      return {
        ...produto,
        categoria:
          typeof categoria === "string"
            ? categoria.trim().replace(/\s+/g, "_").toUpperCase()
            : "Sem categoria",
      };
    })
    .filter((produto) => produto.categoria !== "BEBIDA_FRACIONADA")
    .map((produto) => {
      const possuiEstoqueProprio = !["COMBO", "DRINK"].includes(
        produto.categoria,
      );

      const estoque = possuiEstoqueProprio
        ? produto.qtdUnidade
        : null;

      const promocao = promocoesPorProduto.get(produto.idProduto);

      const preco = promocao
        ? promocao.precoPromocional
        : produto.preco;

      const precoOriginal = promocao
        ? promocao.precoCheio
        : produto.preco;

      if (
        !Number.isSafeInteger(produto.idProduto) ||
        produto.idProduto <= 0 ||
        typeof produto.nome !== "string" ||
        !produto.nome.trim() ||
        !Number.isFinite(produto.preco) ||
        produto.preco < 0 ||
        !Number.isFinite(preco) ||
        preco < 0 ||
        (possuiEstoqueProprio && !Number.isSafeInteger(estoque))
      ) {
        throw new Error(
          "Confira os dados do produto " +
          (produto.idProduto ?? "sem identificação") +
          ": nome, preço ou estoque inválido.",
        );
      }

      paraCentavos(preco);
      paraCentavos(precoOriginal);

      return {
        ...produto,
        preco,
        precoOriginal,
        estoque,
        nomePromocao: promocao
          ? promocao.promocao || "Promoção"
          : null,
      };
    });
}

export function listarClientesPdv(signal) {
  return consultarLista("/clientes", signal);
}

export function listarResponsaveisPdv(signal) {
  return consultarLista(
    "/funcionarios/responsaveis",
    signal
  );
}

const FORMAS_PAGAMENTO_API = {
  PIX: "PIX",
  Dinheiro: "DINHEIRO",
  "Cartão de Crédito": "CREDITO",
  "Cartão de Débito": "DEBITO",
};

function inteiroPositivo(valor, campo) {
  const numero = Number(valor);

  if (!Number.isSafeInteger(numero) || numero <= 0) {
    throw new Error("Confira " + campo + ".");
  }

  return numero;
}

function reaisDosCentavos(centavos) {
  if (
    !Number.isSafeInteger(centavos) ||
    centavos < 0
  ) {
    throw new Error(
      "Há um valor monetário inválido na venda."
    );
  }

  return centavos / 100;
}

export async function registrarVendaPdv({
  idCaixa,
  idResponsavel,
  carrinho,
  resumo,
  divisaoAtiva,
  formaPagamento,
  valorRecebido,
  pagamentosDivididos,
  clienteSelecionado,
}) {
  if (resumo?.erro) {
    throw new Error(resumo.erro);
  }

  if (
    !Number.isSafeInteger(resumo?.totalCentavos) ||
    resumo.totalCentavos <= 0
  ) {
    throw new Error(
      "O total da venda precisa ser maior que zero."
    );
  }

  if (
    !Array.isArray(carrinho) ||
    carrinho.length === 0
  ) {
    throw new Error("Adicione produtos ao carrinho.");
  }

  const pagamento = calcularPagamento({
    totalCentavos: resumo.totalCentavos,
    divisaoAtiva,
    formaPagamento,
    valorRecebido,
    pagamentosDivididos,
    clienteSelecionado,
  });

  if (!pagamento.valido) {
    throw new Error(pagamento.erro);
  }

  let pagamentos;

  if (!pagamento.pago) {
    pagamentos = [
      {
        forma: "FIADO",
        valorRecebido: reaisDosCentavos(
          resumo.totalCentavos
        ),
      },
    ];
  } else {
    const linhas = divisaoAtiva
      ? pagamentosDivididos
      : [
        {
          formaPagamento,
          valor:
            formaPagamento === "Dinheiro"
              ? valorRecebido
              : reaisDosCentavos(
                resumo.totalCentavos
              ),
        },
      ];

    pagamentos = linhas.map((linha) => {
      const forma =
        FORMAS_PAGAMENTO_API[linha.formaPagamento];

      if (!forma) {
        throw new Error(
          "Forma de pagamento inválida."
        );
      }

      return {
        forma,
        valorRecebido: reaisDosCentavos(
          paraCentavos(linha.valor)
        ),
      };
    });
  }

  const venda = {
    idCaixa: inteiroPositivo(idCaixa, "o caixa"),
    idFuncionario: inteiroPositivo(
      idResponsavel,
      "o responsável pela venda"
    ),
    idCliente: pagamento.pago
      ? null
      : pagamento.clienteId,
    formaPagamento: pagamentos[0].forma,
    pago: pagamento.pago,
    itens: carrinho.map((item) => ({
      idProduto: inteiroPositivo(
        item.idProduto,
        "o produto"
      ),
      quantidade: inteiroPositivo(
        item.quantidade,
        "a quantidade"
      ),
    })),
    pagamentos,
  };

  const descontoValor = reaisDosCentavos(
    resumo.descontoCentavos
  );

  if (descontoValor > 0) {
    venda.descontoTipo = "VALOR";
    venda.descontoValor = descontoValor;
  }

  const { data } = await api.post(
    "/eventos/venda",
    venda
  );

  return data;
}