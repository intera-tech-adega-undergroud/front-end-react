import { useEffect, useState } from 'react'
import { useLocation, useSearchParams } from 'react-router-dom'
import api from '../services/api'
import CursorPagination from '../componentes/CursorPagination'
import DetalheVenda from '../componentes/DetalheVenda'
import { useCursorPagination } from '../hooks/useCursorPagination'
import { temPermissao } from '../utils/permissoes'
import {
  TIPOS_MOVIMENTO_ESTOQUE,
  autenticacao,
  dataHoraMovimento,
  deltaComSinal,
  rotuloTipoMovimento,
} from '../utils/movimentosEstoque'
import { valorDoMovimento } from '../utils/moeda'
import './HistoricoVendas.css'
import './HistoricoEstoque.css'

// Histórico de estoque (D-S, item 18): GET /estoque/movimentos (estoque_historico), cursor, do mais novo ao
// mais antigo. Filtros idProduto, tipo, dataInicio/dataFim (AAAA-MM-DD) e idFuncionario. Só unidades: o ml
// das garrafas fica em Perdas → Garrafas abertas → Movimentos.
// Abre filtrada por ?idProduto=N (link "Movimentações" em Produtos) ou ?tipo=PERDA (link de Perdas).
// Valor: custoTotal (R$ ou null) só em PERDA/AMOSTRA; null nelas = sem custo cadastrado no momento do registro.

const LIMITE = 20
const FILTROS_VAZIOS = { idProduto: '', tipo: '', dataInicio: '', dataFim: '', idFuncionario: '' }

function filtrosDaUrl(busca) {
  const filtros = { ...FILTROS_VAZIOS }
  const idProduto = busca.get('idProduto')
  if (idProduto && /^\d+$/.test(idProduto)) filtros.idProduto = idProduto
  const tipo = busca.get('tipo')
  if (tipo && TIPOS_MOVIMENTO_ESTOQUE[tipo]) filtros.tipo = tipo
  return filtros
}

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
  if (erro.response?.status === 403) return 'Você não tem permissão para ver o histórico de estoque.'
  return 'Não foi possível carregar o histórico de estoque.'
}

// Mesma regra do histórico de vendas: /funcionarios (usuarios_ver, inclui inativos) ou
// /funcionarios/responsaveis (vendas_registrar). Sem nenhuma, o filtro por funcionário não aparece.
function rotaDosFuncionarios() {
  if (temPermissao('usuarios_ver')) return '/funcionarios'
  if (temPermissao('vendas_registrar')) return '/funcionarios/responsaveis'
  return null
}

