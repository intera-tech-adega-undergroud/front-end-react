import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { useState, useEffect } from 'react'
import { TrendingUp } from 'lucide-react'
import avatarPadrao from '../assets/avatarPadrao.svg'
import BotaoDashboard from '../componentes/BotaoDashboard'
import './Dashboard.css'
import api from '../services/api'
import { temPermissao } from '../utils/permissoes'



function MonthTick({ x, y, payload }) {

  if (!payload?.payload) {
    return null
  }

  return (
    <g transform={`translate(${x},${y})`}>
      <text
        x={0}
        y={0}
        dy={10}
        textAnchor="middle"
        fill="#A8B0B9"
        fontSize="10"
      >
        {payload.payload.dia}
      </text>

      <text
        x={0}
        y={0}
        dy={22}
        textAnchor="middle"
        fill="#77808A"
        fontSize="9"
      >
        {payload.payload.mes}
      </text>
    </g>
  )
}


// Formata um objeto Date local diretamente para AAAA-MM-DD ignorando o fuso UTC
function formatLocalDate(date) {
  const ano = date.getFullYear()
  const mes = String(date.getMonth() + 1).padStart(2, '0')
  const dia = String(date.getDate()).padStart(2, '0')
  return `${ano}-${mes}-${dia}`
}

