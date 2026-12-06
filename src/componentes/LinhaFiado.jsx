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
      <td className="linha-fiado-cliente">{cliente}</td>
      <td className={`num linha-fiado-saldo ${estaPago ? "texto-sucesso" : "texto-perigo"}`}>
        R$ {valorFormatado}
      </td>
      <td className="texto-suave">{data}</td>
      <td>
        <StatusBadge status={estaPago ? "Pago" : status} />
      </td>
      <td className="acoes">
        <div className="grupo-acoes">
          {!estaPago && <BotaoCobrar onClick={onCobrar} />}
          {onExtrato && (
            <button type="button" className="btn-secundario btn-pequeno" onClick={onExtrato}>
              Extrato
            </button>
          )}
        </div>
      </td>
    </tr>
  );
}

export default LinhaFiado;
