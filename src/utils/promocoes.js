// Promoções (D-Q, item 16): rótulos e formatação compartilhados pela tela de promoções e pelo PDV.
// O back é a fonte da verdade do preço: o front só exibe (GET /promocoes/vigentes) e nunca envia preço ou desconto.

export const ALVOS_PROMOCAO = {
  PRODUTO: 'Produto',
  CATEGORIA: 'Categoria',
}

export const TIPOS_BENEFICIO = {
  PERCENTUAL: 'Percentual (%)',
  VALOR: 'Valor (R$ por unidade)',
}

export const moeda = (valor) =>
  Number(valor ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

// "10% de desconto" / "R$ 2,00 de desconto por unidade"
export function rotuloBeneficio(tipo, valor) {
  if (tipo === 'PERCENTUAL') return `${Number(valor ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 })}% de desconto`
  if (tipo === 'VALOR') return `${moeda(valor)} de desconto por unidade`
  return '—'
}

// Data/hora do servidor ("AAAA-MM-DDTHH:MM[:SS]") sem conversão de fuso: mostra exatamente o que o back gravou.
export function dataHoraServidor(texto) {
  if (!texto) return '—'
  const [data, hora = ''] = String(texto).split('T')
  const [ano, mes, dia] = data.split('-')
  return `${dia}/${mes}/${ano}${hora ? ` ${hora.slice(0, 5)}` : ''}`
}

// Prévia do preço com a promoção, com as mesmas regras da venda: PERCENTUAL arredonda o desconto por unidade
// em 2 casas (meio centavo para cima); teto no preço (preço final ≥ 0). Só para a prévia do formulário.
export function previaPrecoPromocional(preco, tipo, valor) {
  const precoCentavos = Math.round(Number(preco ?? 0) * 100)
  const valorNumero = Number(valor)
  if (!Number.isFinite(valorNumero) || valorNumero <= 0 || precoCentavos <= 0) return null
  const descontoCentavos = tipo === 'PERCENTUAL'
    ? Math.floor((precoCentavos * Math.round(valorNumero * 100) + 5000) / 10000)
    : Math.round(valorNumero * 100)
  const aplicado = Math.min(descontoCentavos, precoCentavos)
  if (aplicado <= 0) return null
  return { desconto: aplicado / 100, preco: (precoCentavos - aplicado) / 100 }
}
