import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { RefreshCw, Undo2, X } from "lucide-react";
import api from "../services/api";
import { temPermissao } from "../utils/permissoes";
import "./ModalExtratoFiado.css";

// Extrato do fiado de um cliente (D-U) e estorno de recebimento (D-W).
// - GET /clientes/{id}/fiado?dataInicio&dataFim (vendas_registrar; AAAA-MM-DD, opcionais; padrão: tudo)
//   → ExtratoFiadoDTO { idCliente, cliente, saldoAtual, dataInicio, dataFim, saldoInicioPeriodo,
//     linhas[ { tipo VENDA|RECEBIMENTO|DEVOLUCAO, idEvento, idDevolucao, dataHora, status CONCLUIDA|CANCELADA,
//     valor, efeito (+/−; 0 se cancelada), saldoApos, formaPagamento, idCaixa, funcionario { id, nome },
//     descricao, canceladoEm, motivoCancelamento } ] } — do mais recente ao mais antigo, sem paginação.
// - POST /fiados/recebimentos/{idEvento}/cancelamento { motivo (obrigatório, ≤ 255) } (vendas_cancelar)
//   → 200 RecebimentoFiadoDTO (status CANCELADA, saldoAnterior → saldoDevedor). 409: já cancelado, caixa do
//   recebimento fechado ou recebimento antigo sem caixa. Só oferecido com o caixa do recebimento aberto.

const TAMANHO_MOTIVO = 255;

const TIPOS = {
  VENDA: { rotulo: "Venda fiado", sinal: "+" },
  RECEBIMENTO: { rotulo: "Pagamento", sinal: "−" },
  DEVOLUCAO: { rotulo: "Devolução", sinal: "−" },
};

const FORMAS = { DINHEIRO: "Dinheiro", PIX: "Pix", CREDITO: "Cartão de Crédito", DEBITO: "Cartão de Débito", FIADO: "Fiado" };

const autenticacao = (extra = {}) => ({
  headers: { Authorization: `Bearer ${localStorage.getItem("tokenAdega")}` },
  ...extra,
});

