import { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import Estado from '../componentes/Estado'
import api from '../services/api'
import { temPermissao } from '../utils/permissoes'
import './Caixas.css'

const autenticacao = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem('tokenAdega')}` },
})

// Valores do resumo vêm null fora do fechamento: mostra "—" em vez de R$ 0,00.
const moeda = (valor) =>
  valor == null
    ? '—'
    : Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const dataHora = (iso) =>
  iso
    ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '—'

// Usa a mensagem do back (corpo { timestamp, message }); o texto padrão só entra quando ela não vem.
const mensagemDoErro = (erro, padrao) => {
  const mensagem = erro.response?.data?.message
  if (mensagem) return mensagem
  if (erro.response?.status === 403) return 'Seu usuário não tem permissão para esta ação.'
  return padrao
}

// Movimentos manuais do caixa: POST /caixas/{id}/sangrias e /caixas/{id}/entradas, corpo { valor, motivo }.
const MOVIMENTOS = {
  sangria: {
    rota: 'sangrias',
    titulo: 'Sangria',
    texto: 'Retirada de dinheiro da gaveta. Não pode passar do dinheiro em caixa.',
  },
  entrada: {
    rota: 'entradas',
    titulo: 'Entrada adicional',
    texto: 'Dinheiro colocado na gaveta fora de uma venda (ex.: reforço de troco).',
  },
}

// Diferença do fechamento (contado − esperado): falta = perigo, sobra = alerta, zero = sucesso.
const classeDiferenca = (diferenca) => {
  if (diferenca == null) return ''
  if (diferenca < 0) return 'texto-perigo'
  if (diferenca > 0) return 'texto-alerta'
  return 'texto-sucesso'
}

const ROTULO_MOVIMENTO = {
  SANGRIA: 'Sangria',
  ENTRADA_ADICIONAL: 'Entrada adicional',
  DEVOLUCAO_DINHEIRO: 'Devolução em dinheiro',
}

function Caixas() {
  const [caixas, setCaixas] = useState([])
  const [versao, setVersao] = useState(0)
  const [aviso, setAviso] = useState(null)
  const [fundoInicial, setFundoInicial] = useState('')
  // modal = { tipo: 'fechar' | 'sangria' | 'entrada', caixa }
  const [modal, setModal] = useState(null)
  const [valor, setValor] = useState('')
  const [texto, setTexto] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erroModal, setErroModal] = useState('')
  const [resumo, setResumo] = useState(null)
  const [idRelatorio, setIdRelatorio] = useState(null)

  // A rota aceita caixa_abrir_fechar OU caixa_movimentar; cada ação confere a sua.
  const podeAbrirFechar = temPermissao('caixa_abrir_fechar')
  const podeMovimentar = temPermissao('caixa_movimentar')
  const idLogado = Number(localStorage.getItem('idFuncionario'))
  // GET /caixas/{id}: com caixa_abrir_fechar vê qualquer caixa; os demais, só o próprio (403 nos outros).
  const podeVerRelatorio = (caixa) => podeAbrirFechar || caixa.idResponsavel === idLogado
  const meuCaixa = caixas.find((caixa) => caixa.idResponsavel === idLogado)

  useEffect(() => {
    let ativo = true

    api.get('/caixas/abertos', autenticacao())
      .then((resposta) => {
        if (ativo) setCaixas(resposta.data)
      })
      .catch((erro) => {
        console.error(erro)
        // 403: GET /caixas/abertos exige vendas_registrar ou caixa_abrir_fechar; só caixa_movimentar não basta.
        if (ativo) setAviso({ tipo: 'erro', texto: mensagemDoErro(erro, 'Não foi possível carregar os caixas.') })
      })

    return () => { ativo = false }
  }, [versao])

  const recarregar = () => setVersao((v) => v + 1)

  async function abrirCaixa(evento) {
    evento.preventDefault()
    setEnviando(true)
    setAviso(null)
    try {
      await api.post('/caixas', { fundoInicial: Number(fundoInicial) }, autenticacao())
      setFundoInicial('')
      setResumo(null)
      setAviso({ tipo: 'ok', texto: 'Caixa aberto. Já pode ser escolhido na frente de caixa.' })
      recarregar()
    } catch (erro) {
      setAviso({ tipo: 'erro', texto: mensagemDoErro(erro, 'Não foi possível abrir o caixa.') })
    } finally {
      setEnviando(false)
    }
  }

  function abrirModal(tipo, caixa) {
    setModal({ tipo, caixa })
    setValor('')
    setTexto('')
    setErroModal('')
    setAviso(null)
  }

  async function fecharCaixa() {
    const resposta = await api.patch(
      `/caixas/${modal.caixa.id}/fechar`,
      { valorContado: Number(valor), observacao: texto.trim() || null },
      autenticacao(),
    )
    setResumo(resposta.data)
    // Se este terminal estava usando o caixa fechado, a escolha não vale mais.
    if (localStorage.getItem('caixaPdv') === String(resposta.data.id)) localStorage.removeItem('caixaPdv')
  }

  async function registrarMovimento() {
    const movimento = MOVIMENTOS[modal.tipo]
    const resposta = await api.post(
      `/caixas/${modal.caixa.id}/${movimento.rota}`,
      { valor: Number(valor), motivo: texto.trim() },
      autenticacao(),
    )
    const registrado = resposta.data
    setAviso({
      tipo: 'ok',
      texto: `${movimento.titulo} de ${moeda(registrado.valor)} registrada no caixa de ${modal.caixa.responsavel}`
        + ` por ${registrado.funcionario} às ${dataHora(registrado.criadoEm)}.`,
    })
  }

  async function confirmarModal(evento) {
    evento.preventDefault()
    setEnviando(true)
    setErroModal('')
    const ehFechamento = modal.tipo === 'fechar'
    try {
      if (ehFechamento) await fecharCaixa()
      else await registrarMovimento()
      setModal(null)
      recarregar()
    } catch (erro) {
      const status = erro.response?.status
      if (ehFechamento) {
        setModal(null)
        setAviso({ tipo: 'erro', texto: mensagemDoErro(erro, 'Não foi possível fechar o caixa.') })
        recarregar()
      } else {
        // Sangria/entrada: o erro aparece no próprio formulário (403, 404, 409 caixa fechado ou
        // sangria maior que o dinheiro em caixa), para corrigir o valor ou cancelar.
        setErroModal(mensagemDoErro(erro, 'Não foi possível registrar o movimento.'))
        if (status === 404 || status === 409) recarregar()
      }
    } finally {
      setEnviando(false)
    }
  }

  return (
    <section className="pagina cx-pagina">
      <header className="cabecalho-pagina">
        <div>
        <h1>{podeAbrirFechar ? 'Abrir e fechar caixa' : 'Caixas abertos'}</h1>
        <p>
          {podeAbrirFechar
            ? 'Vários caixas podem ficar abertos ao mesmo tempo, mas cada pessoa abre um por vez. '
              + 'A frente de caixa pede para escolher em qual vender.'
            : 'Registre sangrias e entradas adicionais nos caixas abertos.'}
        </p>
        </div>
      </header>

      {aviso && (
        <div className={`aviso ${aviso.tipo === 'ok' ? 'aviso-sucesso' : 'aviso-perigo'}`} role={aviso.tipo === 'ok' ? 'status' : 'alert'}>
          {aviso.texto}
        </div>
      )}

      {resumo && (
        <div className="cx-resumo" role="status">
          <div className="cx-resumo-topo">
            <h2>Caixa de {resumo.responsavel} fechado</h2>
            <div className="grupo-acoes">
              {podeVerRelatorio(resumo) && (
                <button type="button" className="btn-secundario btn-pequeno" onClick={() => setIdRelatorio(resumo.id)}>
                  Ver movimentos
                </button>
              )}
              <button type="button" className="btn-icone" onClick={() => setResumo(null)} aria-label="Ocultar resumo">
                <X size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
          <ResumoCaixa caixa={resumo} />
        </div>
      )}

      {podeAbrirFechar && (!meuCaixa ? (
        <form className="cartao cx-form" onSubmit={abrirCaixa}>
          <label className="campo">
            Fundo inicial (troco) em R$
            <input
              type="number"
              min="0"
              step="0.01"
              required
              value={fundoInicial}
              onChange={(evento) => setFundoInicial(evento.target.value)}
              placeholder="0,00"
            />
          </label>
          <button type="submit" className="btn-primario" disabled={enviando || fundoInicial === ''}>Abrir meu caixa</button>
        </form>
      ) : (
        <p className="texto-suave cx-info">Você já tem um caixa aberto. Feche-o para abrir outro.</p>
      ))}

      <section className="cx-abertos" aria-label="Caixas abertos">
        {caixas.length === 0 ? (
          <div className="cartao">
            <Estado titulo="Nenhum caixa aberto." />
          </div>
        ) : (
          caixas.map((caixa) => (
            <article key={caixa.id} className="cartao cx-cartao">
              <div className="cx-cartao-topo">
                <h2>Caixa de {caixa.responsavel}{caixa.idResponsavel === idLogado ? ' (você)' : ''}</h2>
                <span className="selo selo-sucesso">Aberto</span>
              </div>
              <dl className="cx-cartao-dados">
                <div><dt>Fundo inicial</dt><dd>{moeda(caixa.fundoInicial)}</dd></div>
                <div><dt>Aberto em</dt><dd>{dataHora(caixa.abertoEm)}</dd></div>
              </dl>
              <div className="grupo-acoes cx-cartao-acoes">
                {podeVerRelatorio(caixa) && (
                  <button type="button" className="btn-secundario btn-pequeno" onClick={() => setIdRelatorio(caixa.id)}>
                    Relatório
                  </button>
                )}
                {podeMovimentar && (
                  <>
                    <button type="button" className="btn-secundario btn-pequeno" onClick={() => abrirModal('sangria', caixa)}>
                      Sangria
                    </button>
                    <button type="button" className="btn-secundario btn-pequeno" onClick={() => abrirModal('entrada', caixa)}>
                      Entrada
                    </button>
                  </>
                )}
                {podeAbrirFechar && (
                  <button type="button" className="btn-perigo-suave btn-pequeno cx-fechar" onClick={() => abrirModal('fechar', caixa)}>
                    Fechar
                  </button>
                )}
              </div>
            </article>
          ))
        )}
      </section>

      <CaixasFechados
        versao={versao}
        verTodos={podeAbrirFechar}
        onAbrirRelatorio={(idCaixa) => setIdRelatorio(idCaixa)}
      />

      {modal && (
        <div className="modal-camada" role="dialog" aria-modal="true" aria-label={tituloDoModal(modal)}>
          <form className="modal cx-modal" onSubmit={confirmarModal}>
            <h2 className="modal-titulo">{tituloDoModal(modal)}</h2>
            {modal.tipo === 'fechar' ? (
              <>
                <p className="modal-subtitulo">Conte o dinheiro da gaveta e informe o total. O sistema compara com o esperado.</p>
                <label className="campo">
                  Valor contado em dinheiro (R$)
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    required
                    autoFocus
                    value={valor}
                    onChange={(evento) => setValor(evento.target.value)}
                  />
                </label>
                <label className="campo">
                  Observação (opcional)
                  <input
                    type="text"
                    maxLength="255"
                    value={texto}
                    onChange={(evento) => setTexto(evento.target.value)}
                  />
                </label>
              </>
            ) : (
              <>
                <p className="modal-subtitulo">{MOVIMENTOS[modal.tipo].texto}</p>
                <label className="campo">
                  Valor (R$)
                  <input
                    type="number"
                    min="0.01"
                    step="0.01"
                    required
                    autoFocus
                    value={valor}
                    onChange={(evento) => setValor(evento.target.value)}
                  />
                </label>
                <label className="campo">
                  Motivo
                  <input
                    type="text"
                    maxLength="255"
                    required
                    value={texto}
                    onChange={(evento) => setTexto(evento.target.value)}
                  />
                </label>
              </>
            )}
            {erroModal && <div className="aviso aviso-perigo" role="alert">{erroModal}</div>}
            <div className="modal-acoes">
              <button type="button" className="btn-secundario" onClick={() => setModal(null)}>Cancelar</button>
              <button
                type="submit"
                className="btn-primario"
                disabled={enviando || valor === ''
                  || (modal.tipo !== 'fechar' && (Number(valor) <= 0 || texto.trim() === ''))}
              >
                {modal.tipo === 'fechar' ? 'Fechar caixa' : 'Registrar'}
              </button>
            </div>
          </form>
        </div>
      )}

      {idRelatorio != null && <RelatorioCaixa idCaixa={idRelatorio} onFechar={() => setIdRelatorio(null)} />}
    </section>
  )
}

// Caixas fechados: GET /caixas/paginados?status=FECHADO, paginação por cursor, filtro pela data de abertura.
// Sem caixa_abrir_fechar o back devolve só os caixas da própria pessoa.
// "versao" muda quando um caixa é fechado nesta tela, para ele entrar na lista.
const LIMITE_FECHADOS = 10

function CaixasFechados({ versao, verTodos, onAbrirRelatorio }) {
  const [rascunho, setRascunho] = useState({ dataInicio: '', dataFim: '' })
  const [filtros, setFiltros] = useState({ dataInicio: '', dataFim: '' })
  const [cursores, setCursores] = useState([null])
  const [pagina, setPagina] = useState(0)
  const [resultado, setResultado] = useState({ chave: null, dados: null, erro: null })
  const [erroFiltro, setErroFiltro] = useState('')

  const cursor = cursores[pagina]
  const chave = JSON.stringify({ filtros, cursor, versao })
  const carregando = resultado.chave !== chave
  const lista = carregando ? [] : resultado.dados?.content ?? []
  const temProxima = !carregando && Boolean(resultado.dados?.hasNext && resultado.dados?.nextCursor)

  useEffect(() => {
    let ativo = true
    const chaveAtual = JSON.stringify({ filtros, cursor, versao })
    const params = { status: 'FECHADO', limit: LIMITE_FECHADOS }
    if (cursor) params.cursor = cursor
    if (filtros.dataInicio) params.dataInicio = filtros.dataInicio
    if (filtros.dataFim) params.dataFim = filtros.dataFim

    api.get('/caixas/paginados', { ...autenticacao(), params })
      .then((resposta) => {
        if (ativo) setResultado({ chave: chaveAtual, dados: resposta.data, erro: null })
      })
      .catch((erro) => {
        console.error(erro)
        if (ativo) {
          setResultado({ chave: chaveAtual, dados: null, erro: mensagemDoErro(erro, 'Não foi possível carregar os caixas fechados.') })
        }
      })

    return () => { ativo = false }
  }, [filtros, cursor, versao])

  // Novo filtro: recomeça sem cursor (o back recusa cursor gerado com outros filtros).
  function filtrar(evento) {
    evento.preventDefault()
    if (rascunho.dataInicio && rascunho.dataFim && rascunho.dataInicio > rascunho.dataFim) {
      setErroFiltro('A data inicial não pode ser depois da data final.')
      return
    }
    setErroFiltro('')
    setFiltros(rascunho)
    setCursores([null])
    setPagina(0)
  }

  function proxima() {
    const nextCursor = resultado.dados?.nextCursor
    if (!nextCursor) return
    setCursores((atual) => [...atual.slice(0, pagina + 1), nextCursor])
    setPagina((atual) => atual + 1)
  }

  return (
    <section className="cx-fechados">
      <div className="cx-fechados-topo">
        <div>
          <h2>Caixas fechados</h2>
          <p className="texto-suave cx-info">
            {verTodos ? 'Todos os caixas, do mais novo para o mais antigo.' : 'Somente os seus caixas.'} A data
            filtra pela abertura do caixa.
          </p>
        </div>
        <form className="filtros-linha cx-form-compacto" onSubmit={filtrar}>
          <label className="campo">
            Aberto de
            <input
              type="date"
              value={rascunho.dataInicio}
              max={rascunho.dataFim || undefined}
              onChange={(evento) => setRascunho((atual) => ({ ...atual, dataInicio: evento.target.value }))}
            />
          </label>
          <label className="campo">
            até
            <input
              type="date"
              value={rascunho.dataFim}
              min={rascunho.dataInicio || undefined}
              onChange={(evento) => setRascunho((atual) => ({ ...atual, dataFim: evento.target.value }))}
            />
          </label>
          <button type="submit" className="btn-secundario">Filtrar</button>
        </form>
      </div>

      {erroFiltro && <div className="aviso aviso-perigo" role="alert">{erroFiltro}</div>}
      {!carregando && resultado.erro && <div className="aviso aviso-perigo" role="alert">{resultado.erro}</div>}

      <div className="tabela-wrap">
        <table className="tabela">
          <thead>
            <tr>
              <th>Caixa</th>
              <th>Aberto</th>
              <th>Fechado</th>
              <th className="num">Esperado</th>
              <th className="num">Contado</th>
              <th className="num">Diferença</th>
              <th className="acoes">Ações</th>
            </tr>
          </thead>
          <tbody>
            {carregando && <tr><td colSpan="7" className="cx-vazio">Carregando…</td></tr>}
            {!carregando && !resultado.erro && lista.length === 0 && (
              <tr><td colSpan="7" className="cx-vazio">Nenhum caixa fechado encontrado.</td></tr>
            )}
            {lista.map((caixa) => {
              const diferenca = caixa.diferenca == null ? null : Number(caixa.diferenca)
              return (
                <tr key={caixa.id}>
                  <td>#{caixa.id} · {caixa.responsavel ?? '—'}</td>
                  <td>{dataHora(caixa.abertoEm)}</td>
                  <td>{dataHora(caixa.fechadoEm)}</td>
                  <td className="num">{moeda(caixa.valorEsperado)}</td>
                  <td className="num">{moeda(caixa.valorContado)}</td>
                  <td className={`num cx-diferenca ${classeDiferenca(diferenca)}`}>
                    {moeda(caixa.diferenca)}
                  </td>
                  <td className="acoes">
                    <button type="button" className="btn-secundario btn-pequeno" onClick={() => onAbrirRelatorio(caixa.id)}>
                      Relatório
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <nav className="paginacao cx-paginacao" aria-label="Paginação dos caixas fechados">
        <button type="button" onClick={() => setPagina((atual) => Math.max(0, atual - 1))} disabled={pagina === 0 || carregando}>
          Anterior
        </button>
        <span className="texto-suave">Página {pagina + 1}</span>
        <button type="button" onClick={proxima} disabled={!temProxima}>
          Próxima
        </button>
      </nav>
    </section>
  )
}

function tituloDoModal(modal) {
  const nome = `caixa de ${modal.caixa.responsavel}`
  return modal.tipo === 'fechar' ? `Fechar ${nome}` : `${MOVIMENTOS[modal.tipo].titulo} — ${nome}`
}

// Resumo de um CaixaDTO completo (vw_caixa_resumo). Com o caixa aberto, esperado/contado/diferença vêm null.
function ResumoCaixa({ caixa }) {
  const aberto = caixa.status === 'ABERTO'
  const diferenca = caixa.diferenca == null ? null : Number(caixa.diferenca)
  const pagamentos = caixa.pagamentos ?? []
  const fiado = pagamentos.filter((pagamento) => pagamento.geraSaldoDevedor)
  const totalFiado = fiado.reduce((soma, pagamento) => soma + Number(pagamento.valorAplicado ?? 0), 0)
  // D-J: descontos das vendas CONCLUIDAS do caixa. Só aparece quando houve desconto (0/null some).
  const totalDescontos = Number(caixa.totalDescontos ?? 0)
  const vendasComDesconto = Number(caixa.quantidadeVendasComDesconto ?? 0)
  // D-V (016): recebimentosDinheiro/Eletronicos e pagamentos são SÓ de vendas; o fiado recebido no caixa vem
  // nestes dois campos (null em caixa sem resumo). O fiado em dinheiro entra uma vez no esperado (pela view).
  const fiadoDinheiro = Number(caixa.recebimentosFiadoDinheiro ?? 0)
  const fiadoEletronico = Number(caixa.recebimentosFiadoEletronicos ?? 0)
  const temFiadoRecebido = fiadoDinheiro > 0 || fiadoEletronico > 0
  // Conferência: as parcelas da gaveta somam o esperado do back? (só caixa fechado, que traz valorEsperado)
  const esperadoTela = [caixa.fundoInicial, caixa.recebimentosDinheiro, caixa.recebimentosFiadoDinheiro, caixa.entradasAdicionais]
    .reduce((soma, valor) => soma + Number(valor ?? 0), 0)
    - Number(caixa.sangrias ?? 0) - Number(caixa.devolucoesDinheiro ?? 0)
  const esperadoNaoBate = !aberto && caixa.valorEsperado != null
    && Math.abs(esperadoTela - Number(caixa.valorEsperado)) >= 0.005

  return (
    <>
      <p className="texto-suave cx-periodo">
        Aberto {dataHora(caixa.abertoEm)}{caixa.fechadoEm && ` · fechado ${dataHora(caixa.fechadoEm)}`}
        {aberto && ' · valores parciais'}
      </p>

      <div className="cx-resumo-colunas">
        <section className="cartao cx-resumo-cartao">
          <h3>Dinheiro na gaveta</h3>
          <dl className="cx-conta">
            <div><dt>Fundo inicial</dt><dd>{moeda(caixa.fundoInicial)}</dd></div>
            <div><dt>+ Vendas em dinheiro</dt><dd>{moeda(caixa.recebimentosDinheiro)}</dd></div>
            {fiadoDinheiro > 0 && (
              <div className="cx-fiado-recebido">
                <dt>+ Fiado recebido em dinheiro</dt><dd>{moeda(caixa.recebimentosFiadoDinheiro)}</dd>
              </div>
            )}
            <div><dt>+ Entradas adicionais</dt><dd>{moeda(caixa.entradasAdicionais)}</dd></div>
            <div><dt>− Sangrias</dt><dd>{moeda(caixa.sangrias)}</dd></div>
            <div><dt>− Devoluções em dinheiro</dt><dd>{moeda(caixa.devolucoesDinheiro)}</dd></div>
            {aberto ? (
              <div className="cx-conta-total">
                <dt>Esperado / contado</dt><dd>no fechamento</dd>
              </div>
            ) : (
              <>
                <div className="cx-conta-total"><dt>= Esperado</dt><dd>{moeda(caixa.valorEsperado)}</dd></div>
                <div><dt>Contado</dt><dd>{moeda(caixa.valorContado)}</dd></div>
                <div className="cx-conta-total cx-conta-diferenca">
                  <dt>Diferença</dt>
                  <dd className={classeDiferenca(diferenca)}>
                    {moeda(caixa.diferenca)}
                    {diferenca > 0 && ' (sobra)'}
                    {diferenca < 0 && ' (falta)'}
                  </dd>
                </div>
              </>
            )}
          </dl>
          {esperadoNaoBate && (
            <p className="cx-nota-conferencia" role="note">
              A soma das linhas dá {moeda(esperadoTela)}; vale o esperado calculado pelo sistema ({moeda(caixa.valorEsperado)}).
            </p>
          )}
        </section>

        <section className="cartao cx-resumo-cartao">
          <h3>Recebimentos</h3>
          <dl className="cx-conta">
            <div><dt>Vendas em dinheiro (na gaveta)</dt><dd>{moeda(caixa.recebimentosDinheiro)}</dd></div>
            <div><dt>Vendas eletrônicas (fora da gaveta)</dt><dd>{moeda(caixa.recebimentosEletronicos)}</dd></div>
            {temFiadoRecebido && (
              <>
                <div className="cx-fiado-recebido">
                  <dt>Fiado recebido em dinheiro (na gaveta)</dt><dd>{moeda(fiadoDinheiro)}</dd>
                </div>
                <div className="cx-fiado-recebido">
                  <dt>Fiado recebido eletrônico (fora da gaveta)</dt><dd>{moeda(fiadoEletronico)}</dd>
                </div>
              </>
            )}
            {fiado.length > 0 && (
              <div className="cx-fiado"><dt>Fiado (a receber, não entra no caixa)</dt><dd>{moeda(totalFiado)}</dd></div>
            )}
            {totalDescontos > 0 && (
              <div className="cx-descontos">
                <dt>
                  Descontos concedidos
                  {vendasComDesconto > 0 && ` (${vendasComDesconto} ${vendasComDesconto === 1 ? 'venda' : 'vendas'})`}
                </dt>
                <dd>− {moeda(totalDescontos)}</dd>
              </div>
            )}
          </dl>
          {pagamentos.length === 0 ? (
            <p className="texto-suave cx-info">Nenhuma venda registrada neste caixa.</p>
          ) : (
            <table className="tabela cx-tabela-formas">
              <caption className="cx-legenda-formas">Vendas por forma (sem recebimentos de fiado)</caption>
              <thead>
                <tr>
                  <th>Forma</th>
                  <th className="num">Qtd.</th>
                  <th className="num">Valor líquido</th>
                  <th className="num">Troco</th>
                </tr>
              </thead>
              <tbody>
                {pagamentos.map((pagamento) => (
                  <tr key={pagamento.forma} className={pagamento.geraSaldoDevedor ? 'cx-linha-fiado' : ''}>
                    <td>
                      {pagamento.descricao || pagamento.forma}
                      {pagamento.geraSaldoDevedor && <span className="selo selo-alerta cx-etiqueta">não entra no caixa</span>}
                    </td>
                    <td className="num">{pagamento.quantidade ?? '—'}</td>
                    <td className="num">{moeda(pagamento.valorAplicado)}</td>
                    <td className="num">{pagamento.dinheiro ? moeda(pagamento.troco) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </>
  )
}

// GET /caixas/{id} → RelatorioCaixaDTO { caixa, observacao, idFechadoPor, fechadoPor, movimentos[] }.
function RelatorioCaixa({ idCaixa, onFechar }) {
  // O resultado guarda o id a que se refere: enquanto não bate com idCaixa, está carregando.
  const [resultado, setResultado] = useState({ id: null, relatorio: null, erro: null })

  useEffect(() => {
    let ativo = true

    api.get(`/caixas/${idCaixa}`, autenticacao())
      .then((resposta) => {
        if (ativo) setResultado({ id: idCaixa, relatorio: resposta.data, erro: null })
      })
      .catch((erro) => {
        console.error(erro)
        if (ativo) setResultado({ id: idCaixa, relatorio: null, erro: mensagemDoErro(erro, 'Não foi possível carregar o relatório.') })
      })

    return () => { ativo = false }
  }, [idCaixa])

  useEffect(() => {
    const aoTeclar = (evento) => {
      if (evento.key === 'Escape') onFechar()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [onFechar])

  const carregando = resultado.id !== idCaixa
  const relatorio = carregando ? null : resultado.relatorio
  const movimentos = relatorio?.movimentos ?? []

  return (
    <div className="modal-camada" role="dialog" aria-modal="true" aria-label={`Relatório do caixa ${idCaixa}`} onClick={onFechar}>
      <div className="modal modal-largo cx-relatorio" onClick={(evento) => evento.stopPropagation()}>
        <div className="modal-cabecalho">
          <h2 className="modal-titulo">
            Relatório do caixa
            {relatorio?.caixa?.responsavel ? ` de ${relatorio.caixa.responsavel}` : ` #${idCaixa}`}
          </h2>
          <button type="button" className="btn-icone" onClick={onFechar} aria-label="Fechar">
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        {carregando && <p className="texto-suave">Carregando…</p>}
        {!carregando && resultado.erro && <div className="aviso aviso-perigo" role="alert">{resultado.erro}</div>}

        {relatorio?.caixa && (
          <>
            <ResumoCaixa caixa={relatorio.caixa} />

            {(relatorio.fechadoPor || relatorio.observacao) && (
              <dl className="cx-conta">
                {relatorio.fechadoPor && <div><dt>Fechado por</dt><dd>{relatorio.fechadoPor}</dd></div>}
                {relatorio.observacao && <div><dt>Observação</dt><dd>{relatorio.observacao}</dd></div>}
              </dl>
            )}

            <section>
              <h3 className="cx-subtitulo">Movimentos (sangrias, entradas e devoluções)</h3>
              {movimentos.length === 0 ? (
                <p className="texto-suave">Nenhum movimento neste caixa.</p>
              ) : (
                <div className="tabela-wrap">
                  <table className="tabela cx-tabela-formas">
                    <thead>
                      <tr>
                        <th>Horário</th>
                        <th>Tipo</th>
                        <th className="num">Valor</th>
                        <th>Motivo</th>
                        <th>Por</th>
                      </tr>
                    </thead>
                    <tbody>
                      {movimentos.map((movimento) => (
                        <tr key={movimento.id}>
                          <td>{dataHora(movimento.criadoEm)}</td>
                          <td>
                            {ROTULO_MOVIMENTO[movimento.tipo] ?? movimento.tipo}
                            {movimento.idEvento != null && ` (venda #${movimento.idEvento})`}
                          </td>
                          <td className={`num ${movimento.tipo === 'ENTRADA_ADICIONAL' ? 'texto-sucesso' : 'texto-perigo'}`}>
                            {movimento.tipo === 'ENTRADA_ADICIONAL' ? '+ ' : '− '}{moeda(movimento.valor)}
                          </td>
                          <td>{movimento.motivo || '—'}</td>
                          <td>{movimento.funcionario ?? '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </>
        )}
      </div>
    </div>
  )
}

export default Caixas
