import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { RefreshCw } from 'lucide-react'
import api from '../services/api'
import { temPermissao } from '../utils/permissoes'
import { GRAVIDADE, infoGravidade } from '../utils/gravidade'
import { rotuloCaixa, useOpcoesDeCaixa } from '../hooks/useOpcoesDeCaixa'
import { rotuloCategoria } from '../utils/categorias'
import AcoesReposicao from '../componentes/AcoesReposicao'
import './Dashboard.css'

// Dashboard (item 12). Só usa os endpoints novos:
// - GET /eventos/dashboard/resumo (vendas_historico; posse do caixa no escopo CAIXA)
// - GET /eventos/dashboard/reposicao (vendas_historico ou estoque_ver)
// - GET /eventos/dashboard/mais-vendidos (mesmos parâmetros e permissão do resumo + limite)
// - GET /eventos/dashboard/ranking-vendedores (vendas_historico; só escopo LOJA; período + limite + ordem)
// - GET /caixas/paginados, para a lista do escopo Caixa

const autenticacao = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem('tokenAdega')}` },
})

const moeda = (valor) =>
  Number(valor ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

const moedaCurta = (valor) =>
  Number(valor ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 })

const inteiro = (valor) => Number(valor ?? 0).toLocaleString('pt-BR')

const porcento = (parte, total) =>
  Number(total) > 0
    ? `${((Number(parte) / Number(total)) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`
    : '—'

// Datas ISO (yyyy-MM-dd) sem fuso: "2026-12-04" → 04/12/2026.
const dataBr = (iso) => (iso ? iso.split('-').reverse().join('/') : '—')

function isoLocal(data) {
  const mes = String(data.getMonth() + 1).padStart(2, '0')
  const dia = String(data.getDate()).padStart(2, '0')
  return `${data.getFullYear()}-${mes}-${dia}`
}

const PERIODOS = [
  ['HOJE', 'Hoje'],
  ['SEMANA', 'Semana'],
  ['MES', 'Mês'],
  ['PERSONALIZADO', 'Personalizado'],
]

// "Hoje" não envia datas: o back usa o dia do servidor (o mesmo fuso que grava a venda).
// Semana = de segunda-feira até hoje; Mês = do dia 1 até hoje.
function datasDoPeriodo(periodo, personalizado) {
  const hoje = new Date()
  if (periodo === 'SEMANA') {
    const segunda = new Date(hoje)
    segunda.setDate(hoje.getDate() - ((hoje.getDay() + 6) % 7))
    return { dataInicio: isoLocal(segunda), dataFim: isoLocal(hoje) }
  }
  if (periodo === 'MES') {
    return { dataInicio: isoLocal(new Date(hoje.getFullYear(), hoje.getMonth(), 1)), dataFim: isoLocal(hoje) }
  }
  if (periodo === 'PERSONALIZADO') return personalizado
  return {}
}

function mensagemDoErro(erro, padrao) {
  const status = erro.response?.status
  const mensagem = erro.response?.data?.message
  if (mensagem) return mensagem
  if (status === 401) return 'Sua sessão expirou. Entre novamente.'
  if (status === 403) return 'Você não tem permissão para ver estes dados.'
  if (status === 404) return 'Caixa não encontrado.'
  return padrao
}

const REPOSICAO_VISIVEL = 8
const MAIS_VENDIDOS_LIMITE = 10
const VENDEDORES_LIMITE = 10
const ORDENS_VENDEDORES = [
  ['FATURAMENTO', 'Faturamento'],
  ['QUANTIDADE', 'Vendas'],
]

// Dose e bebida fracionada são contadas em doses pelo back; o resto, em unidades.
const CATEGORIAS_EM_DOSES = ['DRINK', 'BEBIDA_FRACIONADA']

function Dashboard() {
  const podeVerVendas = temPermissao('vendas_historico')
  const podeVerReposicao = podeVerVendas || temPermissao('estoque_ver')

  if (!podeVerVendas && !podeVerReposicao) {
    return (
      <section className="db-pagina">
        <h1 className="db-titulo">Dashboard</h1>
        <p className="db-vazio">Você não tem permissão para ver os números de vendas nem a reposição de estoque.</p>
      </section>
    )
  }

  return (
    <section className="db-pagina">
      {podeVerVendas ? (
        <PainelVendas podeVerReposicao={podeVerReposicao} />
      ) : (
        <>
          <h1 className="db-titulo">Dashboard</h1>
          <p className="db-info">Você não tem permissão para ver os números de vendas.</p>
          <Reposicao escopoCaixa={false} />
        </>
      )}
    </section>
  )
}

function PainelVendas({ podeVerReposicao }) {
  const [periodo, setPeriodo] = useState('HOJE')
  const [rascunhoDatas, setRascunhoDatas] = useState({ dataInicio: '', dataFim: '' })
  const [datasPersonalizadas, setDatasPersonalizadas] = useState(null)
  const [erroDatas, setErroDatas] = useState('')
  const [escopo, setEscopo] = useState('LOJA')
  const [idCaixa, setIdCaixa] = useState('')
  const [versao, setVersao] = useState(0)
  const [resultado, setResultado] = useState({ chave: null, resumo: null, erro: null })
  // Ordem do ranking de vendedores: fica aqui para sobreviver à ida e volta do escopo Caixa.
  const [ordemVendedores, setOrdemVendedores] = useState('FATURAMENTO')
  const caixas = useOpcoesDeCaixa()

  const caixaEscolhido = caixas.lista.find((caixa) => String(caixa.id) === idCaixa) ?? null
  const aguardandoCaixa = escopo === 'CAIXA' && !idCaixa
  const aguardandoDatas = periodo === 'PERSONALIZADO' && !datasPersonalizadas

  const params = {
    ...datasDoPeriodo(periodo, datasPersonalizadas),
    ...(escopo === 'CAIXA' && idCaixa ? { escopo: 'CAIXA', idCaixa: Number(idCaixa) } : {}),
  }
  const podeConsultar = !aguardandoCaixa && !aguardandoDatas
  const chave = podeConsultar ? JSON.stringify({ params, versao }) : null
  const carregando = podeConsultar && resultado.chave !== chave
  const resumo = !carregando && podeConsultar ? resultado.resumo : null
  const erro = !carregando && podeConsultar ? resultado.erro : null

  useEffect(() => {
    if (!chave) return undefined
    let ativo = true
    const { params: consulta } = JSON.parse(chave)

    api.get('/eventos/dashboard/resumo', { ...autenticacao(), params: consulta })
      .then((resposta) => {
        if (ativo) setResultado({ chave, resumo: resposta.data, erro: null })
      })
      .catch((erroResumo) => {
        console.error(erroResumo)
        if (ativo) {
          setResultado({ chave, resumo: null, erro: mensagemDoErro(erroResumo, 'Não foi possível carregar o resumo de vendas.') })
        }
      })

    return () => { ativo = false }
  }, [chave])

  function escolherPeriodo(novo) {
    setPeriodo(novo)
    setErroDatas('')
    if (novo !== 'PERSONALIZADO') setDatasPersonalizadas(null)
  }

  function aplicarDatas(evento) {
    evento.preventDefault()
    const { dataInicio, dataFim } = rascunhoDatas
    if (!dataInicio || !dataFim) {
      setErroDatas('Informe as duas datas.')
      return
    }
    if (dataInicio > dataFim) {
      setErroDatas('A data inicial não pode ser depois da data final.')
      return
    }
    setErroDatas('')
    setDatasPersonalizadas({ dataInicio, dataFim })
  }

  function escolherEscopo(novo) {
    setEscopo(novo)
    if (novo === 'LOJA') setIdCaixa('')
  }

  const escopoCaixa = escopo === 'CAIXA'

  return (
    <>
      <header className="db-cabecalho">
        <h1 className="db-titulo">Dashboard</h1>

        <div className="db-filtros">
          <div className="db-grupo" role="group" aria-label="Período">
            {PERIODOS.map(([valor, rotulo]) => (
              <button
                key={valor}
                type="button"
                className={`db-segmento${periodo === valor ? ' ativo' : ''}`}
                aria-pressed={periodo === valor}
                onClick={() => escolherPeriodo(valor)}
              >
                {rotulo}
              </button>
            ))}
          </div>

          <div className="db-grupo" role="group" aria-label="Escopo">
            <button
              type="button"
              className={`db-segmento${!escopoCaixa ? ' ativo' : ''}`}
              aria-pressed={!escopoCaixa}
              onClick={() => escolherEscopo('LOJA')}
            >
              Loja
            </button>
            <button
              type="button"
              className={`db-segmento${escopoCaixa ? ' ativo' : ''}`}
              aria-pressed={escopoCaixa}
              onClick={() => escolherEscopo('CAIXA')}
              disabled={caixas.falhou}
              title={caixas.falhou ? 'Sem permissão para listar caixas' : undefined}
            >
              Caixa
            </button>
          </div>

          {escopoCaixa && (
            <div className="db-caixa">
              <select
                aria-label="Caixa"
                value={idCaixa}
                onChange={(evento) => setIdCaixa(evento.target.value)}
              >
                <option value="">{caixas.carregando && caixas.lista.length === 0 ? 'Carregando…' : 'Escolha o caixa'}</option>
                {caixas.lista.map((caixa) => (
                  <option key={caixa.id} value={caixa.id}>{rotuloCaixa(caixa)}</option>
                ))}
              </select>
              {caixas.hasNext && (
                <button type="button" className="db-link" onClick={caixas.carregarMais} disabled={caixas.carregando}>
                  {caixas.carregando ? 'Carregando…' : 'Mais antigos'}
                </button>
              )}
            </div>
          )}
        </div>

        {periodo === 'PERSONALIZADO' && (
          <form className="db-datas" onSubmit={aplicarDatas}>
            <label>
              De
              <input
                type="date"
                value={rascunhoDatas.dataInicio}
                max={rascunhoDatas.dataFim || undefined}
                onChange={(evento) => setRascunhoDatas((atual) => ({ ...atual, dataInicio: evento.target.value }))}
              />
            </label>
            <label>
              Até
              <input
                type="date"
                value={rascunhoDatas.dataFim}
                min={rascunhoDatas.dataInicio || undefined}
                onChange={(evento) => setRascunhoDatas((atual) => ({ ...atual, dataFim: evento.target.value }))}
              />
            </label>
            <button type="submit">Aplicar</button>
            {erroDatas && <span className="db-erro-inline" role="alert">{erroDatas}</span>}
          </form>
        )}
      </header>

      <FaixaEscopo
        resumo={resumo}
        periodo={periodo}
        escopoCaixa={escopoCaixa}
        caixa={caixaEscolhido}
        carregando={carregando}
      />

      {aguardandoCaixa && <p className="db-info">Escolha um caixa para ver os números dele.</p>}
      {aguardandoDatas && <p className="db-info">Escolha as datas e clique em Aplicar.</p>}

      {erro && (
        <div className="db-aviso" role="alert">
          {erro}
          <button type="button" className="db-link" onClick={() => setVersao((v) => v + 1)}>
            <RefreshCw size={14} aria-hidden="true" /> Tentar de novo
          </button>
        </div>
      )}

      {carregando && <p className="db-info" aria-live="polite">Carregando…</p>}

      {resumo && (
        <section className="db-linha-kpis">
          <CardFaturamento resumo={resumo} />
          <div className="db-kpis">
            <Kpi rotulo="Vendas" valor={inteiro(resumo.quantidadeVendas)} detalhe="concluídas" />
            <Kpi rotulo="Itens vendidos" valor={inteiro(resumo.quantidadeItensLiquida ?? resumo.quantidadeItens)} detalhe="unidades" />
            {'lucroBrutoEstimado' in resumo && <CardLucroBruto resumo={resumo} />}
            <Kpi
              rotulo="Canceladas"
              valor={inteiro(resumo.quantidadeCanceladas)}
              detalhe="não entram no faturamento"
              destaque={Number(resumo.quantidadeCanceladas) > 0}
            />
          </div>
        </section>
      )}

      {/* A reposição fica sempre montada na mesma posição: não depende do período nem do escopo,
          então não é buscada de novo a cada troca de filtro. */}
      {(resumo || podeVerReposicao) && (
        <section className={`db-linha-blocos${resumo && podeVerReposicao ? '' : ' uma-coluna'}`}>
          {resumo ? <FormasPagamento resumo={resumo} /> : null}
          {podeVerReposicao ? <Reposicao escopoCaixa={escopoCaixa} /> : null}
        </section>
      )}

      {resumo && <Serie resumo={resumo} />}

      {/* Mesmos período e escopo do resumo. Some junto com o erro do resumo (que já tem o aviso e o
          "Tentar de novo"; a versão vai junto, então o retry recarrega os dois). */}
      {/* Vendedores: só no escopo Loja (o back recusa CAIXA); some ao trocar para Caixa. */}
      {podeConsultar && !erro && (
        <section className={`db-linha-blocos${escopoCaixa ? ' uma-coluna' : ''}`}>
          <MaisVendidos params={params} versao={versao} />
          {!escopoCaixa && (
            <Vendedores
              params={params}
              versao={versao}
              ordem={ordemVendedores}
              onOrdem={setOrdemVendedores}
            />
          )}
        </section>
      )}
    </>
  )
}

// Identificação do escopo e do período aplicados (os que o back devolveu).
function FaixaEscopo({ resumo, periodo, escopoCaixa, caixa, carregando }) {
  let periodoTexto = ''
  if (resumo) {
    const umDia = resumo.dataInicio === resumo.dataFim
    periodoTexto = umDia
      ? `${periodo === 'HOJE' ? 'hoje, ' : ''}${dataBr(resumo.dataInicio)}`
      : `${dataBr(resumo.dataInicio)} a ${dataBr(resumo.dataFim)}`
  }
  const parcial = escopoCaixa && caixa?.status === 'ABERTO'

  return (
    <p className={`db-faixa${escopoCaixa ? ' db-faixa-caixa' : ''}`} aria-live="polite">
      <span className="db-faixa-rotulo">Mostrando:</span>{' '}
      <strong>
        {escopoCaixa
          ? caixa ? `CAIXA #${caixa.id} · ${caixa.responsavel ?? '—'}` : 'CAIXA (escolha abaixo)'
          : 'LOJA INTEIRA'}
      </strong>
      {parcial && <span className="db-etiqueta-parcial">aberto · parcial</span>}
      {periodoTexto && <> · {periodoTexto}</>}
      {carregando && !periodoTexto && ' · carregando…'}
    </p>
  )
}

