import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import api from "../services/api";
import { temPermissao } from "../utils/permissoes";
import "./ModalCobrarFiado.css";

// Pagamento de fiado = RECEBIMENTO no caixa (D-T).
// POST /fiados/pagamento { idCliente, valorPagamento, formaPagamento, idCaixa?, observacao? } → 201 RecebimentoFiadoDTO
//   { idRecebimento, idCliente, cliente, valor, formaPagamento, formaPagamentoDescricao, idCaixa, idFuncionario,
//     funcionario, observacao, dataHora, saldoAnterior, saldoDevedor }
// Sem idCaixa, o back usa o caixa aberto de quem está logado (409 se não houver). FIADO como forma = 400.
// Caixa de outro usuário sem caixa_abrir_fechar = 403. Caixa fechado = 409.

// Só formas que entram no caixa; FIADO nunca é oferecido (pagar fiado com fiado não faz sentido).
const FORMAS = [
  ["DINHEIRO", "Dinheiro"],
  ["PIX", "Pix"],
  ["CREDITO", "Cartão de Crédito"],
  ["DEBITO", "Cartão de Débito"],
];

const TAMANHO_OBSERVACAO = 255;

const autenticacao = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem("tokenAdega")}` },
});

const moeda = (valor) =>
  Number(valor ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const dataHora = (iso) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
      day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
    })
    : "—";

const rotuloCaixa = (caixa) => `Caixa #${caixa.id} · aberto ${dataHora(caixa.abertoEm)}`;

function mensagemDoErro(erro) {
  const status = erro.response?.status;
  const mensagem = erro.response?.data?.message;
  if (mensagem) return mensagem;
  if (status === 409) return "Não há caixa aberto para receber este pagamento, ou o caixa foi fechado.";
  if (status === 403) return "Você não tem permissão para lançar o pagamento neste caixa.";
  if (status === 404) return "Cliente ou caixa não encontrado.";
  if (status === 400) return "Dados do pagamento inválidos.";
  return "Erro ao registrar pagamento.";
}

