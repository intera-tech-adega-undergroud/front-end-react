export function paraCentavos(valor) {
    const texto = String(valor ?? "").trim();

    if (texto === "") {
        return 0;
    }

    const formatoValido =
        /^(?:\d+(?:[.,]\d{0,2})?|[.,]\d{1,2})$/;

    if (!formatoValido.test(texto)) {
        throw new Error(
            "Informe um valor positivo com até duas casas decimais."
        );
    }

    const textoNormalizado = texto.replace(",", ".");

    const [inteiro, decimal = ""] =
        textoNormalizado.split(".");

    const centavos =
        Number(inteiro || "0") * 100 +
        Number(decimal.padEnd(2, "0"));

    if (!Number.isSafeInteger(centavos)) {
        throw new Error("Valor acima do limite permitido.");
    }

    return centavos;
}

export function formatarDinheiro(centavos) {
    return new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency: "BRL",
    }).format(centavos / 100);
}

export function calcularResumo(
    carrinho,
    desconto,
    podeAplicarDesconto
) {
    let subtotalCentavos = 0;

    try {
        for (const item of carrinho) {
            if (
                !Number.isSafeInteger(item.quantidade) ||
                item.quantidade <= 0
            ) {
                throw new Error(
                    "Confira a quantidade dos produtos."
                );
            }

            subtotalCentavos +=
                paraCentavos(item.preco) * item.quantidade;

            if (!Number.isSafeInteger(subtotalCentavos)) {
                throw new Error(
                    "Total acima do limite permitido."
                );
            }
        }

        const descontoCentavos = podeAplicarDesconto
            ? Math.min(
                paraCentavos(desconto),
                subtotalCentavos
            )
            : 0;

        return {
            subtotalCentavos: subtotalCentavos,
            descontoCentavos: descontoCentavos,
            totalCentavos:
                subtotalCentavos - descontoCentavos,
            erro: "",
        };
    } catch (erro) {
        return {
            subtotalCentavos: subtotalCentavos,
            descontoCentavos: 0,
            totalCentavos: subtotalCentavos,
            erro: erro.message,
        };
    }
}

export function calcularPagamento({
    totalCentavos,
    divisaoAtiva,
    formaPagamento,
    valorRecebido,
    pagamentosDivididos,
    clienteSelecionado,
}) {
    const formasValidas = [
        "PIX",
        "Cartão de Crédito",
        "Cartão de Débito",
        "Dinheiro",
    ];

    const resultado = {
        valido: false,
        erro: "",
        pagamentos: [],
        pago: true,
        clientesID: null,
        totalInformadoCentavos: 0,
        restanteCentavos: totalCentavos,
        excedenteCentavos: 0,
        trocoCentavos: 0,
    };

    try {
        if (
            !Number.isSafeInteger(totalCentavos) ||
            totalCentavos < 0
        ) {
            throw new Error("Confira o total da venda.");
        }

        if (totalCentavos === 0) {
            const valores = divisaoAtiva
                ? pagamentosDivididos.map((pagamento) =>
                    paraCentavos(pagamento.valor)
                )
                : [
                    formaPagamento === "Dinheiro"
                        ? paraCentavos(valorRecebido)
                        : 0,
                ];

            if (valores.some((valor) => valor > 0)) {
                throw new Error(
                    "O total está zerado. Remova os valores de pagamento."
                );
            }

            return {
                ...resultado,
                valido: true,
                restanteCentavos: 0,
            };
        }

        if (!divisaoAtiva && formaPagamento === "Fiado") {
            const clienteId = Number(clienteSelecionado);

            if (
                !Number.isSafeInteger(clienteId) ||
                clienteId <= 0
            ) {
                throw new Error(
                    "Selecione o cliente para registrar o fiado."
                );
            }

            return {
                ...resultado,
                valido: true,
                pago: false,
                clienteId,
                restanteCentavos: 0,
            };
        }

        let linhas;

        if (divisaoAtiva) {
            if (
                pagamentosDivididos.length < 2 ||
                pagamentosDivididos.length > 4
            ) {
                throw new Error(
                    "Use entre duas e quatro formas de pagamento."
                );
            }

            linhas = pagamentosDivididos.map((pagamento) => ({
                formaPagamento: pagamento.formaPagamento,
                recebidoCentavos: paraCentavos(pagamento.valor),
            }));
        } else {
            linhas = [
                {
                    formaPagamento,
                    recebidoCentavos:
                        formaPagamento === "Dinheiro"
                            ? paraCentavos(valorRecebido)
                            : totalCentavos,
                },
            ];
        }

        for (const linha of linhas) {
            if (!formasValidas.includes(linha.formaPagamento)) {
                throw new Error(
                    "Escolha uma forma de pagamento válida."
                );
            }

            resultado.totalInformadoCentavos +=
                linha.recebidoCentavos;

            if (
                !Number.isSafeInteger(
                    resultado.totalInformadoCentavos
                )
            ) {
                throw new Error(
                    "Valor acima do limite permitido."
                );
            }
        }

        resultado.restanteCentavos = Math.max(
            totalCentavos - resultado.totalInformadoCentavos,
            0
        );

        resultado.excedenteCentavos = Math.max(
            resultado.totalInformadoCentavos - totalCentavos,
            0
        );

        if (
            linhas.some((linha) => linha.recebidoCentavos <= 0)
        ) {
            throw new Error(
                "Preencha um valor maior que zero em cada pagamento."
            );
        }

        const dinheiroCentavos = linhas
            .filter(
                (linha) => linha.formaPagamento === "Dinheiro"
            )
            .reduce(
                (soma, linha) => soma + linha.recebidoCentavos,
                0
            );

        if (
            resultado.excedenteCentavos > dinheiroCentavos
        ) {
            throw new Error(
                "PIX e cartões não geram troco. Reduza os valores excedentes."
            );
        }

        if (resultado.restanteCentavos > 0) {
            throw new Error(
                "O valor informado ainda não cobre o total da venda."
            );
        }

        resultado.trocoCentavos =
            resultado.excedenteCentavos;

        let trocoPendente = resultado.trocoCentavos;

        const pagamentos = linhas
            .slice()
            .reverse()
            .map((linha) => {
                const troco =
                    linha.formaPagamento === "Dinheiro"
                        ? Math.min(
                            trocoPendente,
                            linha.recebidoCentavos
                        )
                        : 0;

                trocoPendente -= troco;

                return {
                    ...linha,
                    trocoCentavos: troco,
                    valorCentavos:
                        linha.recebidoCentavos - troco,
                };
            })
            .reverse();

        return {
            ...resultado,
            valido: true,
            pagamentos: pagamentos.filter(
                (pagamento) => pagamento.valorCentavos > 0
            ),
        };
    } catch (erro) {
        return {
            ...resultado,
            erro: erro.message,
        };
    }

}