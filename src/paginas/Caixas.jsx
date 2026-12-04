import { useEffect, useState } from 'react'
import api from '../services/api'
import './Caixas.css'

const autenticacao = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem('tokenAdega')}` },
})

const moeda = (valor) =>
  valor == null
    ? '—'
    : Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const dataHora = (iso) =>
  new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

const mensagemDoErro = (erro, padrao) => erro.response?.data?.message ?? padrao

// Movimentos manuais do caixa: POST /caixas/{id}/sangrias e /caixas/{id}/entradas, corpo { valor, motivo }.
const MOVIMENTOS = {
  sangria: {
    rota: 'sangrias',
    titulo: 'Sangria',
    texto: 'Retirada de dinheiro da gaveta. Não pode passar do dinheiro em caixa.',
    sucesso: 'Sangria',
  },
  entrada: {
    rota: 'entradas',
    titulo: 'Entrada adicional',
    texto: 'Dinheiro colocado na gaveta fora de uma venda (ex.: reforço de troco).',
    sucesso: 'Entrada adicional',
  },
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
  const [resumo, setResumo] = useState(null)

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
      texto: `${movimento.sucesso} de ${moeda(registrado.valor)} registrada no caixa de ${modal.caixa.responsavel}`
        + ` por ${registrado.funcionario} às ${dataHora(registrado.criadoEm)}.`,
    })
  }

  async function confirmarModal(evento) {
    evento.preventDefault()
    setEnviando(true)
    const ehFechamento = modal.tipo === 'fechar'
    try {
      if (ehFechamento) await fecharCaixa()
      else await registrarMovimento()
      setModal(null)
      recarregar()
    } catch (erro) {
      const status = erro.response?.status
      if (!ehFechamento && status === 403) {
        setAviso({ tipo: 'erro', texto: 'Seu usuário não tem permissão para registrar sangria ou entrada.' })
      } else {
        const padrao = ehFechamento ? 'Não foi possível fechar o caixa.' : 'Não foi possível registrar o movimento.'
        setAviso({ tipo: 'erro', texto: mensagemDoErro(erro, padrao) })
      }
      setModal(null)
      recarregar()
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

      {resumo && <ResumoFechamento resumo={resumo} onFechar={() => setResumo(null)} />}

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
                    <button type="button" className="cx-acao" onClick={() => abrirModal('sangria', caixa)}>
                      Sangria
                    </button>
                    <button type="button" className="cx-acao" onClick={() => abrirModal('entrada', caixa)}>
                      Entrada
                    </button>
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
            <div className="cx-modal-acoes">
              <button type="button" className="cx-cancelar" onClick={() => setModal(null)}>Cancelar</button>
              <button
                type="submit"
                disabled={enviando || valor === '' || (modal.tipo !== 'fechar' && texto.trim() === '')}
              >
                {modal.tipo === 'fechar' ? 'Fechar caixa' : 'Registrar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}

function tituloDoModal(modal) {
  const nome = `caixa de ${modal.caixa.responsavel}`
  return modal.tipo === 'fechar' ? `Fechar ${nome}` : `${MOVIMENTOS[modal.tipo].titulo} — ${nome}`
}

// Resumo devolvido por PATCH /caixas/{id}/fechar (valores da vw_caixa_resumo).
function ResumoFechamento({ resumo, onFechar }) {
  const diferenca = Number(resumo.diferenca ?? 0)
  const pagamentos = resumo.pagamentos ?? []

  return (
    <div className="cx-resumo" role="status">
      <div className="cx-resumo-topo">
        <h2>Caixa de {resumo.responsavel} fechado</h2>
        <button type="button" className="cx-resumo-fechar" onClick={onFechar} aria-label="Ocultar resumo">×</button>
      </div>
      <p className="cx-info">
        Aberto {dataHora(resumo.abertoEm)}{resumo.fechadoEm && ` · fechado ${dataHora(resumo.fechadoEm)}`}
      </p>

      <div className="cx-resumo-colunas">
        <section>
          <h3>Dinheiro na gaveta</h3>
          <dl className="cx-conta">
            <div><dt>Fundo inicial</dt><dd>{moeda(resumo.fundoInicial)}</dd></div>
            <div><dt>+ Recebimentos em dinheiro</dt><dd>{moeda(resumo.recebimentosDinheiro)}</dd></div>
            <div><dt>+ Entradas adicionais</dt><dd>{moeda(resumo.entradasAdicionais)}</dd></div>
            <div><dt>− Sangrias</dt><dd>{moeda(resumo.sangrias)}</dd></div>
            <div><dt>− Devoluções em dinheiro</dt><dd>{moeda(resumo.devolucoesDinheiro)}</dd></div>
            <div className="cx-conta-total"><dt>= Esperado</dt><dd>{moeda(resumo.valorEsperado)}</dd></div>
            <div><dt>Contado</dt><dd>{moeda(resumo.valorContado)}</dd></div>
            <div className="cx-conta-total">
              <dt>Diferença</dt>
              <dd className={diferenca === 0 ? '' : diferenca > 0 ? 'cx-sobra' : 'cx-falta'}>
                {moeda(resumo.diferenca)}
                {diferenca > 0 && ' (sobra)'}
                {diferenca < 0 && ' (falta)'}
              </dd>
            </div>
          </dl>
        </section>

        <section>
          <h3>Recebimentos por forma</h3>
          <dl className="cx-conta">
            <div><dt>Dinheiro</dt><dd>{moeda(resumo.recebimentosDinheiro)}</dd></div>
            <div><dt>Eletrônico (fora da gaveta)</dt><dd>{moeda(resumo.recebimentosEletronicos)}</dd></div>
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
                  <tr key={pagamento.forma}>
                    <td>
                      {pagamento.descricao || pagamento.forma}
                      {pagamento.geraSaldoDevedor && <span className="cx-etiqueta">a receber</span>}
                    </td>
                    <td className="cx-num">{pagamento.quantidade}</td>
                    <td className="cx-num">{moeda(pagamento.valorAplicado)}</td>
                    <td className="cx-num">{pagamento.dinheiro ? moeda(pagamento.troco) : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  )
}

export default Caixas
