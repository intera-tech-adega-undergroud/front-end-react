import { useEffect, useRef, useState } from 'react'
import api from '../services/api'
import { temPermissao } from '../utils/permissoes'
import './DetalheVenda.css'

// Detalhe de uma venda já registrada: GET /eventos/{id} → VendaDetalheDTO (exige vendas_historico).
// Cancelamento total: POST /eventos/{id}/cancelamento (exige vendas_cancelar).
// Uso: <DetalheVenda idVenda={id} onFechar={() => setIdVenda(null)} onAlterada={(venda) => ...} />
// onAlterada (opcional) recebe o VendaDetalheDTO atualizado depois de um cancelamento.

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

function DetalheVenda({ idVenda, onFechar, onAlterada }) {
  const podeVer = temPermissao('vendas_historico')
  const podeCancelar = temPermissao('vendas_cancelar')
  // O resultado guarda o id a que se refere: enquanto não bate com idVenda, está carregando.
  const [resultado, setResultado] = useState({ id: null, venda: null, erro: null })
  // Ação aberta no rodapé do detalhe: null | 'devolver' | 'cancelar'.
  const [acao, setAcao] = useState(null)
  const [devolucaoRegistrada, setDevolucaoRegistrada] = useState(null)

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

  function aoCancelar(vendaAtualizada) {
    setAcao(null)
    setResultado({ id: idVenda, venda: vendaAtualizada, erro: null })
    if (onAlterada) onAlterada(vendaAtualizada)
  }

  // A venda continua CONCLUIDA depois da devolução parcial; o VendaDetalheDTO não muda.
  function aoDevolver(devolucao) {
    setAcao(null)
    setDevolucaoRegistrada(devolucao)
  }

  function abrirAcao(novaAcao) {
    setDevolucaoRegistrada(null)
    setAcao(novaAcao)
  }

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

        {devolucaoRegistrada && (
          <p className="dv-sucesso" role="status">
            Devolução #{devolucaoRegistrada.id} registrada: {moeda(devolucaoRegistrada.valorTotal)} em{' '}
            {rotuloForma(devolucaoRegistrada.formaReembolso)}, no caixa #{devolucaoRegistrada.idCaixa}, por{' '}
            {devolucaoRegistrada.funcionario} às {dataHora(devolucaoRegistrada.criadoEm)}.
          </p>
        )}

        {venda && podeCancelar && venda.status !== 'CANCELADA' && acao === null && (
          <div className="dv-acoes">
            <button type="button" className="dv-btn-secundario" onClick={() => abrirAcao('devolver')}>
              Devolver itens
            </button>
            <button type="button" className="dv-btn-perigo" onClick={() => abrirAcao('cancelar')}>
              Cancelar venda
            </button>
          </div>
        )}

        {venda && acao === 'devolver' && (
          <DevolverItens venda={venda} onDevolvida={aoDevolver} onVoltar={() => setAcao(null)} />
        )}

        {venda && acao === 'cancelar' && (
          <CancelarVenda venda={venda} onCancelada={aoCancelar} onVoltar={() => setAcao(null)} />
        )}
      </div>
    </div>
  )
}

