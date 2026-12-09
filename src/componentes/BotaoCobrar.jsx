// Ação primária da linha de fiado (classes base em estilos/componentes.css).
function BotaoCobrar({ onClick }) {

  return (
    <button type="button" className="btn-primario btn-pequeno" onClick={onClick}>
      Cobrar
    </button>
  );
}

export default BotaoCobrar;
