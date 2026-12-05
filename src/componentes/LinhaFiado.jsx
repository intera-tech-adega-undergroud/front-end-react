import StatusBadge from "./StatusBadge";
import BotaoCobrar from "./BotaoCobrar";
import "./LinhaFiado.css";

function LinhaFiado({ cliente, valor, data, status, onCobrar, onExtrato }) {
  const valorFormatado = Number(valor || 0).toLocaleString("pt-BR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

  const estaPago =
    status !== "Em Aberto" || Number(valor || 0) <= 0;

  return (
    <tr>
      <td>{cliente}</td>
      <td>R$ {valorFormatado}</td>
      <td>{data}</td>
      <td>
        <StatusBadge status={estaPago ? "Pago" : status} />
      </td>
      <td>
        <div className="linha-fiado-acoes">
          {!estaPago ? <BotaoCobrar onClick={onCobrar} /> : <span>Pago</span>}
          {onExtrato && (
            <button type="button" className="btn-extrato-fiado" onClick={onExtrato}>
              Extrato
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

export default LinhaFiado;