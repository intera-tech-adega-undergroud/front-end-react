import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Pencil, Plus, Power, X } from 'lucide-react'
import api from '../services/api'
import { temPermissao } from '../utils/permissoes'
import { categoriaDe, rotuloCategoria } from '../utils/categorias'
import {
  ALVOS_PROMOCAO, TIPOS_BENEFICIO, dataHoraServidor, moeda, previaPrecoPromocional, rotuloBeneficio,
} from '../utils/promocoes'
import './HistoricoVendas.css'
import '../componentes/HistoricoPrecoProduto.css'
import '../componentes/ComposicaoCombo.css'
import './Promocoes.css'

// Promoções (D-Q = 1, item 16).
// - GET /promocoes?vigentes&idProduto&idCategoria (produtos_ver) → [PromocaoDTO { id, nome, alvo, idProduto, produto,
//   idCategoria, categoria, tipoBeneficio, valor, inicioVigencia, fimVigencia, ativo, vigente, idCriador, criador,
//   criadoEm }]. idProduto = só alvo PRODUTO daquele produto; idCategoria = só alvo CATEGORIA daquela categoria.
// - POST /promocoes, PUT /promocoes/{id} (produtos_preco) com PromocaoRequestDTO { nome (≤ 100), alvo,
//   idProduto | idCategoria, tipoBeneficio, valor (> 0, 2 casas; % ≤ 100), inicioVigencia, fimVigencia
//   ("AAAA-MM-DDTHH:MM:SS", horário do servidor; fim > início) }. 400 validação; 404 produto/categoria/promoção;
//   409 produto inativo.
// - PATCH /promocoes/{id}/ativo { ativo } (produtos_preco). 409 ao ativar promoção de produto inativo.
// - GET /categorias → [{ idCategoria, categoria }] para os selects (reserva: categorias dos produtos).

const TAMANHO_NOME = 100

const autenticacao = (extra = {}) => ({
  headers: { Authorization: `Bearer ${localStorage.getItem('tokenAdega')}` },
  ...extra,
})

function mensagemDoErro(erro, padrao) {
  const status = erro.response?.status
  const mensagem = erro.response?.data?.message
  if (status === 409) {
    return `${mensagem || 'O produto da promoção está inativo.'} Reative o produto em Produtos ou escolha outro produto.`
  }
  if (mensagem) return mensagem
  if (status === 400) return 'Dados da promoção inválidos. Confira os campos.'
  if (status === 403) return 'Você não tem permissão para alterar promoções (produtos_preco).'
  if (status === 404) return 'Produto, categoria ou promoção não encontrado. As listas foram atualizadas.'
  return padrao
}

