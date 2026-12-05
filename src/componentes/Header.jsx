import './Header.css'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import api from '../services/api'
import { temPermissao } from '../utils/permissoes'
import { PERMISSOES_REPOSICAO, gravidadeMaisAlta, infoGravidade } from '../utils/gravidade'
import AcoesReposicao from './AcoesReposicao'

// Notificações do sino: produtos para repor (GET /eventos/dashboard/reposicao, lista inteira).
// Só consulta com vendas_historico ou estoque_ver. Atualiza ao abrir e a cada 60 s, em segundo
// plano: erro de atualização mantém a última lista e não mostra nada fora do dropdown.
const INTERVALO_MS = 60000

const inteiro = (valor) => Number(valor ?? 0).toLocaleString('pt-BR')

function useReposicao(ativo) {
  const [versao, setVersao] = useState(0)
  const [estado, setEstado] = useState({ itens: null, erro: null })

  useEffect(() => {
    if (!ativo) return undefined
    let vigente = true

    api.get('/eventos/dashboard/reposicao', {
      headers: { Authorization: `Bearer ${localStorage.getItem('tokenAdega')}` },
    })
      .then((resposta) => {
        if (vigente) setEstado({ itens: Array.isArray(resposta.data) ? resposta.data : [], erro: null })
      })
      .catch((erro) => {
        console.error(erro)
        const mensagem = erro.response?.data?.message || 'Não foi possível atualizar a reposição.'
        if (vigente) setEstado((anterior) => ({ ...anterior, erro: mensagem }))
      })

    // O intervalo recomeça a cada consulta (inclusive a feita ao abrir o dropdown).
    const timer = setTimeout(() => setVersao((v) => v + 1), INTERVALO_MS)
    return () => {
      vigente = false
      clearTimeout(timer)
    }
  }, [ativo, versao])

  return { ...estado, atualizar: () => setVersao((v) => v + 1) }
}

function Notificacoes() {
  const [aberto, setAberto] = useState(false)
  const { itens, erro, atualizar } = useReposicao(true)
  const caixaRef = useRef(null)

  useEffect(() => {
    if (!aberto) return undefined
    const fecharFora = (evento) => {
      if (caixaRef.current && !caixaRef.current.contains(evento.target)) setAberto(false)
    }
    const fecharEsc = (evento) => {
      if (evento.key === 'Escape') setAberto(false)
    }
    document.addEventListener('mousedown', fecharFora)
    document.addEventListener('keydown', fecharEsc)
    return () => {
      document.removeEventListener('mousedown', fecharFora)
      document.removeEventListener('keydown', fecharEsc)
    }
  }, [aberto])

  function alternar() {
    if (!aberto) atualizar()
    setAberto((v) => !v)
  }

  const lista = itens ?? []
  const total = lista.length
  const maisAlta = gravidadeMaisAlta(lista)
  const tomContador = maisAlta ? infoGravidade(maisAlta).tom : 'media'
  const rotuloBotao = total > 0
    ? `Notificações: ${total} ${total === 1 ? 'produto' : 'produtos'} para repor`
    : 'Notificações'

  return (
    <div className="app-header__notificacoes" ref={caixaRef}>
      <button
        type="button"
        className="app-header__bell"
        aria-label={rotuloBotao}
        aria-haspopup="true"
        aria-expanded={aberto}
        onClick={alternar}
      >
        <IconeSino />
        {total > 0 && (
          <span className={`app-header__contador hd-cont-${tomContador}`} aria-hidden="true">
            {total > 99 ? '99+' : total}
          </span>
        )}
      </button>

      {aberto && (
        <div className="hd-dropdown" role="region" aria-label="Produtos para repor">
          <div className="hd-dropdown-topo">
            <strong>Reposição</strong>
            <span>{total > 0 ? `${total} ${total === 1 ? 'produto' : 'produtos'}` : ''}</span>
          </div>

          {erro && <p className="hd-erro" role="alert">{erro}</p>}
          {itens === null && !erro && <p className="hd-info">Carregando…</p>}
          {itens !== null && total === 0 && <p className="hd-info">Nenhum produto abaixo do mínimo.</p>}

          {total > 0 && (
            <ul className="hd-lista">
              {lista.map((item) => {
                const info = infoGravidade(item.gravidade)
                const { Icone } = info
                return (
                  <li key={item.idProduto}>
                    <span className={`hd-selo ${info.tom ? `hd-grav-${info.tom}` : ''}`}>
                      <Icone size={13} aria-hidden="true" /> {info.rotulo}
                    </span>
                    <span className="hd-produto">
                      <span className="hd-nome">{item.nome}</span>
                      <span className="hd-qtd">Saldo {inteiro(item.saldo)} · Mínimo {inteiro(item.minimo)}</span>
                    </span>
                  </li>
                )
              })}
            </ul>
          )}

          <AcoesReposicao itens={lista} compacto />

          {temPermissao('produtos_ver') && (
            <Link className="hd-link" to="/produtos" onClick={() => setAberto(false)}>
              Ir para Produtos
            </Link>
          )}
        </div>
      )}
    </div>
  )
}

function IconeSino() {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path
        d="M15 17H9C7.34 17 6 15.66 6 14V11C6 8.24 8.24 6 11 6H13C15.76 6 18 8.24 18 11V14C18 15.66 16.66 17 15 17Z"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M10 19C10.53 19.61 11.23 20 12 20C12.77 20 13.47 19.61 14 19"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M8 7C8 4.79 9.79 3 12 3C14.21 3 16 4.79 16 7"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function Header({avatarSrc, onPerfilClick }) {

  // Lidos uma única vez na montagem (estado inicial), sem efeito.
  const [nomeUsuario] =
    useState(() => localStorage.getItem('nomeUsuario') || '')

  const [cargoUsuario] =
    useState(() => localStorage.getItem('cargoUsuario') || '')

  return (
    <header className="app-header">
      <div className="app-header__right">
        {PERMISSOES_REPOSICAO.some((codigo) => temPermissao(codigo)) ? (
          <Notificacoes />
        ) : (
          <button type="button" className="app-header__bell" aria-label="Notificações" disabled>
            <IconeSino />
          </button>
        )}

        <img
          className="app-header__avatar"
          src={avatarSrc}
          alt={`Avatar de ${nomeUsuario}`}
          style={{ cursor: 'pointer' }}
          onClick={onPerfilClick}
        />

        <div className="app-header__user" style={{ cursor: 'pointer' }} onClick={onPerfilClick}>
          <strong className="app-header__name">{nomeUsuario}</strong>
          <span className="app-header__role">{cargoUsuario}</span>
        </div>
      </div>
    </header>
  )
}

export default Header
