// Estado de lista (vazio, carregando ou erro) com o mesmo visual: ícone, título e texto.
// Classes .estado / .estado-erro em estilos/componentes.css.
// Uso: <Estado tipo="erro" icone={<img src={...} alt="" />} titulo="Erro ao carregar">Texto</Estado>
function Estado({ tipo = 'vazio', icone = null, titulo, children }) {
  const erro = tipo === 'erro'
  return (
    <section className={`estado${erro ? ' estado-erro' : ''}`} role={erro ? 'alert' : 'status'}>
      {icone && <div className="estado-icone" aria-hidden="true">{icone}</div>}
      {titulo && <h2>{titulo}</h2>}
      {children && <p>{children}</p>}
    </section>
  )
}

export default Estado
