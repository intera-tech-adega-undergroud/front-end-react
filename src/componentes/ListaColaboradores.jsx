import { useEffect, useState } from 'react'
import api from '../services/api'
import { temPermissao } from '../utils/permissoes'
import PermissoesCheckboxes from './PermissoesCheckboxes'
import './ListaColaboradores.css'

// O `api` não anexa o token sozinho: cada chamada envia o cabeçalho, como nas demais telas.
const autenticacao = () => ({ headers: { Authorization: `Bearer ${localStorage.getItem('tokenAdega')}` } })

const SENHA_FORTE = /^(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,72}$/

function mensagemDeErro(erro, padrao) {
  const resposta = erro.response
  if (!resposta) return 'Erro de conexão com o servidor'
  if (resposta.status === 401) return 'Sessão expirada, faça login novamente'
  if (resposta.data?.message) return resposta.data.message
  if (resposta.status === 403) return 'Você não tem permissão para esta ação'
  return padrao
}

function mascararTelefone(valor) {
  const nums = String(valor ?? '').replace(/\D/g, '').slice(0, 11)
  if (nums.length <= 2) return nums
  if (nums.length <= 6) return `(${nums.slice(0, 2)}) ${nums.slice(2)}`
  if (nums.length <= 10) return `(${nums.slice(0, 2)}) ${nums.slice(2, 6)}-${nums.slice(6)}`
  return `(${nums.slice(0, 2)}) ${nums.slice(2, 7)}-${nums.slice(7)}`
}