function CardFaturamento({ resumo }) {
  const devolucoes = Number(resumo.devolucoes ?? 0)
  return (
    <article className="db-card db-card-destaque">
      <p className="db-card-titulo">Faturamento líquido</p>
      <p className="db-valor-destaque">{moeda(resumo.faturamentoLiquido)}</p>
      <dl className="db-linhas-menores">
        <div><dt>Bruto</dt><dd>{moeda(resumo.faturamentoBruto)}</dd></div>
        <div>
          <dt>Devoluções</dt>
          <dd className={devolucoes > 0 ? 'db-negativo' : ''}>{devolucoes > 0 ? '− ' : ''}{moeda(devolucoes)}</dd>
        </div>
      </dl>
    </article>
  )
}

// Lucro bruto estimado (receita − custo cadastrado dos itens vendidos), do /resumo. null = custo não cadastrado
// em parte dos produtos vendidos: mostra "—" e a cobertura (0–100) que o back informa. Card só aparece se o back
// já enviar o campo.
const percentual = (valor) =>
  `${Number(valor).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`

function CardLucroBruto({ resumo }) {
  const lucro = resumo.lucroBrutoEstimado
  const cobertura = resumo.coberturaCusto
  const temCobertura = cobertura != null && Number.isFinite(Number(cobertura))
  if (lucro == null) {
    return (
      <Kpi
        rotulo="Lucro bruto estimado"
        valor="—"
        detalhe={`Cadastre o custo dos produtos vendidos${temCobertura ? ` (cobertura ${percentual(cobertura)})` : ''}`}
      />
    )
  }
  return (
    <Kpi
      rotulo="Lucro bruto estimado"
      valor={moeda(lucro)}
      detalhe={temCobertura ? `cobertura de custo ${percentual(cobertura)}` : 'receita − custo dos itens'}
      negativo={Number(lucro) < 0}
    />
  )
}

