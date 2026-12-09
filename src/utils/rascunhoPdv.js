const PREFIXO = "understock.pdv.rascunho.";

const FORMAS = [
  "PIX",
  "Dinheiro",
  "Cartão de Crédito",
  "Cartão de Débito",
  "Fiado",
];

function chaveDoOperador(idOperador) {
  const id = Number(idOperador);

  return Number.isSafeInteger(id) && id > 0
    ? PREFIXO + id
    : null;
}

export function carregarRascunhoPdv(idOperador) {
  const chave = chaveDoOperador(idOperador);

  if (!chave) return null;

  try {
    const dados = JSON.parse(sessionStorage.getItem(chave));

    if (
      dados?.versao !== 1 ||
      dados.idOperador !== Number(idOperador) ||
      !Array.isArray(dados.carrinho) ||
      !dados.carrinho.every(
        (item) =>
          Number.isSafeInteger(item?.idProduto) &&
          item.idProduto > 0 &&
          Number.isSafeInteger(item.quantidade) &&
          item.quantidade > 0 &&
          typeof item.nome === "string" &&
          Number.isFinite(item.preco) &&
          item.preco >= 0,
      )
    ) {
      return null;
    }

    const texto = (campo) =>
      typeof dados[campo] === "string" ? dados[campo] : "";

    const parcelas = Array.isArray(dados.pagamentosDivididos)
      ? dados.pagamentosDivididos
          .filter(
            (linha) =>
              linha &&
              FORMAS.includes(linha.formaPagamento) &&
              linha.formaPagamento !== "Fiado" &&
              typeof linha.valor === "string",
          )
          .slice(0, 4)
          .map((linha, id) => ({
            id,
            formaPagamento: linha.formaPagamento,
            valor: linha.valor,
          }))
      : [];

    return {
      carrinho: dados.carrinho,
      formaPagamento: FORMAS.includes(dados.formaPagamento)
        ? dados.formaPagamento
        : "PIX",
      divisaoAtiva: dados.divisaoAtiva === true,
      pagamentosDivididos: parcelas,
      desconto: texto("desconto"),
      valorRecebido: texto("valorRecebido"),
      clienteSelecionado: texto("clienteSelecionado"),
      idResponsavelVenda: texto("idResponsavelVenda"),
      idCaixaVenda: texto("idCaixaVenda"),
      confirmacaoVendaPendente:
        dados.confirmacaoVendaPendente === true,
    };
  } catch {
    return null;
  }
}

export function salvarRascunhoPdv(idOperador, dados) {
  const chave = chaveDoOperador(idOperador);

  if (!chave) return false;

  try {
    if (
      dados.carrinho.length === 0 &&
      !dados.confirmacaoVendaPendente
    ) {
      sessionStorage.removeItem(chave);
    } else {
      sessionStorage.setItem(
        chave,
        JSON.stringify({
          ...dados,
          versao: 1,
          idOperador: Number(idOperador),
        }),
      );
    }

    return true;
  } catch {
    return false;
  }
}

export function apagarRascunhoPdv(idOperador) {
  const chave = chaveDoOperador(idOperador);

  if (!chave) return;

  try {
    sessionStorage.removeItem(chave);
  } catch {
    // Se a remoção falhar, o aviso de pendência continua salvo.
  }
}
