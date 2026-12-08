import api from "./api";
import { paraCentavos } from "../utils/pagamento";

function validarId(valor) {
  const id = Number(valor);

  if (!Number.isSafeInteger(id) || id <= 0) {
    throw new Error(
      "Identificação do caixa ou operador inválida."
    );
  }

  return id;
}

function valorEmReais(valor, campo) {
  if (
    valor === null ||
    valor === undefined ||
    String(valor).trim() === ""
  ) {
    throw new Error("Informe " + campo + ".");
  }

  return paraCentavos(valor) / 100;
}

function prepararTexto(valor, obrigatorio = false) {
  const texto = String(valor ?? "").trim();

  if (obrigatorio && !texto) {
    throw new Error("Informe o motivo.");
  }

  if (texto.length > 255) {
    throw new Error(
      "Use no máximo 255 caracteres no motivo ou observação."
    );
  }

  return texto;
}

export async function listarCaixasAbertos(signal) {
  const { data } = await api.get(
    "/caixas/abertos",
    { signal }
  );

  if (!Array.isArray(data)) {
    throw new Error(
      "O servidor retornou uma lista de caixas inválida."
    );
  }

  return data;
}

export async function consultarCaixa(idCaixa, signal) {
  const id = validarId(idCaixa);

  const { data } = await api.get(
    "/caixas/" + id,
    { signal }
  );

  return data;
}

export async function consultarCaixaDoOperador(
  idOperador,
  signal
) {
  const id = validarId(idOperador);
  const caixas = await listarCaixasAbertos(signal);

  const caixasDoOperador = caixas.filter(
    (caixa) => caixa.idResponsavel === id
  );

  if (caixasDoOperador.length === 0) {
    return null;
  }

  if (caixasDoOperador.length > 1) {
    throw new Error(
      "Há mais de um caixa aberto para este operador. Solicite a conferência."
    );
  }

  return consultarCaixa(
    caixasDoOperador[0].id,
    signal
  );
}

export async function consultarContextoCaixaPdv(idOperador, signal) {
  const id = validarId(idOperador);
  const caixas = await listarCaixasAbertos(signal);

  const listaInvalida = caixas.some(
    (caixa) =>
      !Number.isSafeInteger(caixa?.id) ||
      caixa.id <= 0 ||
      !Number.isSafeInteger(caixa.idResponsavel) ||
      caixa.idResponsavel <= 0 ||
      typeof caixa.responsavel !== "string" ||
      caixa.status !== "ABERTO"
  );

  if (listaInvalida) {
    throw new Error(
      "O servidor retornou dados de caixas inválidos."
    );
  }

  const caixasDoOperador = caixas.filter(
    (caixa) => caixa.idResponsavel === id
  );

  if (caixasDoOperador.length > 1) {
    throw new Error(
      "Há mais de um caixa aberto para este operador. Solicite a conferência."
    );
  }

  const relatorio =
    caixasDoOperador.length === 1
      ? await consultarCaixa(caixasDoOperador[0].id, signal)
      : null;

  return { caixas, relatorio };
}

export async function abrirCaixaApi(valorAbertura) {
  const fundoInicial = valorEmReais(
    valorAbertura,
    "o fundo inicial"
  );

  const { data } = await api.post(
    "/caixas",
    { fundoInicial }
  );

  return data;
}

export async function registrarSangriaApi(
  idCaixa,
  valorInformado,
  motivo
) {
  const id = validarId(idCaixa);

  const valor = valorEmReais(
    valorInformado,
    "o valor da sangria"
  );

  if (valor <= 0) {
    throw new Error(
      "A sangria precisa ser maior que zero."
    );
  }

  const { data } = await api.post(
    "/caixas/" + id + "/sangrias",
    {
      valor,
      motivo: prepararTexto(motivo, true),
    }
  );

  return data;
}

export async function fecharCaixaApi(
  idCaixa,
  valorInformado,
  observacao
) {
  const id = validarId(idCaixa);

  const valorContado = valorEmReais(
    valorInformado,
    "o dinheiro contado"
  );

  const { data } = await api.patch(
    "/caixas/" + id + "/fechar",
    {
      valorContado,
      observacao:
        prepararTexto(observacao) || null,
    }
  );

  return data;
}