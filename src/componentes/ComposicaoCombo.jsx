import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus, Trash2, X } from 'lucide-react'
import api from '../services/api'
import { categoriaDe, rotuloCategoria } from '../utils/categorias'
import './HistoricoPrecoProduto.css'
import './ComposicaoCombo.css'

// Composição do combo (D-P, item 15) e do drink (etapa 4). O dono é o produto aberto: COMBO ou DRINK.
// - GET /combos/{id} (autenticado) → ComboDTO { idCombo, nome, preco, ativo, componentes[ { idProduto, nome,
//   categoria, ativo, quantidade, quantidadeMl } ] }. quantidadeMl só vem em linha em ml (aí quantidade = 1).
// - PUT /combos/{id}/componentes { componentes: [ { idProduto, quantidade } | { idProduto, quantidadeMl } ] }
//   (produtos_criar, 1 a 50 itens): substitui a lista inteira. Cada linha leva UM dos dois; ml só em DRINK e só de
//   garrafa (BEBIDA_UNIDADE ativa com volumeMl > 0). 400: vazia, item nulo, quantidade ou ml ≤ 0, inexistente,
//   repetido, o próprio dono, COMBO ou DRINK como componente, excluído, ml em item que não é garrafa com volume.
//   A mensagem do back é mostrada como veio.
// - Combo: só unidades ("por combo"). Drink: cada ingrediente em "Unidades" ou "ml" ("por drink"); drink sem
//   composição não pode ser vendido.
// - onSalvo(dados): opcional, chamado com o ComboDTO depois de salvar (Produtos atualiza o selo "Sem composição").
// - iniciarEdicao: logo depois de cadastrar o combo ou drink (Produtos), abre direto em edição se ainda não há itens.

const MAX_COMPONENTES = 50

