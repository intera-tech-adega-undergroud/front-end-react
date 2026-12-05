// Item 20: lista de reposição em texto legível para copiar ou mandar no WhatsApp.
// Cada linha: produto, saldo, mínimo e quanto falta para o mínimo = max(0, mínimo − saldo).

const numero = (valor) => Number(valor ?? 0).toLocaleString('pt-BR')

export const faltaParaMinimo = (item) => Math.max(0, Number(item.minimo ?? 0) - Number(item.saldo ?? 0))

export function textoReposicao(itens) {
  const hoje = new Date().toLocaleDateString('pt-BR')
  const linhas = itens.map((item) =>
    `• ${item.nome}: saldo ${numero(item.saldo)}, mínimo ${numero(item.minimo)}, falta ${numero(faltaParaMinimo(item))}`)
  const total = itens.length
  return [
    `Lista de reposição (${hoje})`,
    `${total} ${total === 1 ? 'produto' : 'produtos'} no mínimo ou abaixo:`,
    '',
    ...linhas,
  ].join('\n')
}

// Link de compartilhamento do WhatsApp (sem API): o usuário escolhe o contato no próprio WhatsApp.
export const linkWhatsApp = (texto) => `https://wa.me/?text=${encodeURIComponent(texto)}`

// Copia para a área de transferência. Em http fora do localhost o navigator.clipboard não existe:
// cai no método antigo (textarea + execCommand). Rejeita se nenhum dos dois funcionar.
export async function copiarTexto(texto) {
  if (navigator.clipboard?.writeText && window.isSecureContext) {
    await navigator.clipboard.writeText(texto)
    return
  }
  const area = document.createElement('textarea')
  area.value = texto
  area.setAttribute('readonly', '')
  area.style.position = 'fixed'
  area.style.opacity = '0'
  document.body.appendChild(area)
  area.select()
  try {
    if (!document.execCommand('copy')) throw new Error('Cópia recusada pelo navegador.')
  } finally {
    document.body.removeChild(area)
  }
}
