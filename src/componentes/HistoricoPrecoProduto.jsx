import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import api from '../services/api'
import './HistoricoPrecoProduto.css'

// Histórico de preços do produto (item 14): GET /produtos/{id}/historico-preco (produtos_preco).
// Datas: as duas ou nenhuma (AAAA-MM-DD). O padrão da tela é o mesmo do back: últimos 90 dias
// (hoje e os 89 anteriores), já preenchido nos campos e enviado.

const ORIGEM = {
  INICIAL: 'Preço inicial',
  APLICACAO: 'Alteração no sistema',
  BANCO: 'Alteração direta no banco',
}

const moeda = (valor) =>
  valor == null
    ? '—'
    : Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const dataHora = (iso) =>
  iso
    ? new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    })
    : '—'

const isoLocal = (data) => {
  const mes = String(data.getMonth() + 1).padStart(2, '0')
  const dia = String(data.getDate()).padStart(2, '0')
  return `${data.getFullYear()}-${mes}-${dia}`
}

function ultimos90Dias() {
  const fim = new Date()
  const inicio = new Date()
  inicio.setDate(inicio.getDate() - 89)
  return { dataInicio: isoLocal(inicio), dataFim: isoLocal(fim) }
}

function mensagemDoErro(erro) {
  const status = erro.response?.status
  if (status === 403) return 'Você não tem permissão para ver o histórico de preços.'
  if (status === 404) return 'Produto não encontrado.'
  return erro.response?.data?.message || 'Não foi possível carregar o histórico de preços.'
}

function HistoricoPrecoProduto({ produto, onFechar }) {
  const [campos, setCampos] = useState(ultimos90Dias)
  const [filtro, setFiltro] = useState(campos)
  const [erroFiltro, setErroFiltro] = useState('')
  const [resultado, setResultado] = useState({ chave: null, linhas: [], erro: null })

  const chave = `${produto.idProduto}|${filtro.dataInicio}|${filtro.dataFim}`

  useEffect(() => {
    let ativo = true
    const params = filtro.dataInicio && filtro.dataFim
      ? { dataInicio: filtro.dataInicio, dataFim: filtro.dataFim }
      : {}

    api.get(`/produtos/${produto.idProduto}/historico-preco`, {
      params,
      headers: { Authorization: `Bearer ${localStorage.getItem('tokenAdega')}` },
    })
      .then((resposta) => {
        if (ativo) setResultado({ chave, linhas: Array.isArray(resposta.data) ? resposta.data : [], erro: null })
      })
      .catch((erro) => {
        console.error(erro)
        if (ativo) setResultado({ chave, linhas: [], erro: mensagemDoErro(erro) })
      })

    return () => { ativo = false }
  }, [chave, produto.idProduto, filtro])

  useEffect(() => {
    const fecharEsc = (evento) => { if (evento.key === 'Escape') onFechar() }
    document.addEventListener('keydown', fecharEsc)
    return () => document.removeEventListener('keydown', fecharEsc)
  }, [onFechar])

  function aplicar(evento) {
    evento.preventDefault()
    const { dataInicio, dataFim } = campos
    if (Boolean(dataInicio) !== Boolean(dataFim)) {
      setErroFiltro('Informe as duas datas ou deixe as duas em branco.')
      return
    }
    if (dataInicio && dataInicio > dataFim) {
      setErroFiltro('A data inicial não pode ser depois da final.')
      return
    }
    setErroFiltro('')
    setFiltro({ dataInicio, dataFim })
  }

  function voltarPadrao() {
    const padrao = ultimos90Dias()
    setCampos(padrao)
    setErroFiltro('')
    setFiltro(padrao)
  }

  const carregando = resultado.chave !== chave
  const { linhas, erro } = resultado

  return createPortal(
    <div className="hp-fundo" onClick={onFechar}>
      <div
        className="hp-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="hp-titulo"
        onClick={(evento) => evento.stopPropagation()}
      >
        <div className="hp-topo">
          <div>
            <h2 id="hp-titulo">Histórico de preços</h2>
            <p>{produto.nome} · preço atual {moeda(produto.preco)}</p>
          </div>
          <button type="button" className="hp-fechar" aria-label="Fechar histórico de preços" onClick={onFechar}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <form className="hp-filtros" onSubmit={aplicar}>
          <label>
            De
            <input
              type="date"
              value={campos.dataInicio}
              onChange={(e) => setCampos((c) => ({ ...c, dataInicio: e.target.value }))}
            />
          </label>
          <label>
            Até
            <input
              type="date"
              value={campos.dataFim}
              onChange={(e) => setCampos((c) => ({ ...c, dataFim: e.target.value }))}
            />
          </label>
          <button type="submit">Filtrar</button>
          <button type="button" className="hp-secundario" onClick={voltarPadrao}>Últimos 90 dias</button>
        </form>
        {erroFiltro && <p className="hp-aviso hp-erro" role="alert">{erroFiltro}</p>}

        {carregando && <p className="hp-info">Carregando…</p>}
        {!carregando && erro && <p className="hp-aviso hp-erro" role="alert">{erro}</p>}
        {!carregando && !erro && linhas.length === 0 && (
          <p className="hp-info">Nenhuma alteração de preço no período.</p>
        )}

        {!carregando && !erro && linhas.length > 0 && (
          <div className="hp-tabela-wrap">
            <table className="hp-tabela">
              <thead>
                <tr>
                  <th>Quando</th>
                  <th className="hp-num">Preço anterior</th>
                  <th className="hp-num">Preço novo</th>
                  <th>Quem</th>
                  <th>Origem</th>
                </tr>
              </thead>
              <tbody>
                {linhas.map((linha, indice) => (
                  <tr key={`${linha.alteradoEm}-${indice}`}>
                    <td>{dataHora(linha.alteradoEm)}</td>
                    <td className="hp-num">{moeda(linha.precoAnterior)}</td>
                    <td className="hp-num">{moeda(linha.precoNovo)}</td>
                    <td>{linha.origem === 'APLICACAO' ? (linha.funcionario ?? '—') : '—'}</td>
                    <td>{ORIGEM[linha.origem] ?? linha.origem ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>,
    document.body,
  )
}

export default HistoricoPrecoProduto
