// D-O: imagem do produto é uma URL absoluta http/https, até 255 caracteres (o back apara e valida igual).
export const TAMANHO_MAX_IMAGEM = 255

// Retorna a mensagem de erro, ou null se o valor (já aparado) é aceito. Vazio = sem imagem (aceito).
export function erroUrlImagem(valor) {
  const texto = String(valor ?? '').trim()
  if (!texto) return null
  if (texto.length > TAMANHO_MAX_IMAGEM) return `A URL da imagem pode ter até ${TAMANHO_MAX_IMAGEM} caracteres.`
  if (/\s/.test(texto)) return 'A URL da imagem não pode ter espaços.'
  let url
  try {
    url = new URL(texto)
  } catch {
    return 'Informe uma URL completa, começando com http:// ou https://.'
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return 'A URL da imagem precisa começar com http:// ou https://.'
  }
  if (!url.hostname) return 'A URL da imagem precisa ter um endereço (host).'
  return null
}