function DashboardPage() {
  // Armazenamento de token JWT
  const token = localStorage.getItem('tokenAdega')

  // Os números do dashboard vêm do histórico de vendas; sem a permissão o backend responde 403.
  const podeVerVendas = temPermissao('vendas_historico')

  // Dados obtidos
  const [chartData, setChartData] = useState([])
  const [rankingData, setRankingData] = useState([])

  const [vendasMes, setVendasMes] = useState(null)
  const [faturamentoDia, setFaturamentoDia] = useState(null)

  // Variaveis de filtros
  const [metrica, setMetrica] = useState('totais')

  const [periodo, setPeriodo] = useState('este-mes')

  const hoje = new Date()
  const primeiroDiaDoMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1)

  const [startDate, setStartDate] = useState(formatLocalDate(primeiroDiaDoMes))
  const [endDate, setEndDate] = useState(formatLocalDate(hoje))

  // Funções com requisições na API

  // Dashboard
  const buscarGrafico = async () => {

    try {

      const response = await api.get('/eventos/grafico-dashboard', {
        params: {
          dataInicio: startDate,
          dataFim: endDate
        },
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      if (response.status === 204) {
        setChartData([])
        return
      }

      // Status de erro (4xx/5xx) agora lança exceção no Axios e cai no catch abaixo

      const dados = response.data

      const dadosFormatados = dados.map(item => {

        // item.data vira "2026-06-05T00:00:00"
        const data = new Date(item.data + 'T00:00:00')

        return {
          label: data.toLocaleDateString('pt-BR', {
            day: '2-digit',
            month: 'short'
          }),
          valor: item.valorTotalVendas
        }
      })

      console.log(dadosFormatados)

      setChartData(dadosFormatados)

    } catch (erro) {

      console.error(erro)
    }
  }

  // Ranking
  const buscarRanking = async () => {

    try {

      const response = await api.get('/eventos/ranking-funcionarios', {
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      if (response.status === 204) {
        setRankingData([])
        return
      }

      const dados = response.data

      const rankingFormatado = dados.map(item => ({
        nome: item.vendedor,
        valor: `R$ ${item.valorTotalVendido.toLocaleString('pt-BR')}`,
        avatar: avatarPadrao
      }))

      setRankingData(rankingFormatado)

    } catch (erro) {

      console.error(erro)
    }
  }

  // Vendas Mês
  const buscarVendasMes = async () => {

    try {

      const response = await api.get('/eventos/vendas-mes', {
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      if (response.status === 204) {
        return
      }

      const dados = response.data

      setVendasMes(dados)

    } catch (erro) {

      console.error(erro)
    }
  }

  // Faturamento dia
  const buscarFaturamentoDia = async () => {

    try {

      const response = await api.get('/eventos/faturamento-dia', {
        headers: {
          Authorization: `Bearer ${token}`
        }
      })

      if (response.status === 204) {
        return
      }

      const dados = response.data

      setFaturamentoDia(dados)

    } catch (erro) {

      console.error(erro)
    }
  }

  // Chamada de funções assim que a página carrega
  useEffect(() => {

    if (!podeVerVendas) return

    buscarGrafico()

    buscarRanking()

    buscarVendasMes()

    buscarFaturamentoDia()

  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Chamada de função ao alterar filtros
  useEffect(() => {

    if (!podeVerVendas) return

    if (!startDate || !endDate) return

    if (new Date(startDate) > new Date(endDate)) {
      return
    }

    buscarGrafico()

  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate])

  // Atualiza as datas quando o usuário escolhe outro período (feito no evento, não em efeito).
  const alterarPeriodo = (novoPeriodo) => {
    setPeriodo(novoPeriodo)

    const hoje = new Date()
    let inicio
    let fim

    switch (novoPeriodo) {
      case 'este-mes':
        inicio = new Date(hoje.getFullYear(), hoje.getMonth(), 1)
        fim = hoje
        break

      case 'mes-passado':
        inicio = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1)
        fim = new Date(hoje.getFullYear(), hoje.getMonth(), 0)
        break

      case 'esta-semana': {
        const primeiroDiaSemana = hoje.getDate() - hoje.getDay()
        inicio = new Date(hoje)
        inicio.setDate(primeiroDiaSemana)
        fim = hoje
        break
      }

      case 'semana-passada': {
        const primeiroDiaSemana = hoje.getDate() - hoje.getDay()
        inicio = new Date(hoje)
        inicio.setDate(primeiroDiaSemana - 7)
        fim = new Date(hoje)
        fim.setDate(primeiroDiaSemana - 1)
        break
      }

      case 'trimestral':
        inicio = new Date(hoje.getFullYear(), hoje.getMonth() - 3, hoje.getDate())
        fim = hoje
        break

      default:
        return
    }

    setStartDate(formatLocalDate(inicio))
    setEndDate(formatLocalDate(fim))
  }

  const currencyFormatter = (valor) => `R$ ${Number(valor).toLocaleString('pt-BR')}`

  const openNativeDatePicker = (event) => {
    if (event.currentTarget.showPicker) {
      event.currentTarget.showPicker()
    }
  }

  if (!podeVerVendas) {
    return (
      <section className="dashboard-screen">
        <div className="section-dash">
          <h1 className="dashboard-page-title">Dashboard</h1>
        </div>
        <p>Você não tem permissão para ver os números de vendas.</p>
      </section>
    )
  }

  return (
    <section className="dashboard-screen">
      <div className="section-dash">
        <h1 className="dashboard-page-title">Dashboard</h1>
        <div className="btns-dash">
          <BotaoDashboard texto="Visão Geral" ativo />
            <BotaoDashboard texto='Produtos' />
            <BotaoDashboard texto="Vendas" />
        </div>
      </div>
      
      <section className="dashboard-metrics">
        <article className="dashboard-card metric-card">
          <p className="metric-title">Vendas do Mês</p>
          <h2 className="metric-value">
            {vendasMes
              ? `R$ ${vendasMes.valorTotalVendido.toLocaleString('pt-BR')}`
              : 'R$ 0'}
          </h2>
          <p className="metric-subtext">
            <TrendingUp size={14} />
            {vendasMes?.totalVendas || 0} vendidos
          </p>
        </article>

        <article className="dashboard-card metric-card">
          <p className="metric-title">Faturamento do Dia</p>
          <h2 className="metric-value">{faturamentoDia
            ? `R$ ${faturamentoDia.valorTotalVendido.toLocaleString('pt-BR')}`
            : 'R$ 0'}</h2>
          <p className="metric-subtext">
            <TrendingUp size={14} />
            {faturamentoDia?.totalVendas || 0} vendidos
          </p>
        </article>

        <article className="dashboard-card metric-card metric-ranking">
          <p className="metric-title">Ranking por Vendedor</p>
          <ul className="top-ranking-list">
            {rankingData.map((vendedor) => (
              <li key={vendedor.nome}>
                <div className="ranking-profile">
                  <img src={vendedor.avatar} alt={`Avatar de ${vendedor.nome}`} />
                  <span>{vendedor.nome}</span>
                </div>
                <div className="ranking-status">
                  <strong>{vendedor.valor}</strong>
                  <TrendingUp size={14} />
                </div>
              </li>
            ))}
          </ul>
        </article>
      </section>

      <section className="dashboard-card filter-section">
        <label className="filter-block">
          <span>Metrica</span>
          <select value={metrica} onChange={(event) => setMetrica(event.target.value)}>
            <option value="totais">Vendas Totais</option>
            <option value="lucro">Lucro Apenas</option>
          </select>
        </label>

        <label className="filter-block">
          <span>Periodo</span>
          <select value={periodo} onChange={(event) => alterarPeriodo(event.target.value)}>
            <option value="este-mes">Este Mes</option>
            <option value="mes-passado">Mes Passado</option>
            <option value="esta-semana">Esta Semana</option>
            <option value="semana-passada">Semana Passada</option>
            <option value="trimestral">Trimestral</option>
          </select>
        </label>

        <div className="date-range-fields">
          <label className="date-input-row">
            <span>De</span>
            <input
              type="date"
              value={startDate}
              onClick={openNativeDatePicker}
              onChange={(event) => setStartDate(event.target.value)}
            />
          </label>

          <label className="date-input-row">
            <span>Ate</span>
            <input
              type="date"
              value={endDate}
              onClick={openNativeDatePicker}
              onChange={(event) => setEndDate(event.target.value)}
            />
          </label>
        </div>
      </section>

      <section className="dashboard-card detailed-chart-card">
        <h2 className="detailed-chart-title">Visao Detalhada de Vendas</h2>
        <div className="detailed-chart-wrap">
          <ResponsiveContainer width="100%" height={350}>
            <BarChart data={chartData} margin={{ top: 14, right: 10, left: -14, bottom: 10 }}>
              <CartesianGrid vertical={false} stroke="#242A31" strokeDasharray="4 4" />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                domain={[0, 'auto']}
                stroke="#8F98A3"
                tickLine={false}
                axisLine={false}
                tick={{ fontSize: 11 }}
                tickFormatter={currencyFormatter}
              />
              <Tooltip
                cursor={{ fill: 'rgba(255,255,255,0.03)' }}
                contentStyle={{
                  background: '#101317',
                  border: '1px solid #2B3139',
                  borderRadius: '10px',
                  color: '#FFFFFF',
                }}
                formatter={(value) => [currencyFormatter(value), 'Vendas do Dia']}
                labelFormatter={(label) => label}
              />
              <Bar dataKey="valor" fill="#3EDC67" radius={[8, 8, 0, 0]} maxBarSize={24} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
    </section>
  )
}

export default DashboardPage
