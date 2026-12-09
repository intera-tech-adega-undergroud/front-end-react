import { useEffect, useState } from 'react'
import { Check, Copy, MessageCircle } from 'lucide-react'
import { copiarTexto, linkWhatsApp, textoReposicao } from '../utils/listaReposicao'
import './AcoesReposicao.css'

// Item 20: "Copiar lista" e "Compartilhar no WhatsApp" para a lista de reposição (Dashboard e sino).
// Usa a lista inteira recebida, não só a parte visível.
function AcoesReposicao({ itens, compacto = false }) {
  const [feedback, setFeedback] = useState(null) // { tipo: 'ok' | 'erro', texto }

  useEffect(() => {
    if (!feedback) return undefined
    const timer = setTimeout(() => setFeedback(null), feedback.tipo === 'ok' ? 2500 : 5000)
    return () => clearTimeout(timer)
  }, [feedback])

  if (!itens || itens.length === 0) return null
  const texto = textoReposicao(itens)

  async function copiar() {
    try {
      await copiarTexto(texto)
      setFeedback({ tipo: 'ok', texto: 'Lista copiada.' })
    } catch (erro) {
      console.error(erro)
      setFeedback({ tipo: 'erro', texto: 'Não foi possível copiar. Use o WhatsApp ou copie manualmente.' })
    }
  }

  return (
    <div className={`ar-acoes ${compacto ? 'ar-compacto' : ''}`}>
      <button type="button" className="ar-botao" onClick={copiar}>
        {feedback?.tipo === 'ok' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        Copiar lista
      </button>
      <a className="ar-botao" href={linkWhatsApp(texto)} target="_blank" rel="noopener noreferrer">
        <MessageCircle size={14} aria-hidden="true" /> Compartilhar no WhatsApp
      </a>
      <span className={`ar-feedback ${feedback ? `ar-${feedback.tipo}` : ''}`} role="status" aria-live="polite">
        {feedback?.texto ?? ''}
      </span>
    </div>
  )
}

export default AcoesReposicao
