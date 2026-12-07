import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { History, RefreshCw, X } from 'lucide-react'
import api from '../services/api'
import { temPermissao } from '../utils/permissoes'
import { valorDoMovimento } from '../utils/moeda'
import './GarrafasAbertas.css'

// Garrafas abertas (item 7): volume restante, amostra/perda e movimentos de cada garrafa.
// - GET /unidadesBebidas/status/ABERTO (estoque_ver)
// - POST /unidadesBebidas/{id}/saidas { tipo: AMOSTRA|PERDA, ml, motivo } (estoque_perdas)
// - GET /unidadesBebidas/{id}/movimentos (estoque_ver), mais recente primeiro; custoTotal (R$ ou null) só em
//   PERDA/AMOSTRA (null nelas = sem custo cadastrado no registro), mostrado na coluna Valor
// - onSaidaRegistrada (opcional): avisa a página (Perdas) para recarregar o resumo de prejuízo e os últimos registros
// - GET /unidadesBebidas/status/FECHADO (estoque_ver): lacradas. D-M = 2: a saída numa lacrada abre a garrafa
//   como a venda (−1 unidade do produto, ABERTURA e depois a AMOSTRA/PERDA); ml acima do volume = 409 sem abrir.

const autenticacao = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem('tokenAdega')}` },
})

const TIPO_MOVIMENTO = {
  ABERTURA: 'Abertura',
  VENDA: 'Venda',
  AMOSTRA: 'Amostra',
  PERDA: 'Perda',
  AJUSTE: 'Ajuste',
  CANCELAMENTO: 'Cancelamento',
}

const ml = (valor) => `${Number(valor ?? 0).toLocaleString('pt-BR')} ml`

const dataHora = (iso) =>
  iso
    ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
    : '—'

function mensagemDoErro(erro, padrao, lacrada = false) {
  const status = erro.response?.status
  const mensagem = erro.response?.data?.message
  if (status === 409) {
    const reserva = lacrada
      ? 'Não foi possível registrar: a quantidade passa do volume da garrafa, ou ela já foi aberta ou esgotada por outra operação. Nada foi baixado do estoque.'
      : 'Não foi possível registrar: a quantidade passa do volume da garrafa ou ela já está esgotada.'
    return mensagem ? `${mensagem} A lista foi atualizada.` : `${reserva} A lista foi atualizada.`
  }
  if (mensagem) return mensagem
  if (status === 403) return 'Você não tem permissão para esta ação.'
  if (status === 404) return 'Garrafa não encontrada.'
  return padrao
}

function GarrafasAbertas({ onSaidaRegistrada }) {
  const podeRegistrar = temPermissao('estoque_perdas')
  const [versao, setVersao] = useState(0)
  const [resultado, setResultado] = useState({ versao: -1, garrafas: [], erro: null })
  const [texto, setTexto] = useState('')
  const [saida, setSaida] = useState(null)
  const [movimentosDe, setMovimentosDe] = useState(null)
  const [saidaLacrada, setSaidaLacrada] = useState(false)
  const [aviso, setAviso] = useState(null)

  useEffect(() => {
    let ativo = true
    api.get('/unidadesBebidas/status/ABERTO', autenticacao())
      .then((resposta) => {
        if (ativo) setResultado({ versao, garrafas: Array.isArray(resposta.data) ? resposta.data : [], erro: null })
      })
      .catch((erro) => {
        console.error(erro)
        if (ativo) setResultado({ versao, garrafas: [], erro: mensagemDoErro(erro, 'Não foi possível carregar as garrafas abertas.') })
      })
    return () => { ativo = false }
  }, [versao])

  useEffect(() => {
    if (!aviso) return undefined
    const timer = setTimeout(() => setAviso(null), 5000)
    return () => clearTimeout(timer)
  }, [aviso])

  const carregando = resultado.versao !== versao
  const termo = texto.trim().toLowerCase()
  const garrafas = resultado.garrafas
    .filter((g) => !termo || String(g.produto?.nome ?? '').toLowerCase().includes(termo))
    .sort((a, b) => String(a.produto?.nome ?? '').localeCompare(String(b.produto?.nome ?? ''), 'pt-BR'))

  function saidaRegistrada(movimento, lacrada = false) {
    setSaida(null)
    setSaidaLacrada(false)
    const registrada = `${TIPO_MOVIMENTO[movimento?.tipo] ?? 'Saída'} registrada: restam ${ml(movimento?.mlPosterior)} na garrafa.`
    setAviso({
      tipo: 'sucesso',
      texto: lacrada ? `Garrafa aberta e 1 unidade baixada do estoque. ${registrada}` : registrada,
    })
    setVersao((v) => v + 1)
    onSaidaRegistrada?.()
  }

  return (
    <section className="ga-secao" aria-labelledby="ga-titulo">
      <div className="ga-topo">
        <div>
          <h2 id="ga-titulo">Garrafas abertas</h2>
          <p>Volume restante das garrafas de bebida fracionada. Registre amostras e perdas em ml.</p>
        </div>
        <div className="ga-topo-acoes">
          <input
            type="search"
            className="ga-busca"
            placeholder="Buscar produto..."
            aria-label="Buscar garrafa por produto"
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
          />
          <button type="button" className="ga-botao-secundario" onClick={() => setVersao((v) => v + 1)}>
            <RefreshCw size={14} aria-hidden="true" /> Atualizar
          </button>
          {podeRegistrar && (
            <button type="button" className="ga-botao-secundario" onClick={() => setSaidaLacrada(true)}>
              Saída de garrafa lacrada
            </button>
          )}
        </div>
      </div>

      {aviso && (
        <p className={`ga-aviso ga-${aviso.tipo}`} role="status">{aviso.texto}</p>
      )}

      {carregando && <p className="ga-info">Carregando…</p>}
      {!carregando && resultado.erro && <p className="ga-aviso ga-erro" role="alert">{resultado.erro}</p>}
      {!carregando && !resultado.erro && garrafas.length === 0 && (
        <p className="ga-info">{termo ? 'Nenhuma garrafa aberta para essa busca.' : 'Nenhuma garrafa aberta no momento.'}</p>
      )}

      {!carregando && !resultado.erro && garrafas.length > 0 && (
        <div className="ga-tabela-wrap">
          <table className="ga-tabela">
            <thead>
              <tr>
                <th>Garrafa</th>
                <th>Produto</th>
                <th>Restante</th>
                <th>Aberta em</th>
                <th>Ações</th>
              </tr>
            </thead>
            <tbody>
              {garrafas.map((garrafa) => {
                const inicial = Number(garrafa.mlInicial) || 0
                const atual = Number(garrafa.mlAtual) || 0
                const pct = inicial > 0 ? Math.min(Math.max((atual / inicial) * 100, 0), 100) : 0
                return (
                  <tr key={garrafa.idUnidadeBebida}>
                    <td className="ga-codigo">#{garrafa.idUnidadeBebida}</td>
                    <td>{garrafa.produto?.nome ?? '—'}</td>
                    <td>
                      <div className="ga-volume">
                        <span>{ml(atual)} <span className="ga-de">de {ml(inicial)}</span></span>
                        <div
                          className="ga-trilho"
                          role="meter"
                          aria-valuemin={0}
                          aria-valuemax={inicial}
                          aria-valuenow={atual}
                          aria-label={`Restam ${ml(atual)} de ${ml(inicial)}`}
                        >
                          <div className={`ga-preenchimento${pct <= 20 ? ' ga-baixo' : ''}`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    </td>
                    <td>{dataHora(garrafa.abertaEm)}</td>
                    <td>
                      <div className="ga-acoes">
                        {podeRegistrar && (
                          <button type="button" className="ga-botao" onClick={() => setSaida(garrafa)}>
                            Registrar saída
                          </button>
                        )}
                        <button type="button" className="ga-botao-secundario" onClick={() => setMovimentosDe(garrafa)}>
                          <History size={14} aria-hidden="true" /> Movimentos
                        </button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {saida && (
        <ModalSaida
          garrafa={saida}
          onFechar={() => setSaida(null)}
          onRegistrada={saidaRegistrada}
          onDesatualizada={() => setVersao((v) => v + 1)}
        />
      )}
      {saidaLacrada && (
        <ModalSaidaLacrada
          onFechar={() => setSaidaLacrada(false)}
          onRegistrada={(movimento) => saidaRegistrada(movimento, true)}
          onDesatualizada={() => setVersao((v) => v + 1)}
        />
      )}
      {movimentosDe && <ModalMovimentos garrafa={movimentosDe} onFechar={() => setMovimentosDe(null)} />}
    </section>
  )
}

function Modal({ titulo, subtitulo, onFechar, largo, children }) {
  useEffect(() => {
    const fecharEsc = (evento) => { if (evento.key === 'Escape') onFechar() }
    document.addEventListener('keydown', fecharEsc)
    return () => document.removeEventListener('keydown', fecharEsc)
  }, [onFechar])

  return createPortal(
    <div className="ga-fundo" onClick={onFechar}>
      <div
        className={`ga-modal${largo ? ' ga-modal-largo' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={titulo}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ga-modal-topo">
          <div>
            <h3>{titulo}</h3>
            {subtitulo && <p>{subtitulo}</p>}
          </div>
          <button type="button" className="ga-fechar" aria-label="Fechar" onClick={onFechar}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

// Volume disponível: mlAtual (numa lacrada é igual ao mlInicial; o back usa mlInicial se mlAtual vier nulo).
const disponivelDe = (garrafa) => Number(garrafa.mlAtual ?? garrafa.mlInicial) || 0

function ModalSaida({ garrafa, onFechar, onRegistrada, onDesatualizada }) {
  return (
    <Modal
      titulo="Registrar saída"
      subtitulo={`${garrafa.produto?.nome ?? 'Garrafa'} #${garrafa.idUnidadeBebida} · disponível ${ml(disponivelDe(garrafa))}`}
      onFechar={onFechar}
    >
      <FormSaida garrafa={garrafa} onCancelar={onFechar} onRegistrada={onRegistrada} onDesatualizada={onDesatualizada} />
    </Modal>
  )
}

// D-M: escolhe uma garrafa lacrada (GET /unidadesBebidas/status/FECHADO) e registra a saída nela.
function ModalSaidaLacrada({ onFechar, onRegistrada, onDesatualizada }) {
  const [versao, setVersao] = useState(0)
  const [resultado, setResultado] = useState({ versao: -1, garrafas: [], erro: null })
  const [idEscolhida, setIdEscolhida] = useState('')
  // Mensagem do último 409, guardada aqui: se a garrafa sair da lista, o formulário some mas o aviso fica.
  const [erro409, setErro409] = useState('')

  useEffect(() => {
    let ativo = true
    api.get('/unidadesBebidas/status/FECHADO', autenticacao())
      .then((resposta) => {
        if (ativo) setResultado({ versao, garrafas: Array.isArray(resposta.data) ? resposta.data : [], erro: null })
      })
      .catch((erro) => {
        console.error(erro)
        if (ativo) setResultado({ versao, garrafas: [], erro: mensagemDoErro(erro, 'Não foi possível carregar as garrafas lacradas.') })
      })
    return () => { ativo = false }
  }, [versao])

  const carregando = resultado.versao !== versao
  const garrafas = resultado.garrafas
    .filter((g) => disponivelDe(g) > 0)
    .sort((a, b) =>
      String(a.produto?.nome ?? '').localeCompare(String(b.produto?.nome ?? ''), 'pt-BR') ||
      a.idUnidadeBebida - b.idUnidadeBebida)
  const escolhida = garrafas.find((g) => String(g.idUnidadeBebida) === idEscolhida) ?? null

  function desatualizada(texto) {
    // 409: a lacrada pode ter sido aberta por uma venda de dose; recarrega as duas listas.
    setErro409(texto)
    setVersao((v) => v + 1)
    onDesatualizada()
  }

  return (
    <Modal titulo="Saída de garrafa lacrada" subtitulo="Amostra ou perda em ml de uma garrafa ainda fechada." onFechar={onFechar}>
      <div className="ga-form">
        {erro409 && !escolhida && <p className="ga-aviso ga-erro" role="alert">{erro409}</p>}
        {carregando && <p className="ga-info">Carregando garrafas lacradas…</p>}
        {!carregando && resultado.erro && <p className="ga-aviso ga-erro" role="alert">{resultado.erro}</p>}
        {!carregando && !resultado.erro && garrafas.length === 0 && (
          <p className="ga-info">Nenhuma garrafa lacrada cadastrada.</p>
        )}
        {!carregando && !resultado.erro && garrafas.length > 0 && (
          <label>
            Garrafa lacrada
            <select value={idEscolhida} onChange={(e) => { setIdEscolhida(e.target.value); setErro409('') }}>
              <option value="">Escolha a garrafa…</option>
              {garrafas.map((g) => (
                <option key={g.idUnidadeBebida} value={g.idUnidadeBebida}>
                  {g.produto?.nome ?? 'Sem produto'} · #{g.idUnidadeBebida} · {ml(disponivelDe(g))}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      {escolhida && (
        <>
          <p className="ga-aviso ga-alerta" role="note">
            A garrafa será aberta e 1 unidade será baixada do estoque de {escolhida.produto?.nome ?? 'produto'}.
          </p>
          <FormSaida
            key={escolhida.idUnidadeBebida}
            garrafa={escolhida}
            lacrada
            onCancelar={onFechar}
            onRegistrada={onRegistrada}
            onDesatualizada={desatualizada}
          />
        </>
      )}
      {!escolhida && (
        <div className="ga-form-acoes">
          <button type="button" className="ga-botao-secundario" onClick={onFechar}>Cancelar</button>
        </div>
      )}
    </Modal>
  )
}

function FormSaida({ garrafa, lacrada = false, onCancelar, onRegistrada, onDesatualizada }) {
  const [tipo, setTipo] = useState('AMOSTRA')
  const [quantidade, setQuantidade] = useState('')
  const [motivo, setMotivo] = useState('')
  const [erro, setErro] = useState('')
  const [enviando, setEnviando] = useState(false)
  const disponivel = disponivelDe(garrafa)

  async function registrar(evento) {
    evento.preventDefault()
    const valor = Number(quantidade)
    if (!Number.isInteger(valor) || valor <= 0) {
      setErro('Informe a quantidade em ml (número inteiro maior que zero).')
      return
    }
    if (valor > disponivel) {
      setErro(`A garrafa tem só ${ml(disponivel)}. Informe até esse volume.`)
      return
    }
    if (!motivo.trim()) {
      setErro('Informe o motivo.')
      return
    }

    setEnviando(true)
    setErro('')
    try {
      const resposta = await api.post(
        `/unidadesBebidas/${garrafa.idUnidadeBebida}/saidas`,
        { tipo, ml: valor, motivo: motivo.trim() },
        autenticacao(),
      )
      onRegistrada(resposta.data)
    } catch (falha) {
      console.error(falha)
      const texto = mensagemDoErro(falha, 'Não foi possível registrar a saída.', lacrada)
      setErro(texto)
      // 409: o volume ou o status mudou (ex.: venda de dose); atualiza a lista por trás do modal.
      if (falha.response?.status === 409) onDesatualizada(texto)
      setEnviando(false)
    }
  }

  return (
    <form className="ga-form" onSubmit={registrar}>
      <fieldset className="ga-tipo">
        <legend>Tipo</legend>
        <label>
          <input type="radio" name="tipo-saida" value="AMOSTRA" checked={tipo === 'AMOSTRA'} onChange={() => setTipo('AMOSTRA')} />
          Amostra
        </label>
        <label>
          <input type="radio" name="tipo-saida" value="PERDA" checked={tipo === 'PERDA'} onChange={() => setTipo('PERDA')} />
          Perda
        </label>
      </fieldset>
      <label>
        Quantidade (ml)
        <input
          type="number"
          min="1"
          max={disponivel}
          step="1"
          value={quantidade}
          onChange={(e) => setQuantidade(e.target.value)}
          required
        />
      </label>
      <label>
        Motivo
        <textarea
          rows={3}
          maxLength={255}
          value={motivo}
          onChange={(e) => setMotivo(e.target.value)}
          placeholder={tipo === 'AMOSTRA' ? 'Ex.: degustação para cliente' : 'Ex.: derramou ao servir'}
          required
        />
        <span className="ga-contador">{motivo.length}/255</span>
      </label>
      {erro && <p className="ga-aviso ga-erro" role="alert">{erro}</p>}
      <div className="ga-form-acoes">
        <button type="button" className="ga-botao-secundario" onClick={onCancelar}>Cancelar</button>
        <button type="submit" className="ga-botao" disabled={enviando}>
          {enviando ? 'Registrando…' : lacrada ? 'Abrir e registrar' : 'Registrar'}
        </button>
      </div>
    </form>
  )
}

function ModalMovimentos({ garrafa, onFechar }) {
  const id = garrafa.idUnidadeBebida
  const [resultado, setResultado] = useState({ id: null, movimentos: [], erro: null })

  useEffect(() => {
    let ativo = true
    api.get(`/unidadesBebidas/${id}/movimentos`, autenticacao())
      .then((resposta) => {
        if (ativo) setResultado({ id, movimentos: Array.isArray(resposta.data) ? resposta.data : [], erro: null })
      })
      .catch((erro) => {
        console.error(erro)
        if (ativo) setResultado({ id, movimentos: [], erro: mensagemDoErro(erro, 'Não foi possível carregar os movimentos.') })
      })
    return () => { ativo = false }
  }, [id])

  const carregando = resultado.id !== id
  const { movimentos, erro } = resultado

  return (
    <Modal
      titulo="Movimentos da garrafa"
      subtitulo={`${garrafa.produto?.nome ?? 'Garrafa'} #${id} · agora ${ml(garrafa.mlAtual)}`}
      onFechar={onFechar}
      largo
    >
      {carregando && <p className="ga-info">Carregando…</p>}
      {!carregando && erro && <p className="ga-aviso ga-erro" role="alert">{erro}</p>}
      {!carregando && !erro && movimentos.length === 0 && <p className="ga-info">Nenhum movimento registrado.</p>}
      {!carregando && !erro && movimentos.length > 0 && (
        <div className="ga-tabela-wrap">
          <table className="ga-tabela">
            <thead>
              <tr>
                <th>Quando</th>
                <th>Tipo</th>
                <th className="ga-num">ml</th>
                <th className="ga-num">Antes → depois</th>
                <th className="ga-num">Valor</th>
                <th>Quem</th>
                <th>Motivo / venda</th>
              </tr>
            </thead>
            <tbody>
              {movimentos.map((m) => {
                const valor = valorDoMovimento(m.tipo, m.custoTotal)
                return (
                  <tr key={m.id}>
                    <td>{dataHora(m.criadoEm)}</td>
                    <td>{TIPO_MOVIMENTO[m.tipo] ?? m.tipo}</td>
                    <td className={`ga-num ${Number(m.mlDelta) < 0 ? 'ga-saida' : 'ga-entrada'}`}>
                      {Number(m.mlDelta) > 0 ? '+' : ''}{Number(m.mlDelta ?? 0).toLocaleString('pt-BR')}
                    </td>
                    <td className="ga-num">{ml(m.mlAnterior)} → {ml(m.mlPosterior)}</td>
                    <td className="ga-num" title={valor.title}>{valor.texto}</td>
                    <td>{m.funcionario ?? '—'}</td>
                    <td>{m.motivo || (m.idEvento != null ? `Venda nº ${m.idEvento}` : '—')}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  )
}

export default GarrafasAbertas
