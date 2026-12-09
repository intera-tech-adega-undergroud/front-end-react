import { paraCentavos } from "./pagamento";

function centavosDaApi(valor) {
  if (
    (typeof valor !== "number" &&
      typeof valor !== "string") ||
    String(valor).trim() === ""
  ) {
    throw new Error(
      "O relatório do caixa tem um valor ausente ou inválido."
    );
  }

  const numero = Number(valor);

  if (!Number.isFinite(numero)) {
    throw new Error(
      "O relatório do caixa tem um valor inválido."
    );
  }

  const centavos = paraCentavos(Math.abs(numero));

  return numero < 0 ? -centavos : centavos;
}

export function adaptarCaixaApi(relatorio) {
  const dados = relatorio?.caixa ?? relatorio;

  if (
    !Number.isSafeInteger(dados?.id) ||
    dados.id <= 0 ||
    !Number.isSafeInteger(dados.idResponsavel) ||
    dados.idResponsavel <= 0 ||
    !["ABERTO", "FECHADO"].includes(dados.status) ||
    !Array.isArray(dados.pagamentos)
  ) {
    throw new Error(
      "O servidor retornou um relatório de caixa inválido."
    );
  }

  const resumo = {
    quantidadeVendas: null,
    fundoInicialCentavos:
      centavosDaApi(dados.fundoInicial),
    sangriasCentavos:
      centavosDaApi(dados.sangrias),
    entradasCentavos:
      centavosDaApi(dados.entradasAdicionais),
    devolucoesCentavos:
      centavosDaApi(dados.devolucoesDinheiro),
    totalVendasCentavos: 0,
    fiadoCentavos: 0,
    trocoCentavos: 0,
    porForma: Object.create(null),
    erro: "",
  };

  for (const pagamento of dados.pagamentos) {
    const aplicado = centavosDaApi(
      pagamento.valorAplicado
    );

    const troco = centavosDaApi(
      pagamento.troco
    );

    if (aplicado < 0 || troco < 0) {
      throw new Error(
        "Há valores negativos nos pagamentos do caixa."
      );
    }

    resumo.totalVendasCentavos += aplicado;
    resumo.trocoCentavos += troco;

    if (pagamento.geraSaldoDevedor === true) {
      resumo.fiadoCentavos += aplicado;
    } else {
      const nome =
        pagamento.descricao || pagamento.forma;

      if (
        typeof nome !== "string" ||
        !nome.trim()
      ) {
        throw new Error(
          "Há uma forma de pagamento sem identificação."
        );
      }

      resumo.porForma[nome] =
        (resumo.porForma[nome] ?? 0) + aplicado;
    }
  }

  resumo.dinheiroEsperadoCentavos =
    dados.valorEsperado !== null &&
    dados.valorEsperado !== undefined
      ? centavosDaApi(dados.valorEsperado)
      : resumo.fundoInicialCentavos +
        centavosDaApi(dados.recebimentosDinheiro) +
        centavosDaApi(dados.recebimentosFiadoDinheiro) +
        resumo.entradasCentavos -
        resumo.sangriasCentavos -
        resumo.devolucoesCentavos;

  const valores = [
    resumo.fundoInicialCentavos,
    resumo.sangriasCentavos,
    resumo.entradasCentavos,
    resumo.devolucoesCentavos,
    resumo.totalVendasCentavos,
    resumo.fiadoCentavos,
    resumo.trocoCentavos,
    resumo.dinheiroEsperadoCentavos,
    ...Object.values(resumo.porForma),
  ];

  if (!valores.every(Number.isSafeInteger)) {
    throw new Error(
      "Os valores do caixa ultrapassam o limite permitido."
    );
  }

  return {
    id: dados.id,
    numero: dados.id,
    status: dados.status,
    operador: {
      id: dados.idResponsavel,
      nome: dados.responsavel,
    },
    fundoInicialCentavos:
      resumo.fundoInicialCentavos,
    resumo,
    fechamento:
      dados.status === "FECHADO"
        ? {
            esperadoCentavos:
              centavosDaApi(dados.valorEsperado),
            informadoCentavos:
              centavosDaApi(dados.valorContado),
            diferencaCentavos:
              centavosDaApi(dados.diferenca),
            motivoDiferenca:
              relatorio?.observacao ?? "",
          }
        : null,
  };
}