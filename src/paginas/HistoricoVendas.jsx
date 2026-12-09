import { useCallback, useEffect, useState } from 'react'
import './HistoricoVendas.css'
import { API_BASE_URL } from '../config/api'

const API_URL = API_BASE_URL
const LIMITE = 20

function formatarData(valor) {
  if (!valor) return '-'
  const data = new Date(valor)
  if (Number.isNaN(data.getTime())) return valor
  return data.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })
}

function HistoricoVendasPage() {
  const [vendas, setVendas] = useState([])
  const [cursorProximo, setCursorProximo] = useState(null)
  const [temMais, setTemMais] = useState(false)
  const [dataInicio, setDataInicio] = useState('')
  const [dataFim, setDataFim] = useState('')
  const [carregando, setCarregando] = useState(false)
  const [erro, setErro] = useState('')

  const buscar = useCallback(async (cursor, anexar) => {
    setCarregando(true)
    setErro('')
    try {
      const token = localStorage.getItem('tokenAdega')
      const params = new URLSearchParams({ limit: String(LIMITE) })
      if (cursor) params.set('cursor', cursor)
      if (dataInicio && dataFim) {
        params.set('dataInicio', dataInicio)
        params.set('dataFim', dataFim)
      }

      const resposta = await fetch(`${API_URL}/eventos/paginados?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
      })

      if (!resposta.ok) {
        const corpo = await resposta.json().catch(() => null)
        throw new Error(corpo?.message || 'Não foi possível carregar o histórico.')
      }

      const pagina = await resposta.json()
      setVendas((atuais) => (anexar ? [...atuais, ...pagina.content] : pagina.content))
      setCursorProximo(pagina.nextCursor)
      setTemMais(pagina.hasNext)
    } catch (e) {
      setErro(e.message)
    } finally {
      setCarregando(false)
    }
  }, [dataInicio, dataFim])

  useEffect(() => {
    buscar(null, false)
  }, [buscar])

  const aplicarFiltro = (evento) => {
    evento.preventDefault()
    if ((dataInicio && !dataFim) || (!dataInicio && dataFim)) {
      setErro('Informe as duas datas do período.')
      return
    }
    buscar(null, false)
  }

  const limparFiltro = () => {
    setDataInicio('')
    setDataFim('')
  }

  return (
    <section className="historico-vendas">
      <header className="historico-cabecalho">
        <h1>Histórico de vendas</h1>
      </header>

      <form className="historico-filtros" onSubmit={aplicarFiltro}>
        <label>
          De
          <input type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} />
        </label>
        <label>
          Até
          <input type="date" value={dataFim} onChange={(e) => setDataFim(e.target.value)} />
        </label>
        <button type="submit" disabled={carregando}>Aplicar</button>
        <button type="button" onClick={limparFiltro} disabled={carregando}>Limpar</button>
      </form>

      {erro && <p className="historico-erro" role="alert">{erro}</p>}

      <div className="historico-tabela-wrapper">
        <table className="historico-tabela">
          <thead>
            <tr>
              <th>Data</th>
              <th>Forma de pagamento</th>
              <th>Pago</th>
              <th>Cliente</th>
              <th>Funcionário</th>
            </tr>
          </thead>
          <tbody>
            {vendas.map((venda) => (
              <tr key={venda.idEvento}>
                <td>{formatarData(venda.dataHoraEvento)}</td>
                <td>{venda.formaPagamento || '-'}</td>
                <td>{venda.pago ? 'Sim' : 'Não'}</td>
                <td>{venda.cliente || 'Balcão'}</td>
                <td>{venda.funcionario || '-'}</td>
              </tr>
            ))}
            {!carregando && vendas.length === 0 && (
              <tr>
                <td colSpan={5} className="historico-vazio">Nenhuma venda encontrada.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {temMais && (
        <button
          type="button"
          className="historico-carregar-mais"
          onClick={() => buscar(cursorProximo, true)}
          disabled={carregando}
        >
          {carregando ? 'Carregando...' : 'Carregar mais'}
        </button>
      )}
    </section>
  )
}

export default HistoricoVendasPage
