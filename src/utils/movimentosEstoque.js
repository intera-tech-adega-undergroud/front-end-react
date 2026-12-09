// Livro de estoque em unidades (D-R/D-S): tipos de MovimentoEstoqueDTO e rótulos das telas.
export const TIPOS_MOVIMENTO_ESTOQUE = {
  ENTRADA: 'Entrada',
  VENDA: 'Venda',
  CANCELAMENTO: 'Cancelamento',
  DEVOLUCAO: 'Devolução',
  PERDA: 'Perda',
  AMOSTRA: 'Amostra',
  AJUSTE: 'Ajuste',
  ABERTURA_GARRAFA: 'Abertura de garrafa',
}

export const rotuloTipoMovimento = (tipo) => TIPOS_MOVIMENTO_ESTOQUE[tipo] ?? tipo ?? '—'

// +3 / −2 (com o sinal de menos tipográfico).
export function deltaComSinal(delta) {
  const valor = Number(delta ?? 0)
  if (valor > 0) return `+${valor.toLocaleString('pt-BR')}`
  if (valor < 0) return `−${Math.abs(valor).toLocaleString('pt-BR')}`
  return '0'
}

export const dataHoraMovimento = (iso) =>
  iso
    ? new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    })
    : '—'

export const autenticacao = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem('tokenAdega')}` },
})