function HistoricoEstoque() {
  const [busca] = useSearchParams()
  const [rascunho, setRascunho] = useState(() => filtrosDaUrl(busca))
  const [filtros, setFiltros] = useState(() => filtrosDaUrl(busca))
  const [erroFiltro, setErroFiltro] = useState('')
  const [versao, setVersao] = useState(0)
  const [resultado, setResultado] = useState({ chave: null, dados: null, erro: null })
  const [produtos, setProdutos] = useState(null)
  const [funcionarios, setFuncionarios] = useState([])
  const [idVenda, setIdVenda] = useState(null)
  const paginacao = useCursorPagination()

  const podeVerVenda = temPermissao('vendas_historico')
  const rotaFuncionarios = rotaDosFuncionarios()
  const { cursor } = paginacao
  const chave = JSON.stringify({ filtros, cursor, versao })
  const carregando = resultado.chave !== chave
  const movimentos = carregando ? [] : resultado.dados?.content ?? []
  const temProxima = !carregando && Boolean(resultado.dados?.hasNext && resultado.dados?.nextCursor)

  useEffect(() => {
    let ativo = true
    const chaveAtual = JSON.stringify({ filtros, cursor, versao })
    api.get('/estoque/movimentos', { ...autenticacao(), params: parametros(filtros, cursor) })
      .then((resposta) => {
        if (ativo) setResultado({ chave: chaveAtual, dados: resposta.data, erro: null })
      })
      .catch((erro) => {
        console.error(erro)
        if (ativo) setResultado({ chave: chaveAtual, dados: null, erro: mensagemDoErro(erro) })
      })
    return () => { ativo = false }
  }, [filtros, cursor, versao])

  // Produtos para o filtro (inclui excluídos, que continuam com histórico). Sem produtos_ver ou se falhar,
  // o filtro vira o campo numérico do código.
  useEffect(() => {
    if (!temPermissao('produtos_ver')) return undefined
    let ativo = true
    api.get('/produtos', { ...autenticacao(), params: { incluirInativos: true } })
      .then((resposta) => {
        if (!ativo || !Array.isArray(resposta.data)) return
        setProdutos(resposta.data
          .map((p) => ({ id: p.idProduto, nome: p.nome, inativo: p.ativo === false }))
          .sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR')))
      })
      .catch((erro) => console.error(erro))
    return () => { ativo = false }
  }, [])

  useEffect(() => {
    if (!rotaFuncionarios) return undefined
    let ativo = true
    api.get(rotaFuncionarios, autenticacao())
      .then((resposta) => {
        if (!ativo || !Array.isArray(resposta.data)) return
        setFuncionarios(resposta.data
          .map((f) => ({ id: f.id, nome: f.nome }))
          .sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR')))
      })
      .catch((erro) => console.error(erro))
    return () => { ativo = false }
  }, [rotaFuncionarios])

  function alterarRascunho(campo, valor) {
    setRascunho((atual) => ({ ...atual, [campo]: valor }))
  }

  // O cursor só vale para os filtros com que foi gerado: aplicar recomeça sem cursor.
  function aplicar(novos) {
    if (novos.dataInicio && novos.dataFim && novos.dataInicio > novos.dataFim) {
      setErroFiltro('A data inicial não pode ser depois da data final.')
      return
    }
    if (novos.idProduto !== '' && !/^\d+$/.test(String(novos.idProduto))) {
      setErroFiltro('O código do produto precisa ser um número inteiro.')
      return
    }
    setErroFiltro('')
    setFiltros(novos)
    paginacao.reiniciar()
  }

  function filtrar(evento) {
    evento.preventDefault()
    aplicar(rascunho)
  }

  function limpar() {
    setRascunho(FILTROS_VAZIOS)
    aplicar(FILTROS_VAZIOS)
  }

  const filtrosAtivos = Object.values(filtros).some((valor) => valor !== '')
  const produtoFiltrado = produtos?.find((p) => String(p.id) === String(filtros.idProduto))

  return (
    <section className="hv-pagina">
      <header className="hv-cabecalho">
        <h1>Histórico de estoque</h1>
        <p>
          Entradas, vendas, perdas, amostras e ajustes em unidades, do mais novo para o mais antigo.
          {produtoFiltrado && <> Mostrando <strong>{produtoFiltrado.nome}</strong>.</>}
        </p>
      </header>

      <form className="hv-filtros" onSubmit={filtrar}>
        {produtos ? (
          <label>
            Produto
            <select
              className="he-select-produto"
              value={rascunho.idProduto}
              onChange={(e) => alterarRascunho('idProduto', e.target.value)}
            >
              <option value="">Todos</option>
              {/* Código vindo pela URL de um produto que não está na lista: mantém a opção. */}
              {rascunho.idProduto && !produtos.some((p) => String(p.id) === String(rascunho.idProduto)) && (
                <option value={rascunho.idProduto}>Produto #{rascunho.idProduto}</option>
              )}
              {produtos.map((p) => (
                <option key={p.id} value={p.id}>{p.nome}{p.inativo ? ' (inativo)' : ''}</option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            Cód. do produto
            <input
              type="number"
              min="1"
              step="1"
              inputMode="numeric"
              value={rascunho.idProduto}
              onChange={(e) => alterarRascunho('idProduto', e.target.value)}
              placeholder="Ex.: 12"
            />
          </label>
        )}
        <label>
          Tipo
          <select value={rascunho.tipo} onChange={(e) => alterarRascunho('tipo', e.target.value)}>
            <option value="">Todos</option>
            {Object.entries(TIPOS_MOVIMENTO_ESTOQUE).map(([codigo, rotulo]) => (
              <option key={codigo} value={codigo}>{rotulo}</option>
            ))}
          </select>
        </label>
        <label>
          De
          <input
            type="date"
            value={rascunho.dataInicio}
            max={rascunho.dataFim || undefined}
            onChange={(e) => alterarRascunho('dataInicio', e.target.value)}
          />
        </label>
        <label>
          Até
          <input
            type="date"
            value={rascunho.dataFim}
            min={rascunho.dataInicio || undefined}
            onChange={(e) => alterarRascunho('dataFim', e.target.value)}
          />
        </label>
        {rotaFuncionarios && (
          <label>
            Funcionário
            <select value={rascunho.idFuncionario} onChange={(e) => alterarRascunho('idFuncionario', e.target.value)}>
              <option value="">Todos</option>
              {funcionarios.map((f) => (
                <option key={f.id} value={f.id}>{f.nome}</option>
              ))}
            </select>
          </label>
        )}
        <div className="hv-filtros-acoes">
          <button type="submit">Filtrar</button>
          <button
            type="button"
            className="hv-secundario"
            onClick={limpar}
            disabled={!filtrosAtivos && Object.values(rascunho).every((valor) => valor === '')}
          >
            Limpar
          </button>
        </div>
      </form>

      {erroFiltro && <div className="hv-aviso hv-erro" role="alert">{erroFiltro}</div>}
      {!carregando && resultado.erro && <div className="hv-aviso hv-erro" role="alert">{resultado.erro}</div>}

      <div className="hv-tabela-wrap">
        <table className="hv-tabela he-tabela">
          <thead>
            <tr>
              <th>Data</th>
              <th>Produto</th>
              <th>Tipo</th>
              <th className="hv-num">Qtd.</th>
              <th className="hv-num">Saldo antes</th>
              <th className="hv-num">Saldo depois</th>
              <th className="hv-num">Valor</th>
              <th>Responsável</th>
              <th>Motivo</th>
              <th>Venda</th>
            </tr>
          </thead>
          <tbody>
            {carregando && (
              <tr><td colSpan="10" className="hv-vazio">Carregando…</td></tr>
            )}
            {!carregando && !resultado.erro && movimentos.length === 0 && (
              <tr>
                <td colSpan="10" className="hv-vazio">
                  {filtrosAtivos ? 'Nenhuma movimentação encontrada com esses filtros.' : 'Nenhuma movimentação registrada.'}
                </td>
              </tr>
            )}
            {movimentos.map((movimento) => {
              const delta = Number(movimento.delta ?? 0)
              const valor = valorDoMovimento(movimento.tipo, movimento.custoTotal)
              return (
                <tr key={movimento.id}>
                  <td className="he-data">{dataHoraMovimento(movimento.criadoEm)}</td>
                  <td>
                    {movimento.produto?.nome ?? '—'}
                    {movimento.produto?.idProduto != null && (
                      <span className="he-codigo">#{movimento.produto.idProduto}</span>
                    )}
                  </td>
                  <td><span className={`he-tipo he-tipo-${String(movimento.tipo).toLowerCase()}`}>{rotuloTipoMovimento(movimento.tipo)}</span></td>
                  <td className={`hv-num he-delta ${delta > 0 ? 'he-positivo' : delta < 0 ? 'he-negativo' : ''}`}>
                    {deltaComSinal(delta)}
                  </td>
                  <td className="hv-num">{movimento.saldoAnterior ?? '—'}</td>
                  <td className="hv-num">{movimento.saldoPosterior ?? '—'}</td>
                  <td className="hv-num he-valor" title={valor.title}>{valor.texto}</td>
                  <td>{movimento.responsavel?.nome ?? '—'}</td>
                  <td className="he-motivo">{movimento.motivo || '—'}</td>
                  <td>
                    {movimento.idEvento == null ? '—' : podeVerVenda ? (
                      <button
                        type="button"
                        className="hv-numero"
                        onClick={() => setIdVenda(movimento.idEvento)}
                        aria-label={`Ver detalhe da venda ${movimento.idEvento}`}
                      >
                        #{movimento.idEvento}
                      </button>
                    ) : `#${movimento.idEvento}`}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <CursorPagination
        pagina={paginacao.pagina}
        temProxima={temProxima}
        carregando={carregando}
        onAnterior={paginacao.anterior}
        onProxima={() => paginacao.proxima(resultado.dados?.nextCursor)}
      >
        {!carregando && resultado.erro && (
          <button type="button" onClick={() => setVersao((v) => v + 1)}>Tentar de novo</button>
        )}
      </CursorPagination>

      {idVenda != null && (
        <DetalheVenda
          key={idVenda}
          idVenda={idVenda}
          onFechar={() => setIdVenda(null)}
          onAlterada={() => setVersao((v) => v + 1)}
        />
      )}
    </section>
  )
}

// Recomeça a tela quando a URL muda (ex.: menu sem filtro estando em ?idProduto=N).
function HistoricoEstoqueRota() {
  const { search } = useLocation()
  return <HistoricoEstoque key={search} />
}

export default HistoricoEstoqueRota