const moeda = (valor) =>
  Number(valor ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

const dataHora = (iso) =>
  iso
    ? new Date(iso).toLocaleString("pt-BR", {
      day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
    })
    : "—";

const dataCurta = (aaaaMmDd) => (aaaaMmDd ? aaaaMmDd.split("-").reverse().join("/") : "");

// Data local (não UTC) no formato do back.
function isoLocal(data) {
  const doisDigitos = (n) => String(n).padStart(2, "0");
  return `${data.getFullYear()}-${doisDigitos(data.getMonth() + 1)}-${doisDigitos(data.getDate())}`;
}

function periodoRapido(codigo) {
  const hoje = new Date();
  if (codigo === "30") {
    const inicio = new Date(hoje);
    inicio.setDate(inicio.getDate() - 29);
    return { dataInicio: isoLocal(inicio), dataFim: isoLocal(hoje) };
  }
  if (codigo === "mes") {
    return { dataInicio: isoLocal(new Date(hoje.getFullYear(), hoje.getMonth(), 1)), dataFim: isoLocal(hoje) };
  }
  return { dataInicio: "", dataFim: "" };
}

function mensagemExtrato(erro) {
  const status = erro.response?.status;
  const mensagem = erro.response?.data?.message;
  if (mensagem) return mensagem;
  if (status === 403) return "Você não tem permissão para ver o extrato de fiado.";
  if (status === 404) return "Cliente não encontrado.";
  if (status === 400) return "Período inválido.";
  return "Não foi possível carregar o extrato.";
}

function mensagemEstorno(erro) {
  const status = erro.response?.status;
  const mensagem = erro.response?.data?.message;
  if (status === 409) {
    return `Não foi possível estornar${mensagem ? `: ${mensagem}` : ": o recebimento já foi estornado ou o caixa dele foi fechado."}`;
  }
  if (mensagem) return mensagem;
  if (status === 403) return "Você não tem permissão para estornar recebimentos (vendas_cancelar).";
  if (status === 404) return "Recebimento ou caixa não encontrado.";
  if (status === 400) return "Motivo inválido.";
  return "Não foi possível estornar o recebimento.";
}

const nomeForma = (forma) => (forma ? FORMAS[forma] ?? forma : "");

function ModalExtratoFiado({ registro, onFechar, onAlterado }) {
  const idCliente = registro.idCliente;
  const podeEstornar = temPermissao("vendas_cancelar");

  const [periodo, setPeriodo] = useState({ dataInicio: "", dataFim: "" });
  const [versao, setVersao] = useState(0);
  const [resultado, setResultado] = useState({ chave: null, dados: null, erro: null });
  // Ids dos caixas abertos (para só oferecer o estorno com o caixa do recebimento aberto). null = não deu para saber.
  const [versaoCaixas, setVersaoCaixas] = useState(0);
  const [caixas, setCaixas] = useState({ versao: -1, abertos: null });
  const [estornando, setEstornando] = useState(null);
  const [aviso, setAviso] = useState("");

  const periodoInvalido = Boolean(periodo.dataInicio && periodo.dataFim && periodo.dataInicio > periodo.dataFim);
  const chave = `${periodo.dataInicio}|${periodo.dataFim}|${versao}`;

  useEffect(() => {
    if (periodoInvalido) return undefined;
    let ativo = true;
    const params = {};
    if (periodo.dataInicio) params.dataInicio = periodo.dataInicio;
    if (periodo.dataFim) params.dataFim = periodo.dataFim;
    api.get(`/clientes/${idCliente}/fiado`, autenticacao({ params }))
      .then((resposta) => { if (ativo) setResultado({ chave, dados: resposta.data, erro: null }); })
      .catch((erro) => {
        console.error(erro);
        if (ativo) setResultado({ chave, dados: null, erro: mensagemExtrato(erro) });
      });
    return () => { ativo = false; };
  }, [idCliente, periodo.dataInicio, periodo.dataFim, periodoInvalido, chave]);

  useEffect(() => {
    if (!podeEstornar) return undefined;
    let ativo = true;
    api.get("/caixas/abertos", autenticacao())
      .then((resposta) => {
        const ids = new Set((Array.isArray(resposta.data) ? resposta.data : []).map((caixa) => String(caixa.id)));
        if (ativo) setCaixas({ versao: versaoCaixas, abertos: ids });
      })
      .catch((erro) => {
        console.error(erro);
        if (ativo) setCaixas({ versao: versaoCaixas, abertos: null });
      });
    return () => { ativo = false; };
  }, [podeEstornar, versaoCaixas]);

  useEffect(() => {
    const fecharEsc = (evento) => {
      if (evento.key !== "Escape") return;
      if (estornando) setEstornando(null);
      else onFechar();
    };
    document.addEventListener("keydown", fecharEsc);
    return () => document.removeEventListener("keydown", fecharEsc);
  }, [estornando, onFechar]);

  const carregando = !periodoInvalido && resultado.chave !== chave;
  const dados = carregando ? null : resultado.dados;
  const linhas = dados?.linhas ?? [];

  function recarregarTudo() {
    setVersao((v) => v + 1);
    setVersaoCaixas((v) => v + 1);
    onAlterado();
  }

  function alterarPeriodo(campo, valor) {
    setAviso("");
    setPeriodo((atual) => ({ ...atual, [campo]: valor }));
  }

  // Situação do estorno de uma linha de RECEBIMENTO concluída.
  function situacaoEstorno(linha) {
    if (!linha.idCaixa) return { pode: false, motivo: "Recebimento antigo, sem caixa: não pode ser estornado." };
    if (caixas.abertos && !caixas.abertos.has(String(linha.idCaixa))) {
      return { pode: false, motivo: `O caixa #${linha.idCaixa} já foi fechado: não dá mais para estornar.` };
    }
    // Lista de caixas indisponível: oferece e o back responde 409 se o caixa estiver fechado.
    return { pode: true, motivo: "" };
  }

  function aoEstornar(recebimento) {
    setEstornando(null);
    setAviso(
      `Recebimento #${recebimento.idRecebimento} estornado. Saldo devedor: ${moeda(recebimento.saldoAnterior)} → ${moeda(recebimento.saldoDevedor)}.`,
    );
    recarregarTudo();
  }

  return createPortal(
    <div className="modal-camada" onClick={onFechar}>
      <div
        className="modal modal-largo ef-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ef-titulo"
        onClick={(evento) => evento.stopPropagation()}
      >
        <div className="modal-cabecalho">
          <div>
            <h2 id="ef-titulo" className="modal-titulo">Extrato do fiado</h2>
            <p>{dados?.cliente ?? registro.cliente}</p>
          </div>
          <button type="button" className="btn-icone" aria-label="Fechar extrato" onClick={onFechar}>
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="filtros-linha ef-filtros">
          <label className="campo">
            De
            <input type="date" value={periodo.dataInicio} max={periodo.dataFim || undefined}
              onChange={(e) => alterarPeriodo("dataInicio", e.target.value)} />
          </label>
          <label className="campo">
            Até
            <input type="date" value={periodo.dataFim} min={periodo.dataInicio || undefined}
              onChange={(e) => alterarPeriodo("dataFim", e.target.value)} />
          </label>
          <div className="grupo-acoes">
            {[["tudo", "Tudo"], ["30", "Últimos 30 dias"], ["mes", "Este mês"]].map(([codigo, rotulo]) => (
              <button key={codigo} type="button" className="btn-secundario btn-pequeno" onClick={() => { setAviso(""); setPeriodo(periodoRapido(codigo)); }}>
                {rotulo}
              </button>
            ))}
          </div>
        </div>

        {aviso && <p className="aviso aviso-sucesso" role="status">{aviso}</p>}
        {periodoInvalido && <p className="aviso aviso-perigo" role="alert">A data inicial não pode ser depois da final.</p>}
        {carregando && <p className="texto-suave ef-info">Carregando…</p>}
        {!carregando && resultado.erro && !periodoInvalido && (
          <div className="aviso aviso-perigo" role="alert">
            {resultado.erro}{" "}
            <button type="button" className="link-acao ef-link" onClick={() => setVersao((v) => v + 1)}>
              <RefreshCw size={13} aria-hidden="true" /> Tentar de novo
            </button>
          </div>
        )}

        {dados && (
          <>
            <dl className="ef-saldos">
              <div>
                <dt>Saldo devedor atual</dt>
                <dd className={Number(dados.saldoAtual) > 0 ? "ef-devendo" : ""}>{moeda(dados.saldoAtual)}</dd>
              </div>
              <div>
                <dt>Período</dt>
                <dd>
                  {dados.dataInicio || dados.dataFim
                    ? `${dataCurta(dados.dataInicio) || "início"} a ${dataCurta(dados.dataFim) || "hoje"}`
                    : "Todo o histórico"}
                </dd>
              </div>
            </dl>

            {linhas.length === 0 ? (
              <p className="texto-suave ef-info">Nenhuma venda fiado, pagamento ou devolução no período.</p>
            ) : (
              <div className="tabela-wrap">
                <table className="tabela ef-tabela">
                  <thead>
                    <tr>
                      <th>Data</th>
                      <th>Lançamento</th>
                      <th>Detalhes</th>
                      <th className="num">Valor</th>
                      <th className="num">Saldo após</th>
                      {podeEstornar && <th><span className="somente-leitor">Ações</span></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {linhas.map((linha) => {
                      const tipo = TIPOS[linha.tipo] ?? { rotulo: linha.tipo, sinal: "" };
                      const cancelada = linha.status === "CANCELADA";
                      const recebimentoAtivo = linha.tipo === "RECEBIMENTO" && !cancelada;
                      const estorno = recebimentoAtivo ? situacaoEstorno(linha) : null;
                      return (
                        <tr key={`${linha.tipo}-${linha.idEvento}-${linha.idDevolucao ?? ""}`} className={cancelada ? "linha-esmaecida" : ""}>
                          <td>{dataHora(linha.dataHora)}</td>
                          <td>
                            <span className={`ef-tipo ef-tipo-${String(linha.tipo).toLowerCase()}`}>{tipo.rotulo}</span>
                            <span className="ef-id">#{linha.idEvento}</span>
                            {cancelada && <span className="selo selo-perigo ef-selo">Cancelado</span>}
                          </td>
                          <td className="ef-detalhes">
                            {[nomeForma(linha.formaPagamento), linha.idCaixa ? `caixa #${linha.idCaixa}` : "", linha.funcionario?.nome]
                              .filter(Boolean).join(" · ") || "—"}
                            {linha.descricao && <span className="ef-descricao">{linha.descricao}</span>}
                            {cancelada && (
                              <span className="ef-descricao">
                                Cancelado {dataHora(linha.canceladoEm)}
                                {linha.motivoCancelamento && `: ${linha.motivoCancelamento}`}
                              </span>
                            )}
                          </td>
                          <td className={`num ${cancelada ? "ef-riscado" : ""}`}>
                            {tipo.sinal} {moeda(linha.valor)}
                          </td>
                          <td className="num">{moeda(linha.saldoApos)}</td>
                          {podeEstornar && (
                            <td className="acoes">
                              {estorno?.pode && (
                                <button type="button" className="btn-perigo-suave btn-pequeno" onClick={() => setEstornando(linha)}>
                                  <Undo2 size={14} aria-hidden="true" /> Estornar
                                </button>
                              )}
                              {estorno && !estorno.pode && <span className="ef-sem-estorno" title={estorno.motivo}>{estorno.motivo}</span>}
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                  {dados.saldoInicioPeriodo != null && (
                    <tfoot>
                      <tr>
                        <td colSpan={4}>Saldo antes do período</td>
                        <td className="num">{moeda(dados.saldoInicioPeriodo)}</td>
                        {podeEstornar && <td />}
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            )}
          </>
        )}
      </div>

      {estornando && (
        <ModalEstorno
          key={estornando.idEvento}
          linha={estornando}
          cliente={dados?.cliente ?? registro.cliente}
          onFechar={() => setEstornando(null)}
          onEstornado={aoEstornar}
          onConflito={recarregarTudo}
        />
      )}
    </div>,
    document.body,
  );
}

function ModalEstorno({ linha, cliente, onFechar, onEstornado, onConflito }) {
  const [motivo, setMotivo] = useState("");
  const [confirmado, setConfirmado] = useState(false);
  const [tentou, setTentou] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");

  const motivoLimpo = motivo.trim();
  const erroMotivo = !motivoLimpo
    ? "Informe o motivo do estorno."
    : motivoLimpo.length > TAMANHO_MOTIVO ? `O motivo pode ter até ${TAMANHO_MOTIVO} caracteres.` : "";

  async function estornar(evento) {
    evento.preventDefault();
    setTentou(true);
    if (erroMotivo || !confirmado || enviando) return;
    setEnviando(true);
    setErro("");
    try {
      const resposta = await api.post(
        `/fiados/recebimentos/${linha.idEvento}/cancelamento`,
        { motivo: motivoLimpo },
        autenticacao(),
      );
      onEstornado(resposta.data);
    } catch (falha) {
      console.error(falha);
      setErro(mensagemEstorno(falha));
      // O estado mudou no back (já estornado ou caixa fechado): atualiza extrato, caixas e lista.
      if (falha.response?.status === 409) onConflito();
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="modal-camada ef-camada-estorno" onClick={(evento) => { evento.stopPropagation(); onFechar(); }}>
      <form
        className="modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="ef-estorno-titulo"
        onClick={(evento) => evento.stopPropagation()}
        onSubmit={estornar}
        noValidate
      >
        <h2 id="ef-estorno-titulo" className="modal-titulo">Estornar recebimento #{linha.idEvento}</h2>
        <dl className="ef-saldos ef-resumo-estorno">
          <div><dt>Cliente</dt><dd>{cliente}</dd></div>
          <div><dt>Valor</dt><dd>{moeda(linha.valor)}</dd></div>
          <div><dt>Forma</dt><dd>{nomeForma(linha.formaPagamento) || "—"}</dd></div>
          <div><dt>Caixa</dt><dd>#{linha.idCaixa}</dd></div>
          <div><dt>Data</dt><dd>{dataHora(linha.dataHora)}</dd></div>
        </dl>
        <p className="aviso aviso-alerta">
          O valor volta para a dívida do cliente e sai do caixa #{linha.idCaixa}
          {linha.formaPagamento === "DINHEIRO" ? " (e do esperado da gaveta)" : ""}.
          Não é possível desfazer o estorno.
        </p>

        <label className="campo">
          Motivo do estorno
          <textarea
            value={motivo}
            maxLength={TAMANHO_MOTIVO}
            rows={3}
            onChange={(e) => setMotivo(e.target.value)}
            aria-invalid={tentou && Boolean(erroMotivo)}
            placeholder="Ex.: valor lançado errado"
            autoFocus
          />
          <span className="campo-dica ef-contador">{motivo.length}/{TAMANHO_MOTIVO}</span>
        </label>
        {tentou && erroMotivo && <small className="campo-erro">{erroMotivo}</small>}

        <label className="check ef-confirmar">
          <input type="checkbox" checked={confirmado} onChange={(e) => setConfirmado(e.target.checked)} />
          Confirmo o estorno de {moeda(linha.valor)}: o saldo devedor de {cliente} aumenta nesse valor.
        </label>
        {tentou && !confirmado && <small className="campo-erro">Marque a confirmação para estornar.</small>}

        {erro && <p className="aviso aviso-perigo" role="alert">{erro}</p>}

        <div className="modal-acoes">
          <button type="button" className="btn-secundario" onClick={onFechar} disabled={enviando}>Voltar</button>
          <button type="submit" className="btn-perigo" disabled={enviando}>
            {enviando ? "Estornando…" : "Estornar recebimento"}
          </button>
        </div>
      </form>
    </div>
  );
}

export default ModalExtratoFiado;
