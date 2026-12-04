import { useEffect, useState } from 'react'
import api from '../services/api'
import DetalheVenda from '../componentes/DetalheVenda'
import { temPermissao } from '../utils/permissoes'
import './HistoricoVendas.css'

// Histórico de vendas: GET /eventos/vendas/paginados (vendas_historico), paginação por cursor.
// O cursor só vale para os filtros com que foi gerado: ao trocar um filtro, recomeça sem cursor.

const LIMITE = 20

const FILTROS_VAZIOS = { idVenda: '', dataInicio: '', dataFim: '', idResponsavel: '', idCaixa: '' }

const ROTULO_STATUS = { CONCLUIDA: 'Concluída', CANCELADA: 'Cancelada' }

const autenticacao = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem('tokenAdega')}` },
})

const moeda = (valor) =>
  valor == null ? '—' : Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const dataHora = (iso) =>
  iso
    ? new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    })
    : '—'

// Só envia os filtros preenchidos.
function parametros(filtros, cursor) {
  const params = { limit: LIMITE }
  if (cursor) params.cursor = cursor
  Object.entries(filtros).forEach(([chave, valor]) => {
    if (valor !== '') params[chave] = valor
  })
  return params
}

function mensagemDoErro(erro) {
  const mensagem = erro.response?.data?.message
  if (mensagem) return mensagem
  if (erro.response?.status === 403) return 'Você não tem permissão para ver o histórico de vendas.'
  return 'Não foi possível carregar o histórico de vendas.'
}

// Lista de vendedores para o filtro. GET /funcionarios (usuarios_ver) inclui inativos, que também
// têm vendas no histórico; sem essa permissão, GET /funcionarios/responsaveis (vendas_registrar),
// que só traz os ativos. Sem nenhuma das duas, o filtro por vendedor não aparece.
function rotaDosVendedores() {
  if (temPermissao('usuarios_ver')) return '/funcionarios'
  if (temPermissao('vendas_registrar')) return '/funcionarios/responsaveis'
  return null
}

// Opções do filtro por caixa: GET /caixas/paginados (vendas_registrar, caixa_abrir_fechar ou caixa_movimentar).
// Sem caixa_abrir_fechar o back devolve só os caixas da própria pessoa. Sem nenhuma das três permissões,
// ou se a listagem falhar, o filtro volta a ser o campo numérico.
const LIMITE_CAIXAS = 100

function podeListarCaixas() {
  return ['vendas_registrar', 'caixa_abrir_fechar', 'caixa_movimentar'].some((codigo) => temPermissao(codigo))
}

function rotuloCaixa(caixa) {
  const data = caixa.abertoEm
    ? new Date(caixa.abertoEm).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : '—'
  return `#${caixa.id} · ${caixa.responsavel ?? '—'} · ${data}${caixa.status === 'ABERTO' ? ' (aberto)' : ''}`
}

function useOpcoesDeCaixa() {
  const habilitado = podeListarCaixas()
  const [estado, setEstado] = useState({ lista: [], nextCursor: null, hasNext: false, falhou: !habilitado })
  const [cursorPedido, setCursorPedido] = useState(null)
  const [carregando, setCarregando] = useState(habilitado)

  useEffect(() => {
    if (!habilitado) return undefined
    let ativo = true
    const params = { limit: LIMITE_CAIXAS, ...(cursorPedido ? { cursor: cursorPedido } : {}) }

    api.get('/caixas/paginados', { ...autenticacao(), params })
      .then((resposta) => {
        if (!ativo) return
        setEstado((atual) => ({
          lista: [...atual.lista, ...resposta.data.content],
          nextCursor: resposta.data.nextCursor,
          hasNext: Boolean(resposta.data.hasNext && resposta.data.nextCursor),
          falhou: false,
        }))
      })
      .catch((erro) => {
        console.error(erro)
        // Na primeira página, volta ao campo numérico; depois, mantém o que já carregou.
        if (ativo) setEstado((atual) => ({ ...atual, hasNext: false, falhou: atual.lista.length === 0 }))
      })
      .finally(() => {
        if (ativo) setCarregando(false)
      })

    return () => { ativo = false }
  }, [habilitado, cursorPedido])

  function carregarMais() {
    if (!estado.nextCursor) return
    setCarregando(true)
    setCursorPedido(estado.nextCursor)
  }

  return { ...estado, carregando, carregarMais }
}

