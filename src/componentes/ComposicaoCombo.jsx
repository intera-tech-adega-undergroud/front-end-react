import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Plus, Trash2, X } from 'lucide-react'
import api from '../services/api'
import { categoriaDe, rotuloCategoria } from '../utils/categorias'
import './HistoricoPrecoProduto.css'
import './ComposicaoCombo.css'

// Composição do combo (D-P, item 15).
// - GET /combos/{id} (autenticado) → ComboDTO { idCombo, nome, preco, ativo, componentes[ { idProduto, nome,
//   categoria, ativo, quantidade } ] }
// - PUT /combos/{id}/componentes { componentes: [ { idProduto, quantidade } ] } (produtos_criar, 1 a 50 itens):
//   substitui a lista inteira. 400: vazia, item nulo, quantidade ≤ 0, inexistente, repetido, o próprio combo, outro
//   COMBO, excluído, produto {id} não é COMBO. A mensagem do back é mostrada como veio.
// - iniciarEdicao: logo depois de cadastrar o combo (Produtos), abre direto em edição se ainda não há componentes.

const MAX_COMPONENTES = 50

const autenticacao = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem('tokenAdega')}` },
})

const moeda = (valor) =>
  valor == null ? '—' : Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

function mensagemDoErro(erro, padrao) {
  const status = erro.response?.status
  const mensagem = erro.response?.data?.message
  if (mensagem) return mensagem
  if (status === 403) return 'Você não tem permissão para alterar a composição do combo.'
  if (status === 404) return 'Combo não encontrado.'
  if (status === 400) return 'Composição inválida. Confira os componentes.'
  return padrao
}

let proximaChave = 1
const novaLinha = (idProduto = '', quantidade = '') => ({ chave: proximaChave++, idProduto: String(idProduto), quantidade: String(quantidade) })

// Mesmas regras do back, para avisar antes de enviar. Retorna { geral, linhas: { [chave]: texto } }.
function validar(linhas, idCombo, infoDe) {
  const erros = { geral: '', linhas: {} }
  if (linhas.length === 0) erros.geral = 'O combo precisa de pelo menos um componente.'
  if (linhas.length > MAX_COMPONENTES) erros.geral = `O combo pode ter até ${MAX_COMPONENTES} componentes.`
  const vistos = new Set()
  for (const linha of linhas) {
    const quantidade = Number(linha.quantidade)
    let texto = ''
    if (!linha.idProduto) texto = 'Escolha o produto.'
    else if (Number(linha.idProduto) === Number(idCombo)) texto = 'O combo não pode conter ele mesmo.'
    else if (infoDe(linha.idProduto).categoria === 'COMBO') texto = 'Não é possível colocar um combo dentro de outro.'
    else if (infoDe(linha.idProduto).inativo) texto = 'Produto excluído: troque ou remova.'
    else if (vistos.has(linha.idProduto)) texto = 'Produto repetido: junte as quantidades em uma linha.'
    else if (!Number.isInteger(quantidade) || quantidade <= 0) texto = 'Quantidade: número inteiro maior que zero.'
    if (linha.idProduto) vistos.add(linha.idProduto)
    if (texto) erros.linhas[linha.chave] = texto
  }
  return erros
}

function ComposicaoCombo({ combo, produtos, podeEditar, onFechar, iniciarEdicao = false }) {
  const idCombo = combo.idProduto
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
        if (ativo) setResultado({ versao, dados: null, erro: mensagemDoErro(erro, 'Não foi possível carregar a composição.') })
      })
    return () => { ativo = false }
  }, [idCombo, versao, iniciarEdicao, podeEditar])

  useEffect(() => {
    const fecharEsc = (evento) => { if (evento.key === 'Escape') onFechar() }
    document.addEventListener('keydown', fecharEsc)
    return () => document.removeEventListener('keydown', fecharEsc)
  }, [onFechar])

  const carregando = resultado.versao !== versao
  const dados = resultado.dados
  const componentes = dados?.componentes ?? []

  // Produtos que podem entrar: ativos, que não são combo e não são o próprio combo.
  const elegiveis = produtos
    .filter((p) => p.ativo !== false && categoriaDe(p) !== 'COMBO' && p.idProduto !== idCombo)
    .sort((a, b) => String(a.nome).localeCompare(String(b.nome), 'pt-BR'))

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
    setLinhas(componentes.length > 0 ? componentes.map((c) => novaLinha(c.idProduto, c.quantidade)) : [novaLinha('', 1)])
    setTentouSalvar(false)
    setErroSalvar('')
    setAviso('')
    setEditando(true)
  }

  function alterarLinha(chave, campo, valor) {
    setLinhas((atuais) => atuais.map((linha) => (linha.chave === chave ? { ...linha, [campo]: valor } : linha)))
  }

  const erros = validar(linhas, idCombo, infoDe)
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
        { componentes: linhas.map((l) => ({ idProduto: Number(l.idProduto), quantidade: Number(l.quantidade) })) },
        autenticacao(),
      )
      setResultado({ versao, dados: resposta.data, erro: null })
      setEditando(false)
      setAviso('Composição salva. As próximas vendas do combo já usam a nova lista.')
    } catch (erro) {
      console.error(erro)
      setErroSalvar(mensagemDoErro(erro, 'Não foi possível salvar a composição.'))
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
            <h2 id="cc-titulo">Composição do combo</h2>
            <p>
              {dados?.nome ?? combo.nome} · {moeda(dados?.preco ?? combo.preco)}
              {(dados ? dados.ativo === false : combo.ativo === false) && ' · combo excluído'}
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
              <p className="hp-info">Este combo ainda não tem componentes. A venda dele não baixa nada do estoque.</p>
            ) : (
              <div className="hp-tabela-wrap">
                <table className="hp-tabela">
                  <thead>
                    <tr>
                      <th>Componente</th>
                      <th>Categoria</th>
                      <th className="hp-num">Qtd. por combo</th>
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
                        <td className="hp-num">{c.quantidade}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {componentes.some((c) => c.ativo === false) && (
              <p className="cc-nota">Há componente excluído. Para salvar uma nova composição, troque-o ou remova-o.</p>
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
            <p className="cc-nota">A lista salva substitui a atual. Sem combo dentro de combo e sem produtos excluídos.</p>
            <ul className="cc-linhas">
              {linhas.map((linha) => {
                const naLista = elegiveis.some((p) => String(p.idProduto) === linha.idProduto)
                const erroLinha = tentouSalvar ? erros.linhas[linha.chave] : ''
                return (
                  <li key={linha.chave}>
                    <div className="cc-campos">
                      <select
                        aria-label="Produto do componente"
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
                        {elegiveis.map((p) => (
                          <option key={p.idProduto} value={p.idProduto}>
                            {p.nome} · {rotuloCategoria(categoriaDe(p))}
                          </option>
                        ))}
                      </select>
                      <input
                        type="number"
                        min="1"
                        step="1"
                        inputMode="numeric"
                        aria-label="Quantidade por combo"
                        value={linha.quantidade}
                        onChange={(e) => alterarLinha(linha.chave, 'quantidade', e.target.value)}
                      />
                      <button
                        type="button"
                        className="cc-remover"
                        aria-label="Remover componente"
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
              <Plus size={14} aria-hidden="true" /> Adicionar componente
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
