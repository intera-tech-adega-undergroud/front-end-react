// Selo de status do fiado: "Pago" (sucesso) ou em aberto (alerta). Classes .selo em estilos/componentes.css.
function StatusBadge({ status }) {
  return (
    <span className={`selo ${status === "Pago" ? "selo-sucesso" : "selo-alerta"}`}>
      {status}
    </span>
  );
}

export default StatusBadge;
