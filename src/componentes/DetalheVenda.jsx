import { useEffect, useState } from 'react'
import api from '../services/api'
import { temPermissao } from '../utils/permissoes'
import './DetalheVenda.css'

// Detalhe de uma venda já registrada: GET /eventos/{id} → VendaDetalheDTO (exige vendas_historico).
// Uso: <DetalheVenda idVenda={id} onFechar={() => setIdVenda(null)} />

const autenticacao = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem('tokenAdega')}` },
})

const moeda = (valor) =>
  Number(valor ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const dataHora = (iso) =>
  iso
    ? new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
    })
    : '—'

const ROTULO_STATUS = { CONCLUIDA: 'Concluída', CANCELADA: 'Cancelada' }

function mensagemDoErro(erro) {
  const status = erro.response?.status
  if (status === 403) return 'Você não tem permissão para ver o detalhe de vendas.'
  if (status === 404) return erro.response?.data?.message ?? 'Venda não encontrada.'
  return 'Não foi possível carregar a venda.'
}

function DetalheVenda({ idVenda, onFechar }) {
  const podeVer = temPermissao('vendas_historico')
  // O resultado guarda o id a que se refere: enquanto não bate com idVenda, está carregando.
  const [resultado, setResultado] = useState({ id: null, venda: null, erro: null })

  useEffect(() => {
    if (!podeVer || idVenda == null) return undefined
    let ativo = true

    api.get(`/eventos/${idVenda}`, autenticacao())
      .then((resposta) => {
        if (ativo) setResultado({ id: idVenda, venda: resposta.data, erro: null })
      })
      .catch((erro) => {
        console.error(erro)
        if (ativo) setResultado({ id: idVenda, venda: null, erro: mensagemDoErro(erro) })
      })

    return () => { ativo = false }
  }, [idVenda, podeVer])

  useEffect(() => {
    const aoTeclar = (evento) => {
      if (evento.key === 'Escape') onFechar()
    }
    window.addEventListener('keydown', aoTeclar)
    return () => window.removeEventListener('keydown', aoTeclar)
  }, [onFechar])

  if (idVenda == null) return null

  const carregando = podeVer && resultado.id !== idVenda
  const erro = !podeVer ? 'Você não tem permissão para ver o detalhe de vendas.' : resultado.erro
  const venda = carregando ? null : resultado.venda

  return (
    <div className="dv-fundo" role="dialog" aria-modal="true" aria-label={`Detalhe da venda ${idVenda}`} onClick={onFechar}>
      <div className="dv-modal" onClick={(evento) => evento.stopPropagation()}>
        <header className="dv-cabecalho">
          <h2>Venda #{idVenda}</h2>
          <button type="button" className="dv-fechar" onClick={onFechar} aria-label="Fechar">×</button>
        </header>

        {carregando && <p className="dv-info">Carregando…</p>}
        {!carregando && erro && <p className="dv-erro" role="alert">{erro}</p>}

        {venda && <ConteudoVenda venda={venda} />}
      </div>
    </div>
  )
}

function ConteudoVenda({ venda }) {
  const cancelada = venda.status === 'CANCELADA'
  const temDesconto = Number(venda.descontoValor ?? 0) > 0
  const pagamentos = venda.pagamentos ?? []
  const itens = venda.itens ?? []

  return (
    <>
      <dl className="dv-resumo">
        <div><dt>Data</dt><dd>{dataHora(venda.dataHora)}</dd></div>
        <div>
          <dt>Status</dt>
          <dd className={cancelada ? 'dv-cancelada' : ''}>{ROTULO_STATUS[venda.status] ?? venda.status ?? '—'}</dd>
        </div>
        <div><dt>Responsável</dt><dd>{venda.responsavel ?? '—'}</dd></div>
        <div><dt>Cliente</dt><dd>{venda.cliente ?? 'Não informado'}</dd></div>
        <div><dt>Caixa</dt><dd>{venda.idCaixa != null ? `#${venda.idCaixa}` : '—'}</dd></div>
        <div><dt>Pago</dt><dd>{venda.pago ? 'Sim' : 'Não'}</dd></div>
      </dl>

      {venda.valoresEstimados && (
        <p className="dv-aviso">
          Os valores desta venda são estimados (não foram gravados no momento da venda).
        </p>
      )}

      <section>
        <h3>Itens</h3>
        <div className="dv-tabela-wrap">
          <table className="dv-tabela">
            <thead>
              <tr>
                <th>Produto</th>
                <th className="dv-num">Qtd.</th>
                <th className="dv-num">Preço unit.</th>
                <th className="dv-num">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {itens.length === 0 && (
                <tr><td colSpan="4" className="dv-vazio">Nenhum item registrado.</td></tr>
              )}
              {itens.map((item) => (
                <tr key={item.idProduto}>
                  <td>{item.produto}</td>
                  <td className="dv-num">{item.quantidade}</td>
                  <td className="dv-num">{moeda(item.precoUnitario)}</td>
                  <td className="dv-num">{moeda(item.subtotal)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <dl className="dv-totais">
        <div><dt>Subtotal</dt><dd>{moeda(venda.subtotal)}</dd></div>
        {temDesconto && (
          <div>
            <dt>
              Desconto
              {venda.descontoTipo === 'PERCENTUAL' && venda.descontoPercentual != null
                ? ` (${Number(venda.descontoPercentual).toLocaleString('pt-BR')}%)`
                : ''}
            </dt>
            <dd>− {moeda(venda.descontoValor)}</dd>
          </div>
        )}
        <div className="dv-total"><dt>Total</dt><dd>{moeda(venda.total)}</dd></div>
      </dl>

      <section>
        <h3>Pagamento</h3>
        {pagamentos.length === 0 ? (
          // Venda antiga: sem divisão gravada, só o texto legado.
          <p className="dv-info">
            Forma de pagamento: <strong>{venda.formaPagamento || 'Não informada'}</strong>
            <br />
            <span className="dv-nota">Venda registrada antes da divisão do pagamento; sem detalhe por forma.</span>
          </p>
        ) : (
          <div className="dv-tabela-wrap">
            <table className="dv-tabela">
              <thead>
                <tr>
                  <th>Forma</th>
                  <th className="dv-num">Recebido</th>
                  <th className="dv-num">Aplicado</th>
                  <th className="dv-num">Troco</th>
                </tr>
              </thead>
              <tbody>
                {pagamentos.map((pagamento, indice) => (
                  <tr key={`${pagamento.forma}-${indice}`}>
                    <td>{pagamento.descricao || pagamento.forma}</td>
                    <td className="dv-num">{moeda(pagamento.valorRecebido)}</td>
                    <td className="dv-num">{moeda(pagamento.valorAplicado)}</td>
                    <td className="dv-num">{moeda(pagamento.troco)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  )
}

export default DetalheVenda
