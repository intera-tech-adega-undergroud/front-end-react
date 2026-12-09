// Moeda (R$) e valor das perdas nos livros de estoque (etapa 3 do valor das perdas).
// Usado só nas telas de perdas/estoque (Perdas, HistoricoEstoque, GarrafasAbertas); as demais têm o próprio formatador.

export const moeda = (valor) =>
  valor == null ? '—' : Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const TIPOS_COM_VALOR = ['PERDA', 'AMOSTRA']

// Coluna "Valor" de um movimento: custoTotal só existe em PERDA/AMOSTRA. null nesses tipos = sem custo cadastrado
// no momento do registro (com title explicando); nos demais tipos, só "—".
export function valorDoMovimento(tipo, custoTotal) {
  if (!TIPOS_COM_VALOR.includes(tipo)) return { texto: '—', title: undefined }
  if (custoTotal == null) return { texto: '—', title: 'Sem custo cadastrado no momento do registro' }
  return { texto: moeda(custoTotal), title: undefined }
}
