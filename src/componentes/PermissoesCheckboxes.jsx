import { GRUPOS_PERMISSAO, temPermissao } from '../utils/permissoes'

// Grade de permissões. Quem cadastra ou edita só concede o que ele mesmo possui (o backend também confere).
function PermissoesCheckboxes({ selecionadas, onAlterar }) {
  const alternar = (codigo, marcado) => {
    if (marcado) onAlterar([...selecionadas, codigo])
    else onAlterar(selecionadas.filter((p) => p !== codigo))
  }

  return (
    <div className="perm-grid">
      {GRUPOS_PERMISSAO.map((grupo) => (
        <fieldset key={grupo.titulo}>
          <legend>{grupo.titulo}</legend>

          {grupo.itens.map(([codigo, rotulo]) => {
            const concedivel = temPermissao(codigo)
            return (
              <label
                className="check"
                key={codigo}
                title={concedivel ? undefined : 'Você não pode conceder uma permissão que não possui'}
              >
                <input
                  type="checkbox"
                  value={codigo}
                  checked={selecionadas.includes(codigo)}
                  disabled={!concedivel && !selecionadas.includes(codigo)}
                  onChange={(e) => alternar(codigo, e.target.checked)}
                />
                <span>{rotulo}</span>
              </label>
            )
          })}
        </fieldset>
      ))}
    </div>
  )
}

export default PermissoesCheckboxes
