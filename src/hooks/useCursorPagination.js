import { useState } from 'react'

// Paginação por cursor (CursorPage do back: content, nextCursor, hasNext, limit).
// Guarda o cursor de cada página visitada para voltar sem refazer a cadeia. O cursor só vale para os
// filtros com que foi gerado: ao trocar um filtro, chame reiniciar() (volta à página 1, sem cursor).
export function useCursorPagination() {
  const [estado, setEstado] = useState({ cursores: [null], pagina: 0 })

  function proxima(nextCursor) {
    if (!nextCursor) return
    setEstado(({ cursores, pagina }) => ({
      cursores: [...cursores.slice(0, pagina + 1), nextCursor],
      pagina: pagina + 1,
    }))
  }

  function anterior() {
    setEstado((atual) => ({ ...atual, pagina: Math.max(0, atual.pagina - 1) }))
  }

  function reiniciar() {
    setEstado({ cursores: [null], pagina: 0 })
  }

  return {
    cursor: estado.cursores[estado.pagina],
    pagina: estado.pagina,
    proxima,
    anterior,
    reiniciar,
  }
}

export default useCursorPagination