function ModalCobrarFiado({ registro, onFechar, onPago }) {
  const [valorPagamento, setValorPagamento] = useState("");
  const [formaPagamento, setFormaPagamento] = useState("DINHEIRO");
  const [observacao, setObservacao] = useState("");
  const [idCaixa, setIdCaixa] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [comprovante, setComprovante] = useState(null);
  // Caixas abertos do usuário logado. null = carregando; { falhou } = não deu para consultar.
  const [versaoCaixas, setVersaoCaixas] = useState(0);
  const [caixas, setCaixas] = useState({ versao: -1, lista: [], falhou: false });

  const idLogado = localStorage.getItem("idFuncionario") ?? "";

  useEffect(() => {
    let ativo = true;
    api.get("/caixas/abertos", autenticacao())
      .then((resposta) => {
        if (!ativo) return;
        // Sem o id de quem está logado (sessão antiga), não dá para saber qual é o caixa: o back decide.
        if (!idLogado) {
          setCaixas({ versao: versaoCaixas, lista: [], falhou: true });
          return;
        }
        const lista = (Array.isArray(resposta.data) ? resposta.data : [])
          .filter((caixa) => String(caixa.idResponsavel) === String(idLogado));
        setCaixas({ versao: versaoCaixas, lista, falhou: false });
      })
      .catch((falha) => {
        console.error(falha);
        if (ativo) setCaixas({ versao: versaoCaixas, lista: [], falhou: true });
      });
    return () => { ativo = false };
  }, [versaoCaixas, idLogado]);

  useEffect(() => {
    const fecharEsc = (evento) => { if (evento.key === "Escape") onFechar(); };
    document.addEventListener("keydown", fecharEsc);
    return () => document.removeEventListener("keydown", fecharEsc);
  }, [onFechar]);

  const carregandoCaixas = caixas.versao !== versaoCaixas;
  // Se a consulta falhar, não bloqueia: o back decide (e responde 409 se não houver caixa).
  const semCaixa = !carregandoCaixas && !caixas.falhou && caixas.lista.length === 0;
  const idCaixaValido = caixas.lista.some((c) => String(c.id) === idCaixa) ? idCaixa : "";

  async function confirmar(evento) {
    evento.preventDefault();
    if (enviando || semCaixa) return;

    const texto = valorPagamento.toString().trim().replace(",", ".");
    const valorNum = Number(texto);
    if (!texto || Number.isNaN(valorNum) || valorNum <= 0) {
      setErro("Informe um valor válido para pagamento.");
      return;
    }
    if (!/^\d+(\.\d{1,2})?$/.test(texto)) {
      setErro("Use no máximo 2 casas decimais (ex.: 25,50).");
      return;
    }
    if (valorNum > Number(registro.valor)) {
      setErro("O valor de pagamento não pode ser maior que a dívida.");
      return;
    }
    if (formaPagamento === "FIADO") {
      setErro("Escolha uma forma que entra no caixa: dinheiro, Pix ou cartão.");
      return;
    }

    const corpo = { idCliente: registro.idCliente, valorPagamento: valorNum, formaPagamento };
    if (idCaixaValido) corpo.idCaixa = Number(idCaixaValido);
    const obs = observacao.trim();
    if (obs) corpo.observacao = obs;

    setEnviando(true);
    setErro("");
    try {
      const resposta = await api.post("/fiados/pagamento", corpo, autenticacao());
      setComprovante(resposta.data ?? null);
      onPago(resposta.data);
    } catch (falha) {
      console.error("ERRO AO PAGAR FIADO:", falha);
      setErro(mensagemDoErro(falha));
      // Caixa fechado ou inexistente no meio do caminho: atualiza a lista de caixas.
      if ([404, 409].includes(falha.response?.status)) setVersaoCaixas((v) => v + 1);
    } finally {
      setEnviando(false);
    }
  }

  if (comprovante) {
    const quitou = Number(comprovante.saldoDevedor) <= 0;
    return (
      <div className="modal-overlay" onClick={onFechar}>
        <div className="modal-box" role="dialog" aria-modal="true" aria-labelledby="cf-comprovante" onClick={(e) => e.stopPropagation()}>
          <h2 id="cf-comprovante">Pagamento registrado</h2>
          <dl className="cf-comprovante">
            <div><dt>Recebimento</dt><dd>#{comprovante.idRecebimento}</dd></div>
            <div><dt>Cliente</dt><dd>{comprovante.cliente ?? registro.cliente}</dd></div>
            <div><dt>Valor</dt><dd className="cf-destaque">{moeda(comprovante.valor)}</dd></div>
            <div><dt>Forma</dt><dd>{comprovante.formaPagamentoDescricao || comprovante.formaPagamento}</dd></div>
            <div><dt>Caixa</dt><dd>#{comprovante.idCaixa}</dd></div>
            <div><dt>Recebido por</dt><dd>{comprovante.funcionario ?? "—"}</dd></div>
            <div><dt>Data</dt><dd>{dataHora(comprovante.dataHora)}</dd></div>
            {comprovante.observacao && <div><dt>Observação</dt><dd>{comprovante.observacao}</dd></div>}
            <div className="cf-saldo">
              <dt>Saldo devedor</dt>
              <dd>
                {moeda(comprovante.saldoAnterior)} → <strong>{moeda(comprovante.saldoDevedor)}</strong>
                {quitou && <span className="cf-quitado">quitado</span>}
              </dd>
            </div>
          </dl>
          <div className="modal-actions">
            <button type="button" className="btn-salvar" onClick={onFechar} autoFocus>Fechar</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <form className="modal-box" role="dialog" aria-modal="true" aria-labelledby="cf-titulo" onClick={(e) => e.stopPropagation()} onSubmit={confirmar}>
        <div className="cobrar-modal-header">
          <h2 id="cf-titulo">Cobrar Fiado</h2>
          <button type="button" className="btn-cancelar" onClick={onFechar}>Cancelar</button>
        </div>

        <div className="modal-info">
          <p><strong>Cliente:</strong> {registro.cliente}</p>
          <p><strong>Total da dívida:</strong> {moeda(registro.valor)}</p>
        </div>

        {registro.compras && registro.compras.length > 0 && (
          <div className="cobrar-modal-list">
            <h3>Compras</h3>
            <ul>
              {registro.compras.map((compra, index) => (
                <li key={index}>
                  <span>{compra.descricao}</span>
                  <span>{moeda(compra.valor)}</span>
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Caixa: o pagamento entra no caixa aberto de quem recebe. */}
        {carregandoCaixas && <p className="cf-info">Verificando seu caixa aberto…</p>}
        {semCaixa && (
          <div className="cf-aviso" role="alert">
            Você não tem caixa aberto. O pagamento de fiado entra no caixa, então é preciso abrir um antes.{" "}
            {temPermissao("caixa_abrir_fechar")
              ? <Link to="/caixas">Abrir caixa</Link>
              : "Peça a quem abre caixa para abrir o seu."}
            {" "}
            <button type="button" className="cf-link" onClick={() => setVersaoCaixas((v) => v + 1)}>Verificar de novo</button>
          </div>
        )}
        {caixas.falhou && !carregandoCaixas && (
          <p className="cf-info">Não foi possível conferir os caixas abertos. O pagamento vai para o seu caixa aberto, se houver.</p>
        )}
        {!carregandoCaixas && caixas.lista.length === 1 && (
          <p className="cf-info">Entra no seu caixa: {rotuloCaixa(caixas.lista[0])}.</p>
        )}

        <div className="cobrar-modal-form">
          {!carregandoCaixas && caixas.lista.length > 1 && (
            <div className="modal-input-group">
              <label htmlFor="cf-caixa">Caixa</label>
              <select id="cf-caixa" value={idCaixaValido} onChange={(e) => setIdCaixa(e.target.value)}>
                <option value="">Deixar o sistema escolher (seu caixa aberto)</option>
                {caixas.lista.map((caixa) => (
                  <option key={caixa.id} value={caixa.id}>{rotuloCaixa(caixa)}</option>
                ))}
              </select>
            </div>
          )}

          <div className="modal-input-group">
            <label htmlFor="cf-valor">Valor que ele vai pagar agora</label>
            <input
              id="cf-valor"
              type="text"
              inputMode="decimal"
              value={valorPagamento}
              onChange={(e) => setValorPagamento(e.target.value)}
              placeholder="0,00"
              disabled={semCaixa}
            />
          </div>

          <div className="modal-input-group">
            <label htmlFor="cf-forma">Forma de pagamento</label>
            <select id="cf-forma" value={formaPagamento} onChange={(e) => setFormaPagamento(e.target.value)} disabled={semCaixa}>
              {FORMAS.map(([codigo, rotulo]) => (
                <option key={codigo} value={codigo}>{rotulo}</option>
              ))}
            </select>
          </div>

          <div className="modal-input-group">
            <label htmlFor="cf-obs">Observação (opcional)</label>
            <input
              id="cf-obs"
              type="text"
              maxLength={TAMANHO_OBSERVACAO}
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              placeholder="Ex.: pagou parte da conta de novembro"
              disabled={semCaixa}
            />
            <span className="cf-contador">{observacao.length}/{TAMANHO_OBSERVACAO}</span>
          </div>

          {erro && <p className="erro-pagamento" role="alert">{erro}</p>}
        </div>

        <div className="modal-actions">
          <button type="submit" className="btn-salvar" disabled={enviando || semCaixa || carregandoCaixas}>
            {enviando ? "Registrando…" : "Confirmar pagamento"}
          </button>
          <button type="button" className="btn-cancelar" onClick={onFechar}>Fechar</button>
        </div>
      </form>
    </div>
  );
}

export default ModalCobrarFiado;
