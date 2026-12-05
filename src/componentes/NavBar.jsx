import { NavLink, Outlet } from 'react-router-dom'
import { ClipboardList, History, LogOut, Tag } from 'lucide-react'
import iconProduto from "../assets/iconProdutos.svg";
import iconPerdas from "../assets/iconPerdas.svg"
import iconDashboard from "../assets/iconDashboard.svg";
import logo from '../assets/logoChapelAdega.svg';
import iconColaboradores from "../assets/iconColaboradores.svg";
import iconVendaFiada from "../assets/iconVendaFiada.svg"
import avatarPadrao from "../assets/avatarPadrao.svg";
import iconMoney from "../assets/iconMoney.svg"
import Header from './Header';
import { NavLink as RouterNavLink, useNavigate } from 'react-router-dom';
import './NavBar.css'
import { temPermissao } from '../utils/permissoes'

function SystemLayout({ onLogout, nomeUsuario, cargoUsuario, avatarUsuario }) {
  // Para navegação programática ao clicar no header
  const navigate = useNavigate();
  const handlePerfilClick = () => navigate('/perfil');
  return (
    <div className="app-layout">
      <aside className="sidebar">
        <h2 className="tituloNav"><img className='logo' src={logo} alt="Logo de chapel de leprechaum" /> Adega Underground</h2>
        <nav className="sidebar-nav">

          <NavLink 
            className={({ isActive }) => isActive ? 'link active' : 'link'} 
            to="/dashboard"
          > 
            <span className="nav-icon">
              <img src={iconDashboard} alt="Ícone de Dashboard" />
            </span>
            Dashboard
          </NavLink>

          {temPermissao('produtos_ver') && (
          <NavLink 
            className={({ isActive }) => isActive ? 'link active' : 'link'} 
            to="/produtos"
          > 
            <span className="nav-icon">
              <img src={iconProduto} alt="Ícone de Produto" />
            </span>
            Produtos
          </NavLink>
          )}

          <NavLink 
            className={({ isActive }) => isActive ? 'link active' : 'link'} 
            to="/registrofiado"
          >
            <span className="nav-icon">
              <img src={iconVendaFiada} alt="Ícone de Venda Fiada" />
            </span>
            Registro Fiado
          </NavLink>

          <NavLink 
            className={({ isActive }) => isActive ? 'link active' : 'link'} 
            to="/perdas"
          >
            <span className="nav-icon">
              <img src={iconPerdas} alt="Ícone de Perdas" />
            </span>
              Perdas
          </NavLink>

          {temPermissao('vendas_registrar') && (
          <NavLink 
            className={({ isActive }) => isActive ? 'link active' : 'link'} 
            to="/vendas"
          >
            <span className="nav-icon">
            <img src={iconMoney} alt="Ícone de vendas" />
            </span>
              Caixa
          </NavLink>
          )}

          {(temPermissao('caixa_abrir_fechar') || temPermissao('caixa_movimentar')) && (
          <NavLink 
            className={({ isActive }) => isActive ? 'link active' : 'link'} 
            to="/caixas"
          >
            <span className="nav-icon">
            <img src={iconMoney} alt="Ícone de turnos de caixa" />
            </span>
              Abrir/Fechar caixa
          </NavLink>
          )}

          {temPermissao('vendas_historico') && (
          <NavLink 
            className={({ isActive }) => isActive ? 'link active' : 'link'} 
            to="/historico-vendas"
          >
            <span className="nav-icon">
              <History size={20} aria-hidden="true" />
            </span>
              Histórico de vendas
          </NavLink>
          )}

          {temPermissao('estoque_historico') && (
          <NavLink 
            className={({ isActive }) => isActive ? 'link active' : 'link'} 
            to="/historico-estoque"
          >
            <span className="nav-icon">
              <ClipboardList size={20} aria-hidden="true" />
            </span>
              Histórico de estoque
          </NavLink>
          )}

          {temPermissao('produtos_ver') && (
          <NavLink
            className={({ isActive }) => isActive ? 'link active' : 'link'}
            to="/promocoes"
          >
            <span className="nav-icon">
              <Tag size={20} aria-hidden="true" />
            </span>
              Promoções
          </NavLink>
          )}

          <hr />
          
          {temPermissao('usuarios_ver') && (
          <NavLink 
            className={({ isActive }) => isActive ? 'link active' : 'link'} 
            to="/colaboradores"
          >
            <span className="nav-icon">
              <img src={iconColaboradores} alt="Ícone de Colaboradores" />
            </span>
            Colaboradores
          </NavLink>
          )}
          <RouterNavLink 
            className={({ isActive }) => isActive ? 'link active' : 'link'}
            to="/perfil"
          >
            <span className="nav-icon">
              <img src={avatarUsuario || avatarPadrao} alt="Ícone de Perfil" style={{width: 24, height: 24, borderRadius: '50%'}} />
            </span>
            Perfil
          </RouterNavLink>
        </nav>
        <div className='botoes'>
            <button type="button" onClick={onLogout}>
              <LogOut size={18} aria-hidden="true" />
              Sair
            </button>
        </div>
      

      </aside>

      <main className="page-content">
        <Header
          nomeUsuario={nomeUsuario || 'Usuario'}
          cargoUsuario={cargoUsuario || 'Colaborador'}
          avatarSrc={avatarUsuario || avatarPadrao}
          onPerfilClick={handlePerfilClick}
        />
        <div className="page-body">
          <Outlet />
        </div>
      </main>
    </div>
  )
}

export default SystemLayout