// Agora no formato do back, no relógio deste computador (só para "Agendada"/"Encerrada"; "Vigente" vem do back).
function agoraLocal() {
  const d = new Date()
  const z = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`
}

function situacao(promocao) {
  if (promocao.vigente) return { rotulo: 'Vigente', classe: 'pr-vigente' }
  if (promocao.ativo === false) return { rotulo: 'Desativada', classe: 'pr-desativada' }
  if (String(promocao.inicioVigencia) > agoraLocal()) return { rotulo: 'Agendada', classe: 'pr-agendada' }
  return { rotulo: 'Encerrada', classe: 'pr-encerrada' }
}

function Promocoes() {
  const podeEditar = temPermissao('produtos_preco')
  const [filtros, setFiltros] = useState({ vigentes: false, idProduto: '', idCategoria: '' })
  const [versao, setVersao] = useState(0)
  const [resultado, setResultado] = useState({ chave: null, lista: null, erro: null })
  const [versaoApoio, setVersaoApoio] = useState(0)
  const [produtos, setProdutos] = useState([])
  const [categoriasApi, setCategoriasApi] = useState(null)
  const [formulario, setFormulario] = useState(null) // { promocao } | null; promocao null = nova
  const [aviso, setAviso] = useState({ texto: '', tipo: 'ok' })
  const [alternando, setAlternando] = useState(null)

  const chave = JSON.stringify({ filtros, versao })
  const carregando = resultado.chave !== chave

  useEffect(() => {
    let ativo = true
    const { filtros: atuais } = JSON.parse(chave)
    const params = {}
    if (atuais.vigentes) params.vigentes = true
    if (atuais.idProduto) params.idProduto = atuais.idProduto
    if (atuais.idCategoria) params.idCategoria = atuais.idCategoria
    api.get('/promocoes', autenticacao({ params }))
      .then((resposta) => { if (ativo) setResultado({ chave, lista: Array.isArray(resposta.data) ? resposta.data : [], erro: null }) })
      .catch((erro) => {
        console.error(erro)
        if (ativo) {
          const texto = erro.response?.status === 403
            ? 'Você não tem permissão para ver promoções (produtos_ver).'
            : mensagemDoErro(erro, 'Não foi possível carregar as promoções.')
          setResultado({ chave, lista: null, erro: texto })
        }
      })
    return () => { ativo = false }
  }, [chave])

  // Produtos (com inativos, para nomear promoções antigas) e categorias. Recarregados depois de 404/409.
  useEffect(() => {
    let ativo = true
    api.get('/produtos', autenticacao({ params: { incluirInativos: true } }))
      .then((resposta) => {
        if (!ativo || !Array.isArray(resposta.data)) return
        setProdutos([...resposta.data].sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR')))
      })
      .catch((erro) => console.error(erro))
    api.get('/categorias', autenticacao())
      .then((resposta) => { if (ativo && Array.isArray(resposta.data)) setCategoriasApi(resposta.data) })
      .catch((erro) => console.error(erro))
    return () => { ativo = false }
  }, [versaoApoio])

  // Categorias: da rota; se falhar, as que aparecem nos produtos.
  const categorias = (categoriasApi ?? Object.values(Object.fromEntries(produtos
    .filter((p) => p.categoria?.idCategoria != null)
    .map((p) => [p.categoria.idCategoria, p.categoria]))))
    .filter((c) => c?.idCategoria != null)
    .sort((a, b) => rotuloCategoria(a.categoria).localeCompare(rotuloCategoria(b.categoria), 'pt-BR'))

  const lista = resultado.lista ?? []

  function alterarFiltro(campo, valor) {
    setFiltros((atual) => {
      const novo = { ...atual, [campo]: valor }
      // Os dois filtros de alvo são excludentes no back: escolher um limpa o outro.
      if (campo === 'idProduto' && valor) novo.idCategoria = ''
      if (campo === 'idCategoria' && valor) novo.idProduto = ''
      return novo
    })
  }

  function avisar(texto, tipo = 'ok') {
    setAviso({ texto, tipo })
  }

  async function alternarAtivo(promocao) {
    setAlternando(promocao.id)
    avisar('')
    try {
      const resposta = await api.patch(`/promocoes/${promocao.id}/ativo`, { ativo: promocao.ativo === false }, autenticacao())
      avisar(resposta.data?.ativo ? `Promoção "${promocao.nome}" ativada.` : `Promoção "${promocao.nome}" desativada.`)
      setVersao((v) => v + 1)
    } catch (erro) {
      console.error(erro)
      avisar(mensagemDoErro(erro, 'Não foi possível alterar a promoção.'), 'erro')
      const status = erro.response?.status
      if (status === 404 || status === 409) {
        setVersao((v) => v + 1)
        setVersaoApoio((v) => v + 1)
      }
    } finally {
      setAlternando(null)
    }
  }

  function aoSalvar(promocao, nova) {
    setFormulario(null)
    avisar(nova ? `Promoção "${promocao.nome}" criada.` : `Promoção "${promocao.nome}" atualizada.`)
    setVersao((v) => v + 1)
  }

  const filtrosAtivos = filtros.vigentes || filtros.idProduto || filtros.idCategoria

  return (
    <section className="hv-pagina">
      <header className="hv-cabecalho pr-cabecalho">
        <div>
          <h1>Promoções</h1>
          <p>
            Descontos automáticos por produto ou por categoria, aplicados pelo sistema na venda. Horários no relógio
            do servidor. Uma promoção por item: a do produto vence a da categoria.
          </p>
        </div>
        {podeEditar && (
          <button type="button" className="cc-primario pr-nova" onClick={() => { avisar(''); setFormulario({ promocao: null }) }}>
            <Plus size={16} aria-hidden="true" /> Nova promoção
          </button>
        )}
      </header>

      <div className="hv-filtros pr-filtros">
        <label className="pr-check">
          <input type="checkbox" checked={filtros.vigentes} onChange={(e) => alterarFiltro('vigentes', e.target.checked)} />
          Só vigentes agora
        </label>
        <label>
          Produto
          <select value={filtros.idProduto} onChange={(e) => alterarFiltro('idProduto', e.target.value)}>
            <option value="">Todos</option>
            {produtos.map((p) => (
              <option key={p.idProduto} value={p.idProduto}>{p.nome}{p.ativo === false ? ' (inativo)' : ''}</option>
            ))}
          </select>
        </label>
        <label>
          Categoria
          <select value={filtros.idCategoria} onChange={(e) => alterarFiltro('idCategoria', e.target.value)}>
            <option value="">Todas</option>
            {categorias.map((c) => (
              <option key={c.idCategoria} value={c.idCategoria}>{rotuloCategoria(c.categoria)}</option>
            ))}
          </select>
        </label>
        {filtrosAtivos && (
          <div className="hv-filtros-acoes">
            <button type="button" className="hv-secundario" onClick={() => setFiltros({ vigentes: false, idProduto: '', idCategoria: '' })}>
              Limpar
            </button>
          </div>
        )}
      </div>
      {(filtros.idProduto || filtros.idCategoria) && (
        <p className="pr-nota">
          {filtros.idProduto
            ? 'Mostrando só promoções feitas para este produto (as da categoria dele não entram).'
            : 'Mostrando só promoções feitas para esta categoria.'}
        </p>
      )}

      {aviso.texto && (
        <div className={`hv-aviso ${aviso.tipo === 'erro' ? 'hv-erro' : 'pr-sucesso'}`} role={aviso.tipo === 'erro' ? 'alert' : 'status'}>
          {aviso.texto}
        </div>
      )}
      {!carregando && resultado.erro && <div className="hv-aviso hv-erro" role="alert">{resultado.erro}</div>}

      <div className="hv-tabela-wrap">
        <table className="hv-tabela pr-tabela">
          <thead>
            <tr>
              <th>Promoção</th>
              <th>Vale para</th>
              <th>Desconto</th>
              <th>Vigência</th>
              <th>Criada por</th>
              {podeEditar && <th>Ações</th>}
            </tr>
          </thead>
          <tbody>
            {carregando && (
              <tr><td colSpan={podeEditar ? 6 : 5} className="hv-vazio">Carregando…</td></tr>
            )}
            {!carregando && !resultado.erro && lista.length === 0 && (
              <tr>
                <td colSpan={podeEditar ? 6 : 5} className="hv-vazio">
                  {filtrosAtivos ? 'Nenhuma promoção com esses filtros.' : 'Nenhuma promoção cadastrada.'}
                </td>
              </tr>
            )}
            {!carregando && lista.map((promocao) => {
              const { rotulo, classe } = situacao(promocao)
              const produtoInativo = promocao.alvo === 'PRODUTO'
                && produtos.find((p) => p.idProduto === promocao.idProduto)?.ativo === false
              return (
                <tr key={promocao.id}>
                  <td>
                    <strong>{promocao.nome}</strong>
                    <span className={`pr-selo ${classe}`}>{rotulo}</span>
                  </td>
                  <td>
                    <span className="pr-alvo">{ALVOS_PROMOCAO[promocao.alvo] ?? promocao.alvo}</span>
                    {promocao.alvo === 'PRODUTO'
                      ? (promocao.produto ?? `Produto #${promocao.idProduto}`)
                      : rotuloCategoria(promocao.categoria)}
                    {produtoInativo && <span className="pr-selo pr-desativada">Produto inativo</span>}
                  </td>
                  <td>{rotuloBeneficio(promocao.tipoBeneficio, promocao.valor)}</td>
                  <td className="pr-vigencia">
                    {dataHoraServidor(promocao.inicioVigencia)}
                    <span>até {dataHoraServidor(promocao.fimVigencia)}</span>
                  </td>
                  <td>{promocao.criador ?? '—'}</td>
                  {podeEditar && (
                    <td className="pr-acoes">
                      <button type="button" className="pr-acao" onClick={() => { avisar(''); setFormulario({ promocao }) }}>
                        <Pencil size={14} aria-hidden="true" /> Editar
                      </button>
                      <button
                        type="button"
                        className={`pr-acao ${promocao.ativo === false ? '' : 'pr-acao-desativar'}`}
                        onClick={() => alternarAtivo(promocao)}
                        disabled={alternando === promocao.id}
                      >
                        <Power size={14} aria-hidden="true" /> {promocao.ativo === false ? 'Ativar' : 'Desativar'}
                      </button>
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {formulario && (
        <ModalPromocao
          promocao={formulario.promocao}
          produtos={produtos}
          categorias={categorias}
          onFechar={() => setFormulario(null)}
          onSalva={aoSalvar}
          onDesatualizado={() => setVersaoApoio((v) => v + 1)}
        />
      )}
    </section>
  )
}