function ConteudoVenda({ venda }) {
  const cancelada = venda.status === 'CANCELADA'
  const temDesconto = Number(venda.descontoValor ?? 0) > 0
  const pagamentos = venda.pagamentos ?? []
  const itens = venda.itens ?? []
  // D-Q: precoUnitario = cobrado (já com promoção); precoCheio = tabela na hora da venda; descontoPromocao = R$ da
  // promoção na linha; promocao = nome atual. Venda antiga: cheio = unitário, desconto 0, promoção null.
  const descontoPromocaoDe = (item) => Number(item.descontoPromocao ?? 0)
  const totalPromocoes = itens.reduce((soma, item) => soma + descontoPromocaoDe(item), 0)
  const temPromocao = totalPromocoes > 0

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

      {cancelada && (
        <dl className="dv-cancelamento">
          <div><dt>Cancelada em</dt><dd>{dataHora(venda.canceladoEm)}</dd></div>
          <div><dt>Cancelada por</dt><dd>{venda.funcionarioCancelamento ?? '—'}</dd></div>
          <div className="dv-cancelamento-motivo"><dt>Motivo</dt><dd>{venda.motivoCancelamento || '—'}</dd></div>
        </dl>
      )}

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
                {temPromocao && <th className="dv-num">Promoção</th>}
                <th className="dv-num">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {itens.length === 0 && (
                <tr><td colSpan={temPromocao ? 5 : 4} className="dv-vazio">Nenhum item registrado.</td></tr>
              )}
              {itens.map((item) => {
                const comPromocao = descontoPromocaoDe(item) > 0
                return (
                  <tr key={item.idProduto}>
                    <td>
                      {item.produto}
                      {comPromocao && (
                        <span className="dv-promo-nome">Promoção: {item.promocao ?? `#${item.idPromocao}`}</span>
                      )}
                    </td>
                    <td className="dv-num">{item.quantidade}</td>
                    <td className="dv-num">
                      {comPromocao && item.precoCheio != null && (
                        <s className="dv-preco-cheio">{moeda(item.precoCheio)}</s>
                      )}
                      {moeda(item.precoUnitario)}
                    </td>
                    {temPromocao && (
                      <td className="dv-num">{comPromocao ? `− ${moeda(item.descontoPromocao)}` : '—'}</td>
                    )}
                    <td className="dv-num">{moeda(item.subtotal)}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <dl className="dv-totais">
        {temPromocao && (
          <div className="dv-promocoes"><dt>Promoções (já no subtotal)</dt><dd>− {moeda(totalPromocoes)}</dd></div>
        )}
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
        {temDesconto && (
          <div className="dv-desconto-por">
            <dt>Desconto concedido por</dt>
            <dd>{venda.funcionarioDesconto ?? '—'}</dd>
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

// Códigos de forma de pagamento do back (PagamentoVendaDTO.forma e formaReembolso da devolução).
// Não há rota que liste as formas; são os mesmos códigos que o PDV envia (Vendas.jsx).
const FORMA_DINHEIRO = 'DINHEIRO'
const FORMAS_REEMBOLSO = [
  ['DINHEIRO', 'Dinheiro'],
  ['PIX', 'PIX'],
  ['DEBITO', 'Cartão de débito'],
  ['CREDITO', 'Cartão de crédito'],
  ['FIADO', 'Fiado (abate o saldo do cliente)'],
]

const rotuloForma = (codigo) => FORMAS_REEMBOLSO.find(([valor]) => valor === codigo)?.[1] ?? codigo

const mensagemDaAcao = (erro, padrao) => {
  const mensagem = erro.response?.data?.message
  if (mensagem) return mensagem
  if (erro.response?.status === 403) return 'Você não tem permissão para esta ação.'
  return padrao
}

// Caixas abertos (GET /caixas/abertos) para escolher onde sai o dinheiro. "recarregar" busca de novo
// (ex.: depois de um 409 de caixa fechado). Com um só caixa aberto ele já vem marcado (regra do PDV).
function useCaixasAbertos(ativo) {
  const [caixas, setCaixas] = useState(null)
  const [erro, setErro] = useState('')
  const [versao, setVersao] = useState(0)
  const [selecionado, setSelecionado] = useState('')

  useEffect(() => {
    if (!ativo) return undefined
    let vivo = true

    api.get('/caixas/abertos', autenticacao())
      .then((resposta) => {
        if (!vivo) return
        setCaixas(resposta.data)
        setErro('')
      })
      .catch((erroCaixas) => {
        console.error(erroCaixas)
        if (!vivo) return
        setCaixas([])
        setErro(mensagemDaAcao(erroCaixas, 'Não foi possível carregar os caixas abertos.'))
      })

    return () => { vivo = false }
  }, [ativo, versao])

  const lista = caixas ?? []
  const efetivo = lista.some((caixa) => String(caixa.id) === selecionado)
    ? selecionado
    : lista.length === 1 ? String(lista[0].id) : ''

  return {
    carregando: ativo && caixas === null,
    lista,
    erro,
    efetivo,
    selecionar: setSelecionado,
    recarregar: () => setVersao((v) => v + 1),
  }
}

function SeletorCaixa({ rotulo, caixas }) {
  return (
    <>
      <label className="dv-campo">
        {rotulo}
        <select
          required
          value={caixas.efetivo}
          onChange={(evento) => caixas.selecionar(evento.target.value)}
          disabled={caixas.carregando || caixas.lista.length === 0}
        >
          <option value="">
            {caixas.carregando ? 'Carregando…' : caixas.lista.length === 0 ? 'Nenhum caixa aberto' : 'Selecione o caixa'}
          </option>
          {caixas.lista.map((caixa) => (
            <option key={caixa.id} value={caixa.id}>
              Caixa de {caixa.responsavel} · aberto {dataHora(caixa.abertoEm)}
            </option>
          ))}
        </select>
      </label>
      {caixas.erro && <p className="dv-erro" role="alert">{caixas.erro}</p>}
      {!caixas.carregando && !caixas.erro && caixas.lista.length === 0 && (
        <p className="dv-erro" role="alert">Não há caixa aberto. Abra um caixa antes.</p>
      )}
    </>
  )
}

// Cancelamento total (POST /eventos/{id}/cancelamento). Se parte foi paga em dinheiro, ela sai da gaveta
// de um caixa aberto escolhido aqui (o back exige idCaixa nesse caso). Eletrônico é estornado fora do caixa.
// Venda com fiado ou com devolução parcial: o back decide e o front só mostra a resposta.
function CancelarVenda({ venda, onCancelada, onVoltar }) {
  const [motivo, setMotivo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')

  const devolucaoDinheiro = (venda.pagamentos ?? [])
    .filter((pagamento) => pagamento.forma === FORMA_DINHEIRO)
    .reduce((soma, pagamento) => soma + Number(pagamento.valorAplicado ?? 0), 0)
  const temDinheiro = devolucaoDinheiro > 0
  const caixas = useCaixasAbertos(temDinheiro)

  async function confirmar(evento) {
    evento.preventDefault()
    setEnviando(true)
    setErro('')
    try {
      const corpo = { motivo: motivo.trim(), ...(temDinheiro ? { idCaixa: Number(caixas.efetivo) } : {}) }
      const resposta = await api.post(`/eventos/${venda.id}/cancelamento`, corpo, autenticacao())
      onCancelada(resposta.data)
    } catch (erroCancelamento) {
      console.error(erroCancelamento)
      const status = erroCancelamento.response?.status
      setErro(mensagemDaAcao(erroCancelamento, 'Não foi possível cancelar a venda.'))
      // Caixa fechado no meio do caminho: atualiza a lista para escolher outro.
      if (temDinheiro && (status === 404 || status === 409)) caixas.recarregar()
    } finally {
      setEnviando(false)
    }
  }

  return (
    <form className="dv-form-acao" onSubmit={confirmar}>
      <h3>Cancelar venda</h3>
      <p className="dv-nota">
        O cancelamento é total: o estoque volta e o pagamento é estornado.
        {temDinheiro && ` ${moeda(devolucaoDinheiro)} em dinheiro saem da gaveta do caixa escolhido.`}
      </p>

      <label className="dv-campo">
        Motivo
        <textarea
          required
          maxLength="255"
          rows="2"
          autoFocus
          value={motivo}
          onChange={(evento) => setMotivo(evento.target.value)}
        />
      </label>

      {temDinheiro && <SeletorCaixa rotulo="Caixa de onde sai o dinheiro" caixas={caixas} />}

      {erro && <p className="dv-erro" role="alert">{erro}</p>}

      <div className="dv-acoes">
        <button type="button" className="dv-btn-secundario" onClick={onVoltar} disabled={enviando}>
          Voltar
        </button>
        <button
          type="submit"
          className="dv-btn-perigo"
          disabled={enviando || motivo.trim() === '' || (temDinheiro && !caixas.efetivo)}
        >
          {enviando ? 'Cancelando…' : 'Confirmar cancelamento'}
        </button>
      </div>
    </form>
  )
}

const centavos = (valor) => Math.round(Number(valor || 0) * 100)

// Devolução parcial (POST /eventos/{id}/devolucoes). A venda continua CONCLUIDA.
// O back exige idCaixa sempre (caixa ABERTO onde a devolução é feita) e valida: soma dos itens = valorTotal,
// quantidade já devolvida, total devolvido ≤ total da venda, fiado (saldo do cliente).
// Item 15: combo com retornaEstoque=true volta os componentes pela composição gravada na venda. Venda de combo
// anterior à 019 (ou dose sem ml por dose calculável) responde 409 pedindo retornaEstoque=false: o front marca o
// item e oferece devolver sem voltar ao estoque; a devolução nunca fica bloqueada.

// Lê do 409 o produto que não pode voltar ao estoque. Sem id reconhecido, null (mostra só a mensagem).
function itemSemRetorno(mensagem) {
  const texto = String(mensagem ?? '')
  const combo = texto.match(/composição do combo (\d+)/)
  if (combo) {
    return {
      idProduto: Number(combo[1]),
      aviso: 'Venda anterior ao registro da composição deste combo: não dá para saber o que voltaria ao estoque.',
    }
  }
  const dose = texto.match(/ml por dose do produto (\d+)/)
  if (dose) {
    return { idProduto: Number(dose[1]), aviso: 'Não foi possível calcular o ml por dose deste item nesta venda.' }
  }
  return null
}
function DevolverItens({ venda, onDevolvida, onVoltar }) {
  const itensVenda = venda.itens ?? []
  // linhas[idProduto] = { quantidade, valor, valorEditado, retornaEstoque }
  const [linhas, setLinhas] = useState(() => Object.fromEntries(itensVenda.map((item) => [
    item.idProduto, { quantidade: '', valor: '', valorEditado: false, retornaEstoque: true },
  ])))
  const [formaReembolso, setFormaReembolso] = useState('')
  const [motivo, setMotivo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')
  // { [idProduto]: aviso } dos itens recusados com retornaEstoque=true (409 do item 15).
  const [semRetorno, setSemRetorno] = useState({})
  const [tentouMotivo, setTentouMotivo] = useState(false)
  const campoMotivo = useRef(null)
  const caixas = useCaixasAbertos(true)

  // Sugestão proporcional ao que foi pago: qtd × preço unitário cobrado × (total pago ÷ subtotal), para levar o
  // desconto manual sobre o total; nunca acima do total pago; 2 casas. Ex.: subtotal 9,99 e total 8,99 → 8,99.
  const subtotalVenda = Number(venda.subtotal ?? 0)
  const totalPago = venda.total == null ? null : Number(venda.total)
  const proporcaoPaga = totalPago != null && subtotalVenda > 0 ? totalPago / subtotalVenda : 1
  function valorSugerido(quantidade, precoUnitario) {
    let sugestao = Math.round(quantidade * Number(precoUnitario ?? 0) * proporcaoPaga * 100)
    if (totalPago != null) sugestao = Math.min(sugestao, centavos(totalPago))
    return (Math.max(0, sugestao) / 100).toFixed(2)
  }

  function alterarQuantidade(item, texto) {
    setLinhas((atual) => {
      const linha = atual[item.idProduto]
      const quantidade = texto === '' ? '' : String(Math.min(Math.max(0, Math.trunc(Number(texto))), item.quantidade))
      // Valor sugerido (ver valorSugerido) sobre o preço unitário COBRADO (já com promoção; não o precoCheio),
      // até a pessoa editar o valor.
      const valor = linha.valorEditado
        ? linha.valor
        : quantidade === '' || Number(quantidade) === 0
          ? ''
          : valorSugerido(Number(quantidade), item.precoUnitario)
      return { ...atual, [item.idProduto]: { ...linha, quantidade, valor } }
    })
  }

  function alterarLinha(idProduto, campo, valor) {
    setLinhas((atual) => ({
      ...atual,
      [idProduto]: { ...atual[idProduto], [campo]: valor, ...(campo === 'valor' ? { valorEditado: true } : {}) },
    }))
  }

  const selecionados = itensVenda
    .map((item) => ({ item, linha: linhas[item.idProduto] }))
    .filter(({ linha }) => linha && Number(linha.quantidade) > 0)
  const totalCentavos = selecionados.reduce((soma, { linha }) => soma + centavos(linha.valor), 0)
  const valorInvalido = selecionados.some(({ linha }) => linha.valor === '' || Number(linha.valor) < 0)
  const temDesconto = Number(venda.descontoValor ?? 0) > 0

  async function confirmar(evento) {
    evento.preventDefault()
    if (motivo.trim() === '') {
      setTentouMotivo(true)
      campoMotivo.current?.focus()
      return
    }
    setEnviando(true)
    setErro('')
    try {
      const corpo = {
        motivo: motivo.trim(),
        idCaixa: Number(caixas.efetivo),
        formaReembolso,
        valorTotal: totalCentavos / 100,
        itens: selecionados.map(({ item, linha }) => ({
          idProduto: item.idProduto,
          quantidade: Number(linha.quantidade),
          valor: centavos(linha.valor) / 100,
          retornaEstoque: linha.retornaEstoque,
        })),
      }
      const resposta = await api.post(`/eventos/${venda.id}/devolucoes`, corpo, autenticacao())
      onDevolvida(resposta.data)
    } catch (erroDevolucao) {
      console.error(erroDevolucao)
      const status = erroDevolucao.response?.status
      const recusado = status === 409 ? itemSemRetorno(erroDevolucao.response?.data?.message) : null
      if (recusado) {
        const nome = itensVenda.find((item) => item.idProduto === recusado.idProduto)?.produto ?? `#${recusado.idProduto}`
        setSemRetorno((atuais) => ({ ...atuais, [recusado.idProduto]: recusado.aviso }))
        setErro(`"${nome}" não pode voltar ao estoque nesta venda. Desmarque "Volta ao estoque" nesse item (ou use o botão na linha) e registre de novo.`)
      } else {
        setErro(mensagemDaAcao(erroDevolucao, 'Não foi possível registrar a devolução.'))
      }
      if (status === 404 || (status === 409 && !recusado)) caixas.recarregar()
    } finally {
      setEnviando(false)
    }
  }

  return (
    <form className="dv-form-acao" onSubmit={confirmar}>
      <h3>Devolver itens</h3>
      <p className="dv-nota">
        A venda continua concluída. Informe a quantidade devolvida de cada item, o valor reembolsado e se o
        item volta ao estoque. Quantidades já devolvidas antes são conferidas pelo sistema.
        {' '}O valor sugerido é a quantidade × o preço unitário cobrado (já com promoção)
        {temDesconto ? ', na proporção do total pago (o desconto manual da venda entra no reembolso)' : ''}, sem passar
        do total pago. Ajuste o valor se precisar.
      </p>

      <div className="dv-tabela-wrap">
        <table className="dv-tabela dv-tabela-devolucao">
          <thead>
            <tr>
              <th>Produto</th>
              <th className="dv-num">Vendido</th>
              <th className="dv-num">Devolver</th>
              <th className="dv-num">Valor (R$)</th>
              <th>Volta ao estoque</th>
            </tr>
          </thead>
          <tbody>
            {itensVenda.map((item) => {
              const linha = linhas[item.idProduto]
              const ativo = Number(linha.quantidade) > 0
              return (
                <tr key={item.idProduto}>
                  <td>
                    {item.produto}
                    {semRetorno[item.idProduto] && (
                      <span className="dv-aviso-item" role="alert">
                        {semRetorno[item.idProduto]}
                        {linha.retornaEstoque && (
                          <button
                            type="button"
                            className="dv-link"
                            onClick={() => alterarLinha(item.idProduto, 'retornaEstoque', false)}
                          >
                            Devolver sem voltar ao estoque
                          </button>
                        )}
                      </span>
                    )}
                  </td>
                  <td className="dv-num">{item.quantidade}</td>
                  <td className="dv-num">
                    <input
                      type="number"
                      min="0"
                      max={item.quantidade}
                      step="1"
                      inputMode="numeric"
                      aria-label={`Quantidade devolvida de ${item.produto}`}
                      value={linha.quantidade}
                      onChange={(evento) => alterarQuantidade(item, evento.target.value)}
                      placeholder="0"
                    />
                  </td>
                  <td className="dv-num">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      aria-label={`Valor reembolsado de ${item.produto}`}
                      value={linha.valor}
                      disabled={!ativo}
                      required={ativo}
                      onChange={(evento) => alterarLinha(item.idProduto, 'valor', evento.target.value)}
                    />
                  </td>
                  <td>
                    <label className="dv-check">
                      <input
                        type="checkbox"
                        checked={linha.retornaEstoque}
                        disabled={!ativo}
                        onChange={(evento) => alterarLinha(item.idProduto, 'retornaEstoque', evento.target.checked)}
                      />
                      {linha.retornaEstoque ? 'Sim' : 'Não'}
                    </label>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <p className="dv-total-devolucao">Total a reembolsar: <strong>{moeda(totalCentavos / 100)}</strong></p>

      <label className="dv-campo">
        Forma de reembolso
        <select required value={formaReembolso} onChange={(evento) => setFormaReembolso(evento.target.value)}>
          <option value="">Selecione</option>
          {FORMAS_REEMBOLSO.map(([codigo, rotulo]) => (
            <option key={codigo} value={codigo}>{rotulo}</option>
          ))}
        </select>
      </label>

      <SeletorCaixa
        rotulo={formaReembolso === FORMA_DINHEIRO ? 'Caixa de onde sai o dinheiro' : 'Caixa onde a devolução é registrada'}
        caixas={caixas}
      />

      <label className="dv-campo">
        <span>Motivo <span className="dv-obrigatorio" aria-hidden="true">*</span></span>
        <textarea
          ref={campoMotivo}
          aria-required="true"
          aria-invalid={tentouMotivo && motivo.trim() === '' ? 'true' : undefined}
          aria-describedby={tentouMotivo && motivo.trim() === '' ? 'dv-motivo-erro' : undefined}
          maxLength="255"
          rows="2"
          value={motivo}
          onChange={(evento) => setMotivo(evento.target.value)}
        />
        {tentouMotivo && motivo.trim() === '' && (
          <small id="dv-motivo-erro" className="dv-campo-erro" role="alert">Informe o motivo da devolução.</small>
        )}
      </label>

      {erro && <p className="dv-erro" role="alert">{erro}</p>}

      <div className="dv-acoes">
        <button type="button" className="dv-btn-secundario" onClick={onVoltar} disabled={enviando}>
          Voltar
        </button>
        <button
          type="submit"
          className="dv-btn-primario"
          disabled={enviando || selecionados.length === 0 || valorInvalido || !formaReembolso
            || !caixas.efetivo}
        >
          {enviando ? 'Registrando…' : 'Registrar devolução'}
        </button>
      </div>
    </form>
  )
}

export default DetalheVenda