const autenticacao = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem('tokenAdega')}` },
})

const moeda = (valor) =>
  valor == null ? '—' : Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

// Textos que mudam com o dono da composição. O combo mantém os textos de antes.
const TEXTOS = {
  combo: {
    dono: 'combo',
    item: 'componente',
    itemMaiusculo: 'Componente',
    titulo: 'Composição do combo',
    excluido: 'combo excluído',
    vazio: 'Este combo ainda não tem componentes. A venda dele não baixa nada do estoque.',
    itemExcluido: 'Há componente excluído. Para salvar uma nova composição, troque-o ou remova-o.',
    nota: 'A lista salva substitui a atual. Sem combo dentro de combo e sem produtos excluídos.',
    precisaUm: 'O combo precisa de pelo menos um componente.',
    repetido: 'Produto repetido: junte as quantidades em uma linha.',
    sucesso: 'Composição salva. As próximas vendas do combo já usam a nova lista.',
  },
  drink: {
    dono: 'drink',
    item: 'ingrediente',
    itemMaiusculo: 'Ingrediente',
    titulo: 'Composição do drink',
    excluido: 'drink excluído',
    vazio: 'Este drink ainda não tem ingredientes. Sem composição ele não pode ser vendido.',
    itemExcluido: 'Há ingrediente excluído. Para salvar uma nova composição, troque-o ou remova-o.',
    nota: 'A lista salva substitui a atual. Em ml, só garrafas (Bebida unidade com volume). Sem combo ou drink como ingrediente e sem produtos excluídos.',
    precisaUm: 'O drink precisa de pelo menos um ingrediente.',
    repetido: 'Produto repetido: um produto só pode aparecer uma vez no drink.',
    sucesso: 'Composição salva. As próximas vendas do drink já baixam estes ingredientes.',
  },
}

const SEM_COMPOSICAO_PROPRIA = ['COMBO', 'DRINK']

function mensagemDoErro(erro, padrao, textos = TEXTOS.combo) {
  const status = erro.response?.status
  const mensagem = erro.response?.data?.message
  if (mensagem) return mensagem
  if (status === 403) return `Você não tem permissão para alterar a composição do ${textos.dono}.`
  if (status === 404) return textos.dono === 'drink' ? 'Drink não encontrado.' : 'Combo não encontrado.'
  if (status === 400) return `Composição inválida. Confira os ${textos.item}s.`
  return padrao
}

// Linha controlada do editor. modo: "unidades" (quantidade) ou "ml" (quantidadeMl, só no drink).
let proximaChave = 1
const novaLinha = (idProduto = '', quantidade = '', modo = 'unidades', quantidadeMl = '') => ({
  chave: proximaChave++,
  idProduto: String(idProduto),
  modo,
  quantidade: String(quantidade),
  quantidadeMl: String(quantidadeMl),
})

// Mesmas regras do back, para avisar antes de enviar. Retorna { geral, linhas: { [chave]: texto } }.
function validar(linhas, idCombo, infoDe, textos, ehGarrafa) {
  const erros = { geral: '', linhas: {} }
  if (linhas.length === 0) erros.geral = textos.precisaUm
  if (linhas.length > MAX_COMPONENTES) erros.geral = `O ${textos.dono} pode ter até ${MAX_COMPONENTES} ${textos.item}s.`
  const vistos = new Set()
  for (const linha of linhas) {
    const emMl = linha.modo === 'ml'
    const valor = Number(emMl ? linha.quantidadeMl : linha.quantidade)
    let texto = ''
    if (!linha.idProduto) texto = 'Escolha o produto.'
    else if (Number(linha.idProduto) === Number(idCombo)) texto = `O ${textos.dono} não pode conter ele mesmo.`
    else if (SEM_COMPOSICAO_PROPRIA.includes(infoDe(linha.idProduto).categoria)) {
      texto = 'Não é possível colocar um combo ou drink dentro de outro.'
    }
    else if (infoDe(linha.idProduto).inativo) texto = 'Produto excluído: troque ou remova.'
    else if (vistos.has(linha.idProduto)) texto = textos.repetido
    else if (emMl && !ehGarrafa(linha.idProduto)) texto = 'Em ml, escolha uma garrafa (Bebida unidade com volume).'
    else if (!Number.isInteger(valor) || valor <= 0) {
      texto = emMl ? 'ml por drink: número inteiro maior que zero.' : 'Quantidade: número inteiro maior que zero.'
    }
    if (linha.idProduto) vistos.add(linha.idProduto)
    if (texto) erros.linhas[linha.chave] = texto
  }
  return erros
}

const qtdPorItem = (c, ehDrink) => {
  if (!ehDrink) return c.quantidade
  return c.quantidadeMl != null ? `${c.quantidadeMl} ml` : `${c.quantidade} un`
}

function ComposicaoCombo({ combo, produtos, podeEditar, onFechar, onSalvo, iniciarEdicao = false }) {
  const idCombo = combo.idProduto
  const ehDrink = categoriaDe(combo) === 'DRINK'
  const textos = ehDrink ? TEXTOS.drink : TEXTOS.combo
  const [versao, setVersao] = useState(0)
  const [resultado, setResultado] = useState({ versao: -1, dados: null, erro: null })
  const [editando, setEditando] = useState(false)
  const [linhas, setLinhas] = useState([])
  const [tentouSalvar, setTentouSalvar] = useState(false)
  const [salvando, setSalvando] = useState(false)
  const [erroSalvar, setErroSalvar] = useState('')
  const [aviso, setAviso] = useState('')

  useEffect(() => {
    let ativo = true
    api.get(`/combos/${idCombo}`, autenticacao())
      .then((resposta) => {
        if (!ativo) return
        setResultado({ versao, dados: resposta.data, erro: null })
        if (iniciarEdicao && podeEditar && versao === 0 && (resposta.data?.componentes ?? []).length === 0) {
          setLinhas([novaLinha('', 1)])
          setEditando(true)
        }
      })
      .catch((erro) => {
        console.error(erro)
        if (ativo) setResultado({ versao, dados: null, erro: mensagemDoErro(erro, 'Não foi possível carregar a composição.', textos) })
      })
    return () => { ativo = false }
  }, [idCombo, versao, iniciarEdicao, podeEditar, textos])

  useEffect(() => {
    const fecharEsc = (evento) => { if (evento.key === 'Escape') onFechar() }
    document.addEventListener('keydown', fecharEsc)
    return () => document.removeEventListener('keydown', fecharEsc)
  }, [onFechar])

  const carregando = resultado.versao !== versao
  const dados = resultado.dados
  const componentes = dados?.componentes ?? []

  // Produtos que podem entrar: ativos, que não são combo nem drink e não são o próprio dono.
  const elegiveis = produtos
    .filter((p) => p.ativo !== false && !SEM_COMPOSICAO_PROPRIA.includes(categoriaDe(p)) && p.idProduto !== idCombo)
    .sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'))
  // Linha em ml (só drink): garrafas, isto é, BEBIDA_UNIDADE ativas com volume.
  const garrafas = elegiveis.filter((p) => categoriaDe(p) === 'BEBIDA_UNIDADE' && Number(p.volumeMl) > 0)
  const ehGarrafa = (id) => garrafas.some((p) => String(p.idProduto) === String(id))
  const opcoesDo = (modo) => (modo === 'ml' ? garrafas : elegiveis)

  // Nome/categoria/situação de um id: da lista de produtos ou, para componentes atuais fora dela
  // (ex.: excluídos), do próprio ComboDTO.
  function infoDe(id) {
    const produto = produtos.find((p) => String(p.idProduto) === String(id))
    if (produto) return { nome: produto.nome, categoria: categoriaDe(produto), inativo: produto.ativo === false }
    const componente = componentes.find((c) => String(c.idProduto) === String(id))
    if (componente) return { nome: componente.nome, categoria: componente.categoria, inativo: componente.ativo === false }
    return { nome: `Produto #${id}`, categoria: '', inativo: false }
  }

  function comecarEdicao() {
    setLinhas(
      componentes.length > 0
        ? componentes.map((c) =>
            c.quantidadeMl != null
              ? novaLinha(c.idProduto, 1, 'ml', c.quantidadeMl)
              : novaLinha(c.idProduto, c.quantidade),
          )
        : [novaLinha('', 1)],
    )
    setTentouSalvar(false)
    setErroSalvar('')
    setAviso('')
    setEditando(true)
  }

  function alterarLinha(chave, campo, valor) {
    setLinhas((atuais) => atuais.map((linha) => (linha.chave === chave ? { ...linha, [campo]: valor } : linha)))
  }

  // Trocar Unidades ↔ ml limpa o produto quando ele não vale no novo modo.
  function trocarModo(chave, modo) {
    setLinhas((atuais) => atuais.map((linha) => {
      if (linha.chave !== chave) return linha
      const continua = opcoesDo(modo).some((p) => String(p.idProduto) === linha.idProduto)
      return { ...linha, modo, idProduto: continua ? linha.idProduto : '' }
    }))
  }

  const erros = validar(linhas, idCombo, infoDe, textos, ehGarrafa)
  const temErro = Boolean(erros.geral) || Object.keys(erros.linhas).length > 0

  async function salvar(evento) {
    evento.preventDefault()
    setTentouSalvar(true)
    if (temErro) return
    setSalvando(true)
    setErroSalvar('')
    try {
      const resposta = await api.put(
        `/combos/${idCombo}/componentes`,
        {
          componentes: linhas.map((l) =>
            ehDrink && l.modo === 'ml'
              ? { idProduto: Number(l.idProduto), quantidadeMl: Number(l.quantidadeMl) }
              : { idProduto: Number(l.idProduto), quantidade: Number(l.quantidade) },
          ),
        },
        autenticacao(),
      )
      setResultado({ versao, dados: resposta.data, erro: null })
      onSalvo?.(resposta.data)
      setEditando(false)
      setAviso(textos.sucesso)
    } catch (erro) {
      console.error(erro)
      setErroSalvar(mensagemDoErro(erro, 'Não foi possível salvar a composição.', textos))
    } finally {
      setSalvando(false)
    }
  }

  return createPortal(
    <div className="hp-fundo" onClick={onFechar}>
      <div
        className="hp-modal cc-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cc-titulo"
        onClick={(evento) => evento.stopPropagation()}
      >
        <div className="hp-topo">
          <div>
            <h2 id="cc-titulo">{textos.titulo}</h2>
            <p>
              {dados?.nome ?? combo.nome} · {moeda(dados?.preco ?? combo.preco)}
              {(dados ? dados.ativo === false : combo.ativo === false) && ` · ${textos.excluido}`}
            </p>
          </div>
          <button type="button" className="hp-fechar" aria-label="Fechar composição" onClick={onFechar}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        {aviso && <p className="hp-aviso cc-sucesso" role="status">{aviso}</p>}

        {carregando && <p className="hp-info">Carregando…</p>}
        {!carregando && resultado.erro && (
          <div className="hp-aviso hp-erro" role="alert">
            {resultado.erro}{' '}
            <button type="button" className="cc-link" onClick={() => setVersao((v) => v + 1)}>Tentar de novo</button>
          </div>
        )}

        {!carregando && dados && !editando && (
          <>
            {componentes.length === 0 ? (
              <p className="hp-info">{textos.vazio}</p>
            ) : (
              <div className="hp-tabela-wrap">
                <table className="hp-tabela">
                  <thead>
                    <tr>
                      <th>{textos.itemMaiusculo}</th>
                      <th>Categoria</th>
                      <th className="hp-num">Qtd. por {textos.dono}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {componentes.map((c) => (
                      <tr key={c.idProduto}>
                        <td>
                          {c.nome}
                          {c.ativo === false && <span className="cc-selo-inativo">Excluído</span>}
                        </td>
                        <td>{rotuloCategoria(c.categoria)}</td>
                        <td className="hp-num">{qtdPorItem(c, ehDrink)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {componentes.some((c) => c.ativo === false) && (
              <p className="cc-nota">{textos.itemExcluido}</p>
            )}
            <div className="cc-acoes">
              <button type="button" className="cc-secundario" onClick={onFechar}>Fechar</button>
              {podeEditar && (
                <button type="button" className="cc-primario" onClick={comecarEdicao}>Editar composição</button>
              )}
            </div>
          </>
        )}

        {!carregando && dados && editando && (
          <form className="cc-form" onSubmit={salvar} noValidate>
            <p className="cc-nota">{textos.nota}</p>
            <ul className="cc-linhas">
              {linhas.map((linha) => {
                const emMl = ehDrink && linha.modo === 'ml'
                const opcoes = opcoesDo(emMl ? 'ml' : 'unidades')
                const naLista = opcoes.some((p) => String(p.idProduto) === linha.idProduto)
                const erroLinha = tentouSalvar ? erros.linhas[linha.chave] : ''
                return (
                  <li key={linha.chave}>
                    <div className={ehDrink ? 'cc-campos cc-campos-drink' : 'cc-campos'}>
                      {ehDrink && (
                        <select
                          aria-label="Medida do ingrediente"
                          value={linha.modo}
                          onChange={(e) => trocarModo(linha.chave, e.target.value)}
                        >
                          <option value="unidades">Unidades</option>
                          <option value="ml">ml</option>
                        </select>
                      )}
                      <select
                        aria-label={`Produto do ${textos.item}`}
                        value={linha.idProduto}
                        onChange={(e) => alterarLinha(linha.chave, 'idProduto', e.target.value)}
                        aria-invalid={Boolean(erroLinha)}
                      >
                        <option value="">Escolha o produto…</option>
                        {linha.idProduto && !naLista && (
                          <option value={linha.idProduto}>
                            {infoDe(linha.idProduto).nome}{infoDe(linha.idProduto).inativo ? ' (excluído)' : ''}
                          </option>
                        )}
                        {opcoes.map((p) => (
                          <option key={p.idProduto} value={p.idProduto}>
                            {p.nome} · {emMl
                              ? `${Number(p.volumeMl).toLocaleString('pt-BR')} ml`
                              : rotuloCategoria(categoriaDe(p))}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        inputMode="numeric"
                        aria-label={emMl ? 'ml por drink' : ehDrink ? 'Qtd. por drink' : 'Quantidade por combo'}
                        placeholder={emMl ? 'ml' : undefined}
                        value={emMl ? linha.quantidadeMl : linha.quantidade}
                        onChange={(e) => alterarLinha(linha.chave, emMl ? 'quantidadeMl' : 'quantidade', e.target.value)}
                      />
                      <button
                        type="button"
                        className="cc-remover"
                        aria-label={`Remover ${textos.item}`}
                        onClick={() => setLinhas((atuais) => atuais.filter((l) => l.chave !== linha.chave))}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </div>
                    {erroLinha && <small className="cc-erro-linha">{erroLinha}</small>}
                  </li>
                )
              })}
            </ul>
            <button
              type="button"
              className="cc-link"
              onClick={() => setLinhas((atuais) => [...atuais, novaLinha('', 1)])}
              disabled={linhas.length >= MAX_COMPONENTES}
            >
              <Plus size={14} aria-hidden="true" /> Adicionar {textos.item}
            </button>

            {tentouSalvar && erros.geral && <p className="hp-aviso hp-erro" role="alert">{erros.geral}</p>}
            {erroSalvar && <p className="hp-aviso hp-erro" role="alert">{erroSalvar}</p>}

            <div className="cc-acoes">
              <button type="button" className="cc-secundario" onClick={() => setEditando(false)} disabled={salvando}>
                Cancelar
              </button>
              <button type="submit" className="cc-primario" disabled={salvando || (tentouSalvar && temErro)}>
                {salvando ? 'Salvando…' : 'Salvar composição'}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  )
}

export default ComposicaoCombo
