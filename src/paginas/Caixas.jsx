import { useEffect, useState } from 'react'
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

  const podeMovimentar = temPermissao('caixa_movimentar')
  const podeVerRelatorio = temPermissao('caixa_abrir_fechar')
  const idLogado = Number(localStorage.getItem('idFuncionario'))
  const meuCaixa = caixas.find((caixa) => caixa.idResponsavel === idLogado)

  useEffect(() => {
    let ativo = true

    api.get('/caixas/abertos', autenticacao())
      .then((resposta) => {
        if (ativo) setCaixas(resposta.data)
      })
      .catch((erro) => {
        console.error(erro)
        if (ativo) setAviso({ tipo: 'erro', texto: 'Não foi possível carregar os caixas.' })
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
    <section className="cx-pagina">
      <header className="cx-cabecalho">
        <h1>Abrir e fechar caixa</h1>
        <p>
          Vários caixas podem ficar abertos ao mesmo tempo, mas cada pessoa abre um por vez.
          A frente de caixa pede para escolher em qual vender.
        </p>
      </header>

      {aviso && <div className={`cx-aviso cx-${aviso.tipo}`}>{aviso.texto}</div>}

      {resumo && (
        <div className="cx-resumo" role="status">
          <div className="cx-resumo-topo">
            <h2>Caixa de {resumo.responsavel} fechado</h2>
            <div className="cx-acoes">
              {podeVerRelatorio && (
                <button type="button" className="cx-acao" onClick={() => setIdRelatorio(resumo.id)}>
                  Ver movimentos
                </button>
              )}
              <button type="button" className="cx-resumo-fechar" onClick={() => setResumo(null)} aria-label="Ocultar resumo">×</button>
            </div>
          </div>
          <ResumoCaixa caixa={resumo} />
        </div>
      )}

      {!meuCaixa ? (
        <form className="cx-form" onSubmit={abrirCaixa}>
          <label>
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
          <button type="submit" disabled={enviando || fundoInicial === ''}>Abrir meu caixa</button>
        </form>
      ) : (
        <p className="cx-info">Você já tem um caixa aberto. Feche-o para abrir outro.</p>
      )}

      <div className="cx-tabela-wrap">
        <table className="cx-tabela">
          <thead>
            <tr>
              <th>Caixa</th>
              <th>Aberto em</th>
              <th>Fundo inicial</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {caixas.length === 0 && (
              <tr><td colSpan="4" className="cx-vazio">Nenhum caixa aberto.</td></tr>
            )}
            {caixas.map((caixa) => (
              <tr key={caixa.id}>
                <td>Caixa de {caixa.responsavel}{caixa.idResponsavel === idLogado ? ' (você)' : ''}</td>
                <td>{dataHora(caixa.abertoEm)}</td>
                <td>{moeda(caixa.fundoInicial)}</td>
                <td>
                  <div className="cx-acoes">
                    {podeVerRelatorio && (
                      <button type="button" className="cx-acao" onClick={() => setIdRelatorio(caixa.id)}>
                        Relatório
                      </button>
                    )}
                    {podeMovimentar && (
                      <>
                        <button type="button" className="cx-acao" onClick={() => abrirModal('sangria', caixa)}>
                          Sangria
                        </button>
                        <button type="button" className="cx-acao" onClick={() => abrirModal('entrada', caixa)}>
                          Entrada
                        </button>
                      </>
                    )}
                    <button type="button" className="cx-fechar" onClick={() => abrirModal('fechar', caixa)}>
                      Fechar
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {modal && (
        <div className="cx-modal-fundo" role="dialog" aria-modal="true" aria-label={tituloDoModal(modal)}>
          <form className="cx-modal" onSubmit={confirmarModal}>
            <h2>{tituloDoModal(modal)}</h2>
            {modal.tipo === 'fechar' ? (
              <>
                <p>Conte o dinheiro da gaveta e informe o total. O sistema compara com o esperado.</p>
                <label>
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
                <label>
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
                <p>{MOVIMENTOS[modal.tipo].texto}</p>
                <label>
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
                <label>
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
            {erroModal && <div className="cx-aviso cx-erro" role="alert">{erroModal}</div>}
            <div className="cx-modal-acoes">
              <button type="button" className="cx-cancelar" onClick={() => setModal(null)}>Cancelar</button>
              <button
                type="submit"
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

  return (
    <>
      <p className="cx-info cx-periodo">
        Aberto {dataHora(caixa.abertoEm)}{caixa.fechadoEm && ` · fechado ${dataHora(caixa.fechadoEm)}`}
        {aberto && ' · valores parciais'}
      </p>

      <div className="cx-resumo-colunas">
        <section>
          <h3>Dinheiro na gaveta</h3>
          <dl className="cx-conta">
            <div><dt>Fundo inicial</dt><dd>{moeda(caixa.fundoInicial)}</dd></div>
            <div><dt>+ Recebimentos em dinheiro</dt><dd>{moeda(caixa.recebimentosDinheiro)}</dd></div>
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
                <div className="cx-conta-total">
                  <dt>Diferença</dt>
                  <dd className={!diferenca ? '' : diferenca > 0 ? 'cx-sobra' : 'cx-falta'}>
                    {moeda(caixa.diferenca)}
                    {diferenca > 0 && ' (sobra)'}
                    {diferenca < 0 && ' (falta)'}
                  </dd>
                </div>
              </>
            )}
          </dl>
        </section>

        <section>
          <h3>Recebimentos por forma</h3>
          <dl className="cx-conta">
            <div><dt>Dinheiro (na gaveta)</dt><dd>{moeda(caixa.recebimentosDinheiro)}</dd></div>
            <div><dt>Eletrônico (fora da gaveta)</dt><dd>{moeda(caixa.recebimentosEletronicos)}</dd></div>
            {fiado.length > 0 && (
              <div className="cx-fiado"><dt>Fiado (a receber, não entra no caixa)</dt><dd>{moeda(totalFiado)}</dd></div>
            )}
          </dl>
          {pagamentos.length === 0 ? (
            <p className="cx-info">Nenhuma venda registrada neste caixa.</p>
          ) : (
            <table className="cx-tabela cx-tabela-formas">
              <thead>
                <tr>
                  <th>Forma</th>
                  <th className="cx-num">Qtd.</th>
                  <th className="cx-num">Valor líquido</th>
                  <th className="cx-num">Troco</th>
                </tr>
              </thead>
              <tbody>
                {pagamentos.map((pagamento) => (
                  <tr key={pagamento.forma} className={pagamento.geraSaldoDevedor ? 'cx-linha-fiado' : ''}>
                    <td>
                      {pagamento.descricao || pagamento.forma}
                      {pagamento.geraSaldoDevedor && <span className="cx-etiqueta">não entra no caixa</span>}
                    </td>
                    <td className="cx-num">{pagamento.quantidade ?? '—'}</td>
                    <td className="cx-num">{moeda(pagamento.valorAplicado)}</td>
                    <td className="cx-num">{pagamento.dinheiro ? moeda(pagamento.troco) : '—'}</td>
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
    <div className="cx-modal-fundo" role="dialog" aria-modal="true" aria-label={`Relatório do caixa ${idCaixa}`} onClick={onFechar}>
      <div className="cx-modal cx-modal-largo" onClick={(evento) => evento.stopPropagation()}>
        <div className="cx-resumo-topo">
          <h2>
            Relatório do caixa
            {relatorio?.caixa?.responsavel ? ` de ${relatorio.caixa.responsavel}` : ` #${idCaixa}`}
          </h2>
          <button type="button" className="cx-resumo-fechar" onClick={onFechar} aria-label="Fechar">×</button>
        </div>

        {carregando && <p>Carregando…</p>}
        {!carregando && resultado.erro && <div className="cx-aviso cx-erro" role="alert">{resultado.erro}</div>}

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
                <p>Nenhum movimento neste caixa.</p>
              ) : (
                <div className="cx-tabela-wrap">
                  <table className="cx-tabela cx-tabela-formas">
                    <thead>
                      <tr>
                        <th>Horário</th>
                        <th>Tipo</th>
                        <th className="cx-num">Valor</th>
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
                          <td className={`cx-num ${movimento.tipo === 'ENTRADA_ADICIONAL' ? 'cx-sobra' : 'cx-falta'}`}>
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
