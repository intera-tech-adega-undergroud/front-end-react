import './CursorPagination.css'

// Navegação Anterior / Página N / Próxima para listas com cursor (ver hooks/useCursorPagination).
function CursorPagination({ pagina, temProxima, carregando = false, onAnterior, onProxima, children }) {
  return (
    <nav className="cp-paginacao" aria-label="Paginação">
      <button type="button" onClick={onAnterior} disabled={pagina === 0 || carregando}>
        Anterior
      </button>
      <span>Página {pagina + 1}</span>
      <button type="button" onClick={onProxima} disabled={!temProxima || carregando}>
        Próxima
      </button>
      {children}
    </nav>
  )
}

export default CursorPagination