const paraCampo = (texto) => (texto ? String(texto).slice(0, 19) : '')
const paraBack = (valor) => (valor.length === 16 ? `${valor}:00` : valor)

function ModalPromocao({ promocao, produtos, categorias, onFechar, onSalva, onDesatualizado }) {
  const nova = promocao == null
  const [form, setForm] = useState(() => ({
    nome: promocao?.nome ?? '',
    alvo: promocao?.alvo ?? 'PRODUTO',
    idProduto: promocao?.idProduto != null ? String(promocao.idProduto) : '',
    idCategoria: promocao?.idCategoria != null ? String(promocao.idCategoria) : '',
    tipoBeneficio: promocao?.tipoBeneficio ?? 'PERCENTUAL',
    valor: promocao?.valor != null ? String(promocao.valor) : '',
    inicioVigencia: paraCampo(promocao?.inicioVigencia) || agoraLocal().slice(0, 16),
    fimVigencia: paraCampo(promocao?.fimVigencia),
  }))
  const [tentou, setTentou] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [erro, setErro] = useState('')

  useEffect(() => {
    const fecharEsc = (evento) => { if (evento.key === 'Escape') onFechar() }
    document.addEventListener('keydown', fecharEsc)
    return () => document.removeEventListener('keydown', fecharEsc)
  }, [onFechar])

  const alterar = (campo, valor) => setForm((atual) => ({ ...atual, [campo]: valor }))

  const ativos = produtos.filter((p) => p.ativo !== false)
  const produtoEscolhido = produtos.find((p) => String(p.idProduto) === form.idProduto) ?? null
  const valorTexto = form.valor.replace(',', '.').trim()
  const valorNumero = Number(valorTexto)

  const erros = {}
  if (!form.nome.trim()) erros.nome = 'Informe o nome.'
  else if (form.nome.trim().length > TAMANHO_NOME) erros.nome = `O nome pode ter até ${TAMANHO_NOME} caracteres.`
  if (form.alvo === 'PRODUTO' && !form.idProduto) erros.alvo = 'Escolha o produto.'
  if (form.alvo === 'PRODUTO' && produtoEscolhido?.ativo === false) {
    erros.alvo = 'Este produto está inativo: reative-o em Produtos ou escolha outro.'
  }
  if (form.alvo === 'CATEGORIA' && !form.idCategoria) erros.alvo = 'Escolha a categoria.'
  if (!/^\d+(\.\d{1,2})?$/.test(valorTexto) || valorNumero <= 0) erros.valor = 'Valor maior que zero, com até 2 casas.'
  else if (form.tipoBeneficio === 'PERCENTUAL' && valorNumero > 100) erros.valor = 'O percentual vai até 100.'
  if (!form.inicioVigencia || !form.fimVigencia) erros.vigencia = 'Informe o início e o fim.'
  else if (paraBack(form.fimVigencia) <= paraBack(form.inicioVigencia)) erros.vigencia = 'O fim precisa ser depois do início.'
  const temErro = Object.keys(erros).length > 0

  const previa = form.alvo === 'PRODUTO' && produtoEscolhido && !erros.valor
    ? previaPrecoPromocional(produtoEscolhido.preco, form.tipoBeneficio, valorNumero)
    : null

  async function salvar(evento) {
    evento.preventDefault()
    setTentou(true)
    if (temErro || enviando) return
    setEnviando(true)
    setErro('')
    const corpo = {
      nome: form.nome.trim(),
      alvo: form.alvo,
      ...(form.alvo === 'PRODUTO' ? { idProduto: Number(form.idProduto) } : { idCategoria: Number(form.idCategoria) }),
      tipoBeneficio: form.tipoBeneficio,
      valor: Number(valorNumero.toFixed(2)),
      inicioVigencia: paraBack(form.inicioVigencia),
      fimVigencia: paraBack(form.fimVigencia),
    }
    try {
      const resposta = nova
        ? await api.post('/promocoes', corpo, autenticacao())
        : await api.put(`/promocoes/${promocao.id}`, corpo, autenticacao())
      onSalva(resposta.data, nova)
    } catch (falha) {
      console.error(falha)
      setErro(mensagemDoErro(falha, 'Não foi possível salvar a promoção.'))
      const status = falha.response?.status
      if (status === 404 || status === 409) onDesatualizado()
    } finally {
      setEnviando(false)
    }
  }

  const erroDe = (campo) => (tentou && erros[campo] ? <small className="pr-erro-campo">{erros[campo]}</small> : null)

  return createPortal(
    <div className="hp-fundo" onClick={onFechar}>
      <form
        className="hp-modal pr-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pr-titulo"
        onClick={(evento) => evento.stopPropagation()}
        onSubmit={salvar}
        noValidate
      >
        <div className="hp-topo">
          <div>
            <h2 id="pr-titulo">{nova ? 'Nova promoção' : 'Editar promoção'}</h2>
            <p>{nova ? 'Começa ativa.' : `Situação: ${situacao(promocao).rotulo}. Salvar não muda se está ativa.`}</p>
          </div>
          <button type="button" className="hp-fechar" aria-label="Fechar" onClick={onFechar}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <label className="pr-campo">
          Nome
          <input value={form.nome} maxLength={TAMANHO_NOME} onChange={(e) => alterar('nome', e.target.value)} autoFocus />
          <span className="pr-contador">{form.nome.length}/{TAMANHO_NOME}</span>
        </label>
        {erroDe('nome')}

        <fieldset className="pr-grupo">
          <legend>Vale para</legend>
          {Object.entries(ALVOS_PROMOCAO).map(([codigo, rotulo]) => (
            <label key={codigo} className="pr-opcao">
              <input type="radio" name="pr-alvo" checked={form.alvo === codigo} onChange={() => alterar('alvo', codigo)} />
              {rotulo}
            </label>
          ))}
        </fieldset>
        {form.alvo === 'PRODUTO' ? (
          <label className="pr-campo">
            Produto
            <select value={form.idProduto} onChange={(e) => alterar('idProduto', e.target.value)}>
              <option value="">Escolha o produto…</option>
              {produtoEscolhido?.ativo === false && (
                <option value={produtoEscolhido.idProduto}>{produtoEscolhido.nome} (inativo)</option>
              )}
              {ativos.map((p) => (
                <option key={p.idProduto} value={p.idProduto}>
                  {p.nome} · {rotuloCategoria(categoriaDe(p))} · {moeda(p.preco)}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="pr-campo">
            Categoria
            <select value={form.idCategoria} onChange={(e) => alterar('idCategoria', e.target.value)}>
              <option value="">Escolha a categoria…</option>
              {categorias.map((c) => (
                <option key={c.idCategoria} value={c.idCategoria}>{rotuloCategoria(c.categoria)}</option>
              ))}
            </select>
          </label>
        )}
        {erroDe('alvo')}
        {form.alvo === 'CATEGORIA' && (
          <p className="pr-nota">Vale para os produtos ativos da categoria. Se o produto tiver promoção própria, vale a dele.</p>
        )}

        <fieldset className="pr-grupo">
          <legend>Tipo de desconto</legend>
          {Object.entries(TIPOS_BENEFICIO).map(([codigo, rotulo]) => (
            <label key={codigo} className="pr-opcao">
              <input
                type="radio"
                name="pr-tipo"
                checked={form.tipoBeneficio === codigo}
                onChange={() => alterar('tipoBeneficio', codigo)}
              />
              {rotulo}
            </label>
          ))}
        </fieldset>
        <label className="pr-campo pr-campo-curto">
          {form.tipoBeneficio === 'PERCENTUAL' ? 'Percentual' : 'Desconto por unidade (R$)'}
          <input
            type="number"
            min="0.01"
            max={form.tipoBeneficio === 'PERCENTUAL' ? 100 : undefined}
            step="0.01"
            inputMode="decimal"
            value={form.valor}
            onChange={(e) => alterar('valor', e.target.value)}
          />
        </label>
        {erroDe('valor')}
        {previa && (
          <p className="pr-previa">
            {produtoEscolhido.nome}: <s>{moeda(produtoEscolhido.preco)}</s> → <strong>{moeda(previa.preco)}</strong>
            {' '}(prévia com o preço atual; quem calcula na venda é o sistema)
          </p>
        )}

        <div className="pr-datas">
          <label className="pr-campo">
            Início (horário do servidor)
            <input type="datetime-local" step="1" value={form.inicioVigencia} onChange={(e) => alterar('inicioVigencia', e.target.value)} />
          </label>
          <label className="pr-campo">
            Fim (não incluso)
            <input
              type="datetime-local"
              step="1"
              value={form.fimVigencia}
              min={form.inicioVigencia || undefined}
              onChange={(e) => alterar('fimVigencia', e.target.value)}
            />
          </label>
        </div>
        {erroDe('vigencia')}

        {erro && <p className="hp-aviso hp-erro" role="alert">{erro}</p>}

        <div className="cc-acoes">
          <button type="button" className="cc-secundario" onClick={onFechar} disabled={enviando}>Cancelar</button>
          <button type="submit" className="cc-primario" disabled={enviando || (tentou && temErro)}>
            {enviando ? 'Salvando…' : nova ? 'Criar promoção' : 'Salvar alterações'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  )
}

export default Promocoes
