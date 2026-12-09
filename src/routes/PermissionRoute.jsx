import { Navigate, Outlet } from 'react-router-dom'
import { temPermissao } from '../utils/permissoes'

// permissao: um código. algumaDe: lista de códigos; basta ter um deles.
function PermissionRoute({ permissao, algumaDe }) {
  const codigos = algumaDe ?? [permissao]
  if (!codigos.some((codigo) => temPermissao(codigo))) {
    return <Navigate to="/dashboard" replace />
  }

  return <Outlet />
}

export default PermissionRoute