function HistoricoVendas() {
  const [rascunho, setRascunho] = useState(FILTROS_VAZIOS)
  const [filtros, setFiltros] = useState(FILTROS_VAZIOS)
  // cursores[i] = cursor da página i (null na primeira).
  const [cursores, setCursores] = useState([null])
  const [pagina, setPagina] = useState(0)
  const [versao, setVersao] = useState(0)
  const [resultado, setResultado] = useState({ chave: null, dados: null, erro: null })
  const [erroFiltro, setErroFiltro] = useState('')
  const [vendedores, setVendedores] = useState([])
  const [idDetalhe, setIdDetalhe] = useState(null)
  const opcoesCaixa = useOpcoesDeCaixa()

  const rotaVendedores = rotaDosVendedores()
  const cursor = cursores[pagina]
  const chave = JSON.stringify({ filtros, cursor, versao })
  const carregando = resultado.chave !== chave
  const vendas = carregando ? [] : resultado.dados?.content ?? []
  const temProxima = !carregando && Boolean(resultado.dados?.hasNext && resultado.dados?.nextCursor)

  useEffect(() => {
    let ativo = true
    const chaveAtual = JSON.stringify({ filtros, cursor, versao })

    api.get('/eventos/vendas/paginados', { ...autenticacao(), params: parametros(filtros, cursor) })
      .then((resposta) => {
        if (ativo) setResultado({ chave: chaveAtual, dados: resposta.data, erro: null })
      })
      .catch((erro) => {
        console.error(erro)
        if (ativo) setResultado({ chave: chaveAtual, dados: null, erro: mensagemDoErro(erro) })
      })

    return () => { ativo = false }
  }, [filtros, cursor, versao])

  useEffect(() => {
    if (!rotaVendedores) return undefined
    let ativo = true

    api.get(rotaVendedores, autenticacao())
      .then((resposta) => {
        if (!ativo) return
        const lista = resposta.data
          .map((funcionario) => ({ id: funcionario.id, nome: funcionario.nome }))
          .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
        setVendedores(lista)
      })
      .catch((erro) => console.error(erro))

    return () => { ativo = false }
  }, [rotaVendedores])

  function alterarRascunho(campo, valor) {
    setRascunho((atual) => ({ ...atual, [campo]: valor }))
  }

  // Aplica os filtros e recomeça a paginação sem cursor.
  function aplicar(novosFiltros) {
    if (novosFiltros.dataInicio && novosFiltros.dataFim && novosFiltros.dataInicio > novosFiltros.dataFim) {
      setErroFiltro('A data inicial não pode ser depois da data final.')
      return
    }
    setErroFiltro('')
    setFiltros(novosFiltros)
    setCursores([null])
    setPagina(0)
  }

  function filtrar(evento) {
    evento.preventDefault()
    aplicar(rascunho)
  }

  function limpar() {
    setRascunho(FILTROS_VAZIOS)
    aplicar(FILTROS_VAZIOS)
  }

  function proxima() {
    const nextCursor = resultado.dados?.nextCursor
    if (!nextCursor) return
    setCursores((lista) => [...lista.slice(0, pagina + 1), nextCursor])
    setPagina((atual) => atual + 1)
  }

  function anterior() {
    setPagina((atual) => Math.max(0, atual - 1))
  }

  // Depois de um cancelamento no detalhe, atualiza a linha sem recarregar a página.
  function aoAlterarVenda(vendaAtualizada) {
    setResultado((atual) => {
      if (!atual.dados) return atual
      const content = atual.dados.content.map((venda) =>
        venda.id === vendaAtualizada.id ? { ...venda, status: vendaAtualizada.status } : venda)
      return { ...atual, dados: { ...atual.dados, content } }
    })
  }

  const filtrosAtivos = Object.values(filtros).some((valor) => valor !== '')

  return (
    <section className="hv-pagina">
      <header className="hv-cabecalho">
        <h1>Histórico de vendas</h1>
        <p>Da venda mais nova para a mais antiga. Clique em uma venda para ver o detalhe.</p>
      </header>

      <form className="hv-filtros" onSubmit={filtrar}>
        <label>
          Nº da venda
          <input
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            value={rascunho.idVenda}
            onChange={(evento) => alterarRascunho('idVenda', evento.target.value)}
            placeholder="Ex.: 123"
          />
        </label>
        <label>
          De
          <input
            type="date"
            value={rascunho.dataInicio}
            max={rascunho.dataFim || undefined}
            onChange={(evento) => alterarRascunho('dataInicio', evento.target.value)}
          />
        </label>
        <label>
          Até
          <input
            type="date"
            value={rascunho.dataFim}
            min={rascunho.dataInicio || undefined}
            onChange={(evento) => alterarRascunho('dataFim', evento.target.value)}
          />
        </label>
        {rotaVendedores && (
          <label>
            Vendedor
            <select
              value={rascunho.idResponsavel}
              onChange={(evento) => alterarRascunho('idResponsavel', evento.target.value)}
            >
              <option value="">Todos</option>
              {vendedores.map((vendedor) => (
                <option key={vendedor.id} value={vendedor.id}>{vendedor.nome}</option>
              ))}
            </select>
          </label>
        )}
        {opcoesCaixa.falhou ? (
          <label>
            Nº do caixa
            <input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={rascunho.idCaixa}
              onChange={(evento) => alterarRascunho('idCaixa', evento.target.value)}
              placeholder="Ex.: 7"
            />
          </label>
        ) : (
          <div className="hv-campo-caixa">
            <label>
              Caixa
              <select
                className="hv-select-caixa"
                value={rascunho.idCaixa}
                onChange={(evento) => alterarRascunho('idCaixa', evento.target.value)}
              >
                <option value="">{opcoesCaixa.carregando && opcoesCaixa.lista.length === 0 ? 'Carregando…' : 'Todos'}</option>
                {opcoesCaixa.lista.map((caixa) => (
                  <option key={caixa.id} value={caixa.id}>{rotuloCaixa(caixa)}</option>
                ))}
              </select>
            </label>
            {opcoesCaixa.hasNext && (
              <button
                type="button"
                className="hv-link"
                onClick={opcoesCaixa.carregarMais}
                disabled={opcoesCaixa.carregando}
              >
                {opcoesCaixa.carregando ? 'Carregando…' : 'Mostrar caixas mais antigos'}
              </button>
            )}
          </div>
        )}
        <div className="hv-filtros-acoes">
          <button type="submit">Filtrar</button>
          <button type="button" className="hv-secundario" onClick={limpar} disabled={!filtrosAtivos && Object.values(rascunho).every((valor) => valor === '')}>
            Limpar
          </button>
        </div>
      </form>

      {erroFiltro && <div className="hv-aviso hv-erro" role="alert">{erroFiltro}</div>}
      {!carregando && resultado.erro && <div className="hv-aviso hv-erro" role="alert">{resultado.erro}</div>}

      <div className="hv-tabela-wrap">
        <table className="hv-tabela">
          <thead>
            <tr>
              <th>Nº</th>
              <th>Data</th>
              <th>Vendedor</th>
              <th>Caixa</th>
              <th>Pagamento</th>
              <th className="hv-num">Total</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {carregando && (
              <tr><td colSpan="7" className="hv-vazio">Carregando…</td></tr>
            )}
            {!carregando && !resultado.erro && vendas.length === 0 && (
              <tr>
                <td colSpan="7" className="hv-vazio">
                  {filtrosAtivos ? 'Nenhuma venda encontrada com esses filtros.' : 'Nenhuma venda registrada.'}
                </td>
              </tr>
            )}
            {vendas.map((venda) => {
              const cancelada = venda.status === 'CANCELADA'
              return (
                <tr
                  key={venda.id}
                  className={`hv-linha${cancelada ? ' hv-linha-cancelada' : ''}`}
                  onClick={() => setIdDetalhe(venda.id)}
                >
                  <td>
                    <button
                      type="button"
                      className="hv-numero"
                      onClick={(evento) => { evento.stopPropagation(); setIdDetalhe(venda.id) }}
                      aria-label={`Ver detalhe da venda ${venda.id}`}
                    >
                      #{venda.id}
                    </button>
                  </td>
                  <td>{dataHora(venda.dataHora)}</td>
                  <td>{venda.responsavel ?? '—'}</td>
                  <td>{venda.idCaixa != null ? `#${venda.idCaixa}` : '—'}</td>
                  <td>{venda.formaPagamento || '—'}</td>
                  <td className="hv-num">
                    <span className={cancelada ? 'hv-riscado' : ''}>{moeda(venda.total)}</span>
                    {venda.valoresEstimados && <span className="hv-etiqueta" title="Valores estimados na migração">estimado</span>}
                  </td>
                  <td>
                    <span className={`hv-status ${cancelada ? 'hv-status-cancelada' : 'hv-status-concluida'}`}>
                      {ROTULO_STATUS[venda.status] ?? venda.status ?? '—'}
                    </span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <nav className="hv-paginacao" aria-label="Paginação">
        <button type="button" className="hv-secundario" onClick={anterior} disabled={pagina === 0 || carregando}>
          Anterior
        </button>
        <span>Página {pagina + 1}</span>
        <button type="button" className="hv-secundario" onClick={proxima} disabled={!temProxima}>
          Próxima
        </button>
        {!carregando && resultado.erro && (
          <button type="button" className="hv-secundario" onClick={() => setVersao((v) => v + 1)}>
            Tentar de novo
          </button>
        )}
      </nav>

      {idDetalhe != null && (
        <DetalheVenda
          key={idDetalhe}
          idVenda={idDetalhe}
          onFechar={() => setIdDetalhe(null)}
          onAlterada={aoAlterarVenda}
        />
      )}
    </section>
  )
}

export default HistoricoVendas