function Kpi({ rotulo, valor, detalhe, destaque = false, negativo = false }) {
  return (
    <article className="db-card db-kpi">
      <p className="db-card-titulo">{rotulo}</p>
      <p className={`db-valor${destaque ? ' db-valor-alerta' : ''}${negativo ? ' db-negativo' : ''}`}>{valor}</p>
      <p className="db-detalhe">{detalhe}</p>
    </article>
  )
}

// Formas (sem fiado) ordenadas por valor; fiado ("a receber") e "sem forma registrada" à parte.
// Formas + fiado + sem forma = faturamento bruto, então o % é sobre o bruto.
function FormasPagamento({ resumo }) {
  const bruto = Number(resumo.faturamentoBruto ?? 0)
  const formas = [...(resumo.formasPagamento ?? [])]
    .sort((a, b) => Number(b.valorAplicado ?? 0) - Number(a.valorAplicado ?? 0))
  const fiado = Number(resumo.fiado ?? 0)
  const semForma = Number(resumo.semFormaRegistrada ?? 0)

  return (
    <article className="db-card">
      <h2 className="db-bloco-titulo">Formas de pagamento</h2>
      {bruto === 0 ? (
        <p className="db-vazio">Nenhuma venda no período.</p>
      ) : (
        <>
          <ul className="db-barras">
            {formas.map((forma) => (
              <LinhaBarra
                key={forma.forma}
                rotulo={forma.descricao || forma.forma}
                valor={forma.valorAplicado}
                total={bruto}
                detalhe={`${inteiro(forma.quantidade)} pag.`}
              />
            ))}
          </ul>
          {(fiado > 0 || semForma > 0) && (
            <ul className="db-barras db-barras-separadas">
              {fiado > 0 && (
                <LinhaBarra rotulo="Fiado" valor={fiado} total={bruto} detalhe="a receber" variante="fiado" />
              )}
              {semForma > 0 && (
                <LinhaBarra
                  rotulo="Sem forma registrada"
                  valor={semForma}
                  total={bruto}
                  detalhe="vendas antigas"
                  variante="sem-forma"
                />
              )}
            </ul>
          )}
        </>
      )}
    </article>
  )
}

