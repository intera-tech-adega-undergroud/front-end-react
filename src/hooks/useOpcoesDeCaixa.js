import { useEffect, useState } from 'react'
import api from '../services/api'
import { temPermissao } from '../utils/permissoes'

// Lista de caixas para escolha (filtro do histórico, escopo do dashboard):
// GET /caixas/paginados (vendas_registrar, caixa_abrir_fechar ou caixa_movimentar), do mais novo para o mais antigo.
// Sem caixa_abrir_fechar o back devolve só os caixas da própria pessoa. Sem nenhuma das três permissões,
// ou se a primeira página falhar, "falhou" fica true e a tela decide a alternativa.

const LIMITE_CAIXAS = 100

const autenticacao = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem('tokenAdega')}` },
})

export function podeListarCaixas() {
  return ['vendas_registrar', 'caixa_abrir_fechar', 'caixa_movimentar'].some((codigo) => temPermissao(codigo))
}

export function rotuloCaixa(caixa) {
  const data = caixa.abertoEm
    ? new Date(caixa.abertoEm).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
    : '—'
  return `#${caixa.id} · ${caixa.responsavel ?? '—'} · ${data}${caixa.status === 'ABERTO' ? ' (aberto)' : ''}`
}

export function useOpcoesDeCaixa() {
  const habilitado = podeListarCaixas()
  const [estado, setEstado] = useState({ lista: [], nextCursor: null, hasNext: false, falhou: !habilitado })
  const [cursorPedido, setCursorPedido] = useState(null)
  const [carregando, setCarregando] = useState(habilitado)

  useEffect(() => {
    if (!habilitado) return undefined
    let ativo = true
    const params = { limit: LIMITE_CAIXAS, ...(cursorPedido ? { cursor: cursorPedido } : {}) }

    api.get('/caixas/paginados', { ...autenticacao(), params })
      .then((resposta) => {
        if (!ativo) return
        setEstado((atual) => ({
          lista: [...atual.lista, ...resposta.data.content],
          nextCursor: resposta.data.nextCursor,
          hasNext: Boolean(resposta.data.hasNext && resposta.data.nextCursor),
          falhou: false,
        }))
      })
      .catch((erro) => {
        console.error(erro)
        // Na primeira página, marca a falha; depois, mantém o que já carregou.
        if (ativo) setEstado((atual) => ({ ...atual, hasNext: false, falhou: atual.lista.length === 0 }))
      })
      .finally(() => {
        if (ativo) setCarregando(false)
      })

    return () => { ativo = false }
  }, [habilitado, cursorPedido])

  function carregarMais() {
    if (!estado.nextCursor) return
    setCarregando(true)
    setCursorPedido(estado.nextCursor)
  }

  return { ...estado, carregando, carregarMais }
}
