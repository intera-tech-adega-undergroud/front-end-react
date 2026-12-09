import { CircleAlert, OctagonAlert, TriangleAlert } from 'lucide-react'

// Gravidade da reposição (GET /eventos/dashboard/reposicao), da mais alta para a mais baixa.
// `tom` vira o sufixo da classe de cor em cada tela (ex.: db-grav-critica, hd-grav-critica).
export const GRAVIDADE = {
  CRITICAL: { rotulo: 'Crítico', Icone: OctagonAlert, tom: 'critica' },
  HIGH: { rotulo: 'Alto', Icone: TriangleAlert, tom: 'alta' },
  MEDIUM: { rotulo: 'Médio', Icone: CircleAlert, tom: 'media' },
}

const ORDEM = Object.keys(GRAVIDADE)

export function infoGravidade(codigo) {
  return GRAVIDADE[codigo] ?? { rotulo: codigo ?? '—', Icone: CircleAlert, tom: '' }
}

// Gravidade mais alta presente na lista (ou null se vazia/desconhecida).
export function gravidadeMaisAlta(itens) {
  return ORDEM.find((codigo) => itens.some((item) => item.gravidade === codigo)) ?? null
}

// Quem pode consultar a reposição: o back aceita vendas_historico ou estoque_ver.
export const PERMISSOES_REPOSICAO = ['vendas_historico', 'estoque_ver']