// Lista a equipe e oferece editar, desativar/reativar e definir senha temporária.
// `versao` muda quando um novo usuário é cadastrado, para recarregar a lista.
function ListaColaboradores({ versao }) {
  const [equipe, setEquipe] = useState([])
  const [carregando, setCarregando] = useState(true)
  const [erro, setErro] = useState('')
  const [aviso, setAviso] = useState('')
  const [recarga, setRecarga] = useState(0)

  const [editando, setEditando] = useState(null)
  const [formEdicao, setFormEdicao] = useState({ nome: '', celular: '', permissoes: [] })
  const [redefinindo, setRedefinindo] = useState(null)
  const [novaSenha, setNovaSenha] = useState('')
  const [erroModal, setErroModal] = useState('')
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    let ativo = true
    api
      .get('/funcionarios', autenticacao())
      .then((resposta) => {
        if (!ativo) return
        setEquipe(resposta.data)
        setErro('')
      })
      .catch((e) => {
        if (ativo) setErro(mensagemDeErro(e, 'Não foi possível carregar os usuários'))
      })
      .finally(() => {
        if (ativo) setCarregando(false)
      })
    return () => {
      ativo = false
    }
  }, [versao, recarga])

  const recarregar = () => setRecarga((n) => n + 1)

  const abrirEdicao = (pessoa) => {
    setErroModal('')
    setFormEdicao({
      nome: pessoa.nome ?? '',
      celular: mascararTelefone(pessoa.celular),
      permissoes: pessoa.permissoes,
    })
    setEditando(pessoa)
  }

  const salvarEdicao = async (e) => {
    e.preventDefault()
    if (!formEdicao.nome.trim()) return setErroModal('Informe o nome')
    if (formEdicao.permissoes.length === 0) return setErroModal('Selecione pelo menos uma permissão')

    setSalvando(true)
    try {
      await api.put(`/funcionarios/${editando.id}`, formEdicao, autenticacao())
      setEditando(null)
      setAviso('Usuário atualizado')
      recarregar()
    } catch (e2) {
      setErroModal(mensagemDeErro(e2, 'Não foi possível salvar as alterações'))
    } finally {
      setSalvando(false)
    }
  }

  const alterarSituacao = async (pessoa) => {
    const desativando = pessoa.ativo
    if (desativando && !window.confirm(`Desativar ${pessoa.nome}? Ele não conseguirá mais entrar no sistema. O histórico de vendas é mantido.`)) {
      return
    }
    try {
      await api.patch(`/funcionarios/${pessoa.id}/${desativando ? 'desativar' : 'reativar'}`, null, autenticacao())
      setErro('')
      setAviso(desativando ? 'Usuário desativado' : 'Usuário reativado')
      recarregar()
    } catch (e) {
      setAviso('')
      setErro(mensagemDeErro(e, 'Não foi possível alterar a situação do usuário'))
    }
  }

  const abrirSenha = (pessoa) => {
    setErroModal('')
    setNovaSenha('')
    setRedefinindo(pessoa)
  }

  const salvarSenha = async (e) => {
    e.preventDefault()
    if (!SENHA_FORTE.test(novaSenha)) {
      return setErroModal('A senha deve ter de 8 a 72 caracteres, com letra maiúscula, número e caractere especial')
    }

    setSalvando(true)
    try {
      await api.patch(`/funcionarios/${redefinindo.id}/senha`, { novaSenha }, autenticacao())
      setRedefinindo(null)
      setAviso('Senha temporária definida. Informe-a ao colaborador.')
    } catch (e2) {
      setErroModal(mensagemDeErro(e2, 'Não foi possível redefinir a senha'))
    } finally {
      setSalvando(false)
    }
  }

  const podeEditar = temPermissao('usuarios_editar')
  const podeDesativar = temPermissao('usuarios_desativar')
  const podeRedefinir = temPermissao('usuarios_reset')

  return (
    <section className="eq-secao">
      <div className="eq-cabecalho">
        <h2>Equipe</h2>
        <p>Edite o acesso, desative quem saiu ou defina uma senha temporária.</p>
      </div>

      {erro && <div className="eq-aviso eq-erro">{erro}</div>}
      {aviso && <div className="eq-aviso eq-ok">{aviso}</div>}

      <div className="eq-tabela-wrap">
        <table className="eq-tabela">
          <thead>
            <tr>
              <th>Nome</th>
              <th>E-mail</th>
              <th>Situação</th>
              <th>Permissões</th>
              <th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {carregando && (
              <tr>
                <td colSpan="5">Carregando…</td>
              </tr>
            )}
            {!carregando && equipe.length === 0 && !erro && (
              <tr>
                <td colSpan="5">Nenhum usuário cadastrado.</td>
              </tr>
            )}
            {equipe.map((pessoa) => (
              <tr key={pessoa.id} className={pessoa.ativo ? '' : 'eq-inativo'}>
                <td>{pessoa.nome}</td>
                <td>{pessoa.email}</td>
                <td>
                  <span className={pessoa.ativo ? 'eq-selo eq-selo-ativo' : 'eq-selo eq-selo-inativo'}>
                    {pessoa.ativo ? 'Ativo' : 'Desativado'}
                  </span>
                </td>
                <td>{pessoa.permissoes.length}</td>
                <td className="eq-acoes">
                  {podeEditar && (
                    <button type="button" onClick={() => abrirEdicao(pessoa)}>
                      Editar
                    </button>
                  )}
                  {podeRedefinir && (
                    <button type="button" onClick={() => abrirSenha(pessoa)}>
                      Senha
                    </button>
                  )}
                  {podeDesativar && (
                    <button type="button" className={pessoa.ativo ? 'eq-perigo' : ''} onClick={() => alterarSituacao(pessoa)}>
                      {pessoa.ativo ? 'Desativar' : 'Reativar'}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editando && (
        <div className="eq-fundo" onClick={() => setEditando(null)}>
          <form className="eq-modal" onClick={(e) => e.stopPropagation()} onSubmit={salvarEdicao}>
            <h3>Editar {editando.email}</h3>
            {erroModal && <div className="eq-aviso eq-erro">{erroModal}</div>}

            <div className="eq-linha">
              <label>
                Nome
                <input
                  value={formEdicao.nome}
                  maxLength={45}
                  onChange={(e) => setFormEdicao({ ...formEdicao, nome: e.target.value })}
                />
              </label>
              <label>
                Telefone
                <input
                  value={formEdicao.celular}
                  onChange={(e) => setFormEdicao({ ...formEdicao, celular: mascararTelefone(e.target.value) })}
                />
              </label>
            </div>

            <PermissoesCheckboxes
              selecionadas={formEdicao.permissoes}
              onAlterar={(permissoes) => setFormEdicao({ ...formEdicao, permissoes })}
            />

            <div className="eq-botoes">
              <button type="button" onClick={() => setEditando(null)}>
                Cancelar
              </button>
              <button type="submit" className="eq-primario" disabled={salvando}>
                Salvar
              </button>
            </div>
          </form>
        </div>
      )}

      {redefinindo && (
        <div className="eq-fundo" onClick={() => setRedefinindo(null)}>
          <form className="eq-modal eq-modal-estreito" onClick={(e) => e.stopPropagation()} onSubmit={salvarSenha}>
            <h3>Senha temporária de {redefinindo.nome}</h3>
            {erroModal && <div className="eq-aviso eq-erro">{erroModal}</div>}

            <label>
              Nova senha
              <input
                type="text"
                autoComplete="off"
                value={novaSenha}
                onChange={(e) => setNovaSenha(e.target.value)}
              />
            </label>
            <p className="eq-dica">
              Mínimo de 8 caracteres, com letra maiúscula, número e caractere especial. Combine a troca com o
              colaborador: o acesso atual dele continua valendo até ele entrar de novo.
            </p>

            <div className="eq-botoes">
              <button type="button" onClick={() => setRedefinindo(null)}>
                Cancelar
              </button>
              <button type="submit" className="eq-primario" disabled={salvando}>
                Definir senha
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  )
}

export default ListaColaboradores