function LinhaBarra({ rotulo, valor, total, detalhe, variante = '' }) {
  const largura = Number(total) > 0 ? Math.max(0, Math.min(100, (Number(valor) / Number(total)) * 100)) : 0
  return (
    <li className={`db-barra${variante ? ` db-barra-${variante}` : ''}`}>
      <div className="db-barra-texto">
        <span className="db-barra-rotulo">
          {rotulo}
          {detalhe && <span className="db-barra-detalhe">{detalhe}</span>}
        </span>
        <span className="db-barra-valor">
          {moeda(valor)} <span className="db-barra-pct">{porcento(valor, total)}</span>
        </span>
      </div>
      <div className="db-barra-trilho" aria-hidden="true">
        <div className="db-barra-preenchimento" style={{ width: `${largura}%` }} />
      </div>
    </li>
  )
}

// Série: HORA (24 pontos) quando o período é um dia; DIA nos demais. Os baldes vazios vêm com zero.
function Serie({ resumo }) {
  const porHora = resumo.granularidadeSerie === 'HORA'
  const pontos = (resumo.serie ?? []).map((ponto) => {
    const data = new Date(ponto.inicio)
    return {
      ...ponto,
      rotulo: porHora
        ? `${String(data.getHours()).padStart(2, '0')}h`
        : data.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' }),
      liquido: Number(ponto.faturamentoLiquido ?? 0),
    }
  })
  const semMovimento = pontos.every((ponto) => ponto.liquido === 0 && Number(ponto.quantidadeVendas) === 0)
  const temNegativo = pontos.some((ponto) => ponto.liquido < 0)

  return (
    <article className="db-card db-serie">
      <h2 className="db-bloco-titulo">
        Faturamento líquido {porHora ? 'por hora' : 'por dia'}
      </h2>
      {pontos.length === 0 || semMovimento ? (
        <p className="db-vazio">Sem vendas nem devoluções no período.</p>
      ) : (
        <>
          <div className="db-grafico">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={pontos} margin={{ top: 8, right: 8, left: 4, bottom: 0 }} barCategoryGap={2}>
                <CartesianGrid vertical={false} stroke="#262c33" />
                <XAxis
                  dataKey="rotulo"
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: '#a6adb7', fontSize: 11 }}
                  interval="preserveStartEnd"
                  minTickGap={8}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tick={{ fill: '#a6adb7', fontSize: 11 }}
                  tickFormatter={moedaCurta}
                  width={72}
                />
                {temNegativo && <ReferenceLine y={0} stroke="#5b636e" />}
                <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} content={<DicaSerie porHora={porHora} />} />
                <Bar dataKey="liquido" name="Faturamento líquido" fill="#4ade80" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <details className="db-tabela-serie">
            <summary>Ver em tabela</summary>
            <table>
              <thead>
                <tr>
                  <th>{porHora ? 'Hora' : 'Dia'}</th>
                  <th className="db-num">Vendas</th>
                  <th className="db-num">Bruto</th>
                  <th className="db-num">Devoluções</th>
                  <th className="db-num">Líquido</th>
                </tr>
              </thead>
              <tbody>
                {pontos.map((ponto) => (
                  <tr key={ponto.inicio}>
                    <td>{ponto.rotulo}</td>
                    <td className="db-num">{inteiro(ponto.quantidadeVendas)}</td>
                    <td className="db-num">{moeda(ponto.faturamentoBruto)}</td>
                    <td className="db-num">{moeda(ponto.devolucoes)}</td>
                    <td className="db-num">{moeda(ponto.faturamentoLiquido)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </article>
  )
}

function DicaSerie({ active, payload, porHora }) {
  if (!active || !payload?.length) return null
  const ponto = payload[0].payload
  const data = new Date(ponto.inicio)
  const titulo = porHora
    ? `${data.toLocaleDateString('pt-BR')} · ${ponto.rotulo}`
    : data.toLocaleDateString('pt-BR', { weekday: 'short', day: '2-digit', month: '2-digit' })
  return (
    <div className="db-dica">
      <p className="db-dica-titulo">{titulo}</p>
      <dl>
        <div><dt>Líquido</dt><dd>{moeda(ponto.faturamentoLiquido)}</dd></div>
        <div><dt>Bruto</dt><dd>{moeda(ponto.faturamentoBruto)}</dd></div>
        <div><dt>Devoluções</dt><dd>{moeda(ponto.devolucoes)}</dd></div>
        <div><dt>Vendas</dt><dd>{inteiro(ponto.quantidadeVendas)}</dd></div>
      </dl>
    </div>
  )
}

// Reposição: estoque de agora (sem período nem escopo). vendas_historico ou estoque_ver.
// GET /eventos/dashboard/mais-vendidos: ranking por quantidade, com o valor bruto (antes do desconto da venda).
function MaisVendidos({ params, versao }) {
  const [tentativa, setTentativa] = useState(0)
  const [resultado, setResultado] = useState({ chave: null, produtos: null, erro: null })
  const chave = JSON.stringify({ params: { ...params, limite: MAIS_VENDIDOS_LIMITE }, versao, tentativa })
  const carregando = resultado.chave !== chave

  useEffect(() => {
    let ativo = true
    const { params: consulta } = JSON.parse(chave)

    api.get('/eventos/dashboard/mais-vendidos', { ...autenticacao(), params: consulta })
      .then((resposta) => {
        const produtos = Array.isArray(resposta.data?.produtos) ? resposta.data.produtos : []
        if (ativo) setResultado({ chave, produtos, erro: null })
      })
      .catch((erro) => {
        console.error(erro)
        if (ativo) {
          const texto = erro.response?.status === 403
            ? 'Você não tem permissão para ver os mais vendidos deste escopo.'
            : mensagemDoErro(erro, 'Não foi possível carregar os mais vendidos.')
          setResultado({ chave, produtos: null, erro: texto })
        }
      })

    return () => { ativo = false }
  }, [chave])

  const produtos = resultado.produtos ?? []
  const maiorQuantidade = produtos.reduce((maior, item) => Math.max(maior, Number(item.quantidade) || 0), 0)

  return (
    <article className="db-card db-mais-vendidos">
      <h2 className="db-bloco-titulo">
        Mais vendidos
        <span className="db-bloco-sub">por quantidade · valor antes do desconto da venda · combo conta como 1 item</span>
      </h2>

      {carregando && <p className="db-info">Carregando…</p>}
      {!carregando && resultado.erro && (
        <div className="db-aviso" role="alert">
          {resultado.erro}
          <button type="button" className="db-link" onClick={() => setTentativa((v) => v + 1)}>
            <RefreshCw size={14} aria-hidden="true" /> Tentar de novo
          </button>
        </div>
      )}
      {!carregando && !resultado.erro && produtos.length === 0 && (
        <p className="db-vazio">Nenhum produto vendido no período.</p>
      )}

      {!carregando && !resultado.erro && produtos.length > 0 && (
        <ol className="db-lista-mais-vendidos">
          {produtos.map((item, indice) => {
            const quantidade = Number(item.quantidade) || 0
            const emDoses = CATEGORIAS_EM_DOSES.includes(item.categoria)
            const unidade = emDoses ? (quantidade === 1 ? 'dose' : 'doses') : 'un.'
            return (
              <li key={item.idProduto}>
                <span className="db-mv-posicao">{indice + 1}</span>
                <span className="db-mv-nome">
                  {item.nome ?? `Produto #${item.idProduto}`}
                  <span className="db-mv-categoria">{rotuloCategoria(item.categoria)}</span>
                  <span className="db-mv-trilho" aria-hidden="true">
                    <span style={{ width: `${maiorQuantidade > 0 ? (quantidade / maiorQuantidade) * 100 : 0}%` }} />
                  </span>
                </span>
                <span className="db-mv-qtd">{inteiro(quantidade)} {unidade}</span>
                <span className="db-mv-valor">{moeda(item.valor)}</span>
              </li>
            )
          })}
        </ol>
      )}
    </article>
  )
}

// GET /eventos/dashboard/ranking-vendedores: vendedor = responsável da venda; líquido = bruto − devoluções do
// período (a soma do ranking completo bate com o líquido do resumo). Desativado continua, com ativo=false.
function Vendedores({ params, versao, ordem, onOrdem }) {
  const [tentativa, setTentativa] = useState(0)
  const [resultado, setResultado] = useState({ chave: null, vendedores: null, erro: null })
  const chave = JSON.stringify({ params: { ...params, limite: VENDEDORES_LIMITE, ordem }, versao, tentativa })
  const carregando = resultado.chave !== chave

  useEffect(() => {
    let ativo = true
    const { params: consulta } = JSON.parse(chave)

    api.get('/eventos/dashboard/ranking-vendedores', { ...autenticacao(), params: consulta })
      .then((resposta) => {
        const vendedores = Array.isArray(resposta.data?.vendedores) ? resposta.data.vendedores : []
        if (ativo) setResultado({ chave, vendedores, erro: null })
      })
      .catch((erro) => {
        console.error(erro)
        if (ativo) {
          const texto = erro.response?.status === 403
            ? 'Você não tem permissão para ver o ranking de vendedores.'
            : mensagemDoErro(erro, 'Não foi possível carregar o ranking de vendedores.')
          setResultado({ chave, vendedores: null, erro: texto })
        }
      })

    return () => { ativo = false }
  }, [chave])

  const vendedores = resultado.vendedores ?? []
  const porFaturamento = ordem === 'FATURAMENTO'
  const medida = (v) => Number(porFaturamento ? v.faturamentoLiquido : v.quantidadeVendas) || 0
  const maior = vendedores.reduce((m, v) => Math.max(m, medida(v)), 0)

  return (
    <article className="db-card db-vendedores">
      <h2 className="db-bloco-titulo">
        Vendedores
        <span className="db-bloco-sub">loja inteira · responsável pela venda</span>
      </h2>

      <div className="db-grupo db-vd-ordem" role="group" aria-label="Ordenar vendedores por">
        {ORDENS_VENDEDORES.map(([codigo, rotulo]) => (
          <button
            key={codigo}
            type="button"
            className={`db-segmento${ordem === codigo ? ' ativo' : ''}`}
            aria-pressed={ordem === codigo}
            onClick={() => onOrdem(codigo)}
          >
            {rotulo}
          </button>
        ))}
      </div>

      {carregando && <p className="db-info">Carregando…</p>}
      {!carregando && resultado.erro && (
        <div className="db-aviso" role="alert">
          {resultado.erro}
          <button type="button" className="db-link" onClick={() => setTentativa((v) => v + 1)}>
            <RefreshCw size={14} aria-hidden="true" /> Tentar de novo
          </button>
        </div>
      )}
      {!carregando && !resultado.erro && vendedores.length === 0 && (
        <p className="db-vazio">Nenhuma venda no período.</p>
      )}

      {!carregando && !resultado.erro && vendedores.length > 0 && (
        <>
          <div className="db-vd-cabecalho" aria-hidden="true">
            <span>#</span>
            <span>Vendedor</span>
            <span>Vendas</span>
            <span>Fat. líquido</span>
          </div>
          <ol className="db-lista-vendedores">
            {vendedores.map((v, indice) => {
              const liquido = Number(v.faturamentoLiquido) || 0
              const devolucoes = Number(v.devolucoes) || 0
              const largura = maior > 0 ? Math.max(0, medida(v)) / maior * 100 : 0
              return (
                <li key={v.idFuncionario}>
                  <span className="db-mv-posicao">{indice + 1}</span>
                  <span className="db-mv-nome">
                    <span>
                      {v.nome ?? `Funcionário #${v.idFuncionario}`}
                      {v.ativo === false && <span className="db-vd-desativado">Desativado</span>}
                    </span>
                    {devolucoes > 0 && (
                      <span className="db-mv-categoria">{moeda(devolucoes)} em devoluções</span>
                    )}
                    <span className="db-mv-trilho" aria-hidden="true">
                      <span style={{ width: `${largura}%` }} />
                    </span>
                  </span>
                  <span className={`db-mv-qtd${!porFaturamento ? ' db-vd-ordenado' : ''}`}>
                    <span className="db-vd-rotulo">Vendas </span>{inteiro(v.quantidadeVendas)}
                  </span>
                  <span className={`db-mv-valor${porFaturamento ? ' db-vd-ordenado' : ''}${liquido < 0 ? ' db-vd-negativo' : ''}`}>
                    <span className="db-vd-rotulo">Líquido </span>{moeda(liquido)}
                  </span>
                </li>
              )
            })}
          </ol>
        </>
      )}
    </article>
  )
}

function Reposicao({ escopoCaixa }) {
  const [versao, setVersao] = useState(0)
  const [resultado, setResultado] = useState({ versao: -1, itens: null, erro: null })
  const [verTodos, setVerTodos] = useState(false)

  useEffect(() => {
    let ativo = true

    api.get('/eventos/dashboard/reposicao', autenticacao())
      .then((resposta) => {
        if (ativo) setResultado({ versao, itens: resposta.data, erro: null })
      })
      .catch((erro) => {
        console.error(erro)
        if (ativo) setResultado({ versao, itens: null, erro: mensagemDoErro(erro, 'Não foi possível carregar a reposição.') })
      })

    return () => { ativo = false }
  }, [versao])

  const carregando = resultado.versao !== versao
  const itens = resultado.itens ?? []
  const visiveis = verTodos ? itens : itens.slice(0, REPOSICAO_VISIVEL)
  const contagem = itens.reduce((acc, item) => ({ ...acc, [item.gravidade]: (acc[item.gravidade] ?? 0) + 1 }), {})

  return (
    <article className="db-card db-reposicao">
      <h2 className="db-bloco-titulo">
        Reposição
        <span className="db-bloco-sub">{escopoCaixa ? 'estoque da loja inteira, agora' : 'estoque de agora'}</span>
      </h2>

      {carregando && <p className="db-info">Carregando…</p>}
      {!carregando && resultado.erro && (
        <div className="db-aviso" role="alert">
          {resultado.erro}
          <button type="button" className="db-link" onClick={() => setVersao((v) => v + 1)}>
            <RefreshCw size={14} aria-hidden="true" /> Tentar de novo
          </button>
        </div>
      )}
      {!carregando && !resultado.erro && itens.length === 0 && (
        <p className="db-vazio">Nenhum produto abaixo do mínimo.</p>
      )}

      {!carregando && itens.length > 0 && (
        <>
          <p className="db-resumo-gravidade">
            {Object.entries(GRAVIDADE)
              .filter(([codigo]) => contagem[codigo])
              .map(([codigo, info]) => `${contagem[codigo]} ${info.rotulo.toLowerCase()}`)
              .join(' · ')}
          </p>
          <ul className="db-lista-reposicao">
            {visiveis.map((item) => {
              const info = infoGravidade(item.gravidade)
              const { Icone } = info
              return (
                <li key={item.idProduto}>
                  <span className={`db-gravidade ${info.tom ? `db-grav-${info.tom}` : ''}`}>
                    <Icone size={14} aria-hidden="true" /> {info.rotulo}
                  </span>
                  <span className="db-repo-nome">
                    {item.nome}
                    <span className="db-repo-msg">{item.mensagem}</span>
                  </span>
                  <span className="db-repo-qtd" title="Saldo / mínimo">
                    {inteiro(item.saldo)} / {inteiro(item.minimo)}
                  </span>
                </li>
              )
            })}
          </ul>
          <AcoesReposicao itens={itens} />
          <div className="db-repo-acoes">
            {itens.length > REPOSICAO_VISIVEL && (
              <button type="button" className="db-link" onClick={() => setVerTodos((v) => !v)}>
                {verTodos ? 'Mostrar menos' : `Ver todos (${itens.length})`}
              </button>
            )}
            {temPermissao('produtos_ver') && <Link className="db-link" to="/produtos">Ir para Produtos</Link>}
          </div>
        </>
      )}
    </article>
  )
}

export default Dashboard
