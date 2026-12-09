import { useState } from 'react'
import { Package } from 'lucide-react'
import './MiniaturaProduto.css'

// Miniatura da imagem do produto (D-O). Sem URL, ou se a imagem não carregar, mostra um ícone neutro.
// Use com key={url} para a falha não "grudar" quando a URL mudar.
function MiniaturaProduto({ url, tamanho = 32 }) {
  const [falhou, setFalhou] = useState(false)
  const estilo = { width: tamanho, height: tamanho }

  if (!url || falhou) {
    return (
      <span className="miniatura-produto miniatura-produto-vazia" style={estilo} aria-hidden="true">
        <Package size={Math.round(tamanho * 0.55)} />
      </span>
    )
  }
  return (
    <img
      className="miniatura-produto"
      style={estilo}
      src={url}
      alt=""
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFalhou(true)}
    />
  )
}

export default MiniaturaProduto
