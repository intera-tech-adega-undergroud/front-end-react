import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import GarrafasAbertas from "../componentes/GarrafasAbertas";
import api from "../services/api";
import { temPermissao } from "../utils/permissoes";
import { categoriaDe, rotuloCategoria } from "../utils/categorias";
import {
  autenticacao,
  dataHoraMovimento,
  deltaComSinal,
  rotuloTipoMovimento,
} from "../utils/movimentosEstoque";
import "./Perdas.css";

// Perdas, amostras e ajustes de unidade (D-R, item 18): POST /produtos/{id}/movimentos
//   { tipo: PERDA|AMOSTRA|AJUSTE, quantidade, motivo (obrigatório, ≤ 255) } → 201 MovimentoEstoqueDTO.
// - PERDA/AMOSTRA: estoque_perdas, quantidade > 0 (baixa). AJUSTE: estoque_ajuste, delta com sinal (≠ 0).
// - 409: saída maior que o saldo (estoque negativo só pela venda). Nada é gravado.
// Últimos registros: GET /estoque/movimentos?tipo=... (estoque_historico). Sem essa permissão, a tela mostra
// só o que foi registrado nesta visita (a partir das respostas 201).
// Combos e doses não têm saldo próprio (o combo baixa os componentes; a dose, a garrafa) e ficam fora da lista.

const TIPOS = {
  PERDA: { rotulo: "Perda", botao: "Registrar perda", permissao: "estoque_perdas", exemplo: "Ex.: garrafa quebrou no recebimento" },
  AMOSTRA: { rotulo: "Amostra", botao: "Registrar amostra", permissao: "estoque_perdas", exemplo: "Ex.: degustação para cliente" },
  AJUSTE: { rotulo: "Ajuste", botao: "Ajustar estoque", permissao: "estoque_ajuste", exemplo: "Ex.: contagem do inventário" },
};

const SEM_SALDO_PROPRIO = ["COMBO", "DRINK"];

const LIMITE_RECENTES = 10;

function mensagemDoErro(erro, padrao) {
  const status = erro.response?.status;
  const mensagem = erro.response?.data?.message;
  if (status === 409) {
    return `${mensagem || "A saída é maior que o saldo do produto. O estoque só fica negativo por venda."} A lista de produtos foi atualizada.`;
  }
  if (mensagem) return mensagem;
  if (status === 403) return "Você não tem permissão para este tipo de registro.";
  if (status === 404) return "Produto não encontrado.";
  return padrao;
}

function PerdasPage() {
  const podePerda = temPermissao("estoque_perdas");
  const podeAjuste = temPermissao("estoque_ajuste");
  const podeHistorico = temPermissao("estoque_historico");
  const podeRegistrar = podePerda || podeAjuste;

  const [versaoProdutos, setVersaoProdutos] = useState(0);
  const [produtos, setProdutos] = useState({ versao: -1, lista: [], erro: null });
  const [modalTipo, setModalTipo] = useState(null);
  const [aviso, setAviso] = useState(null);
  const [registradosAgora, setRegistradosAgora] = useState([]);
  const [versaoRecentes, setVersaoRecentes] = useState(0);

  // Produtos para escolher (só quem pode registrar precisa). GET /produtos exige produtos_ver.
  useEffect(() => {
    if (!podeRegistrar) return undefined;
    let ativo = true;
    api.get("/produtos", autenticacao())
      .then((resposta) => {
        if (!ativo) return;
        const lista = (Array.isArray(resposta.data) ? resposta.data : [])
          .filter((p) => p.ativo !== false && !SEM_SALDO_PROPRIO.includes(categoriaDe(p)))
          .sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
        setProdutos({ versao: versaoProdutos, lista, erro: null });
      })
      .catch((erro) => {
        console.error(erro);
        if (ativo) {
          setProdutos({
            versao: versaoProdutos,
            lista: [],
            erro: erro.response?.status === 403
              ? "Você não tem permissão para ver a lista de produtos (produtos_ver)."
              : "Não foi possível carregar os produtos.",
          });
        }
      });
    return () => { ativo = false };
  }, [podeRegistrar, versaoProdutos]);

  useEffect(() => {
    if (!aviso) return undefined;
    const timer = setTimeout(() => setAviso(null), 6000);
    return () => clearTimeout(timer);
  }, [aviso]);

  function registrado(movimento) {
    setModalTipo(null);
    setAviso({
      tipo: "sucesso",
      texto: `${rotuloTipoMovimento(movimento.tipo)} ${movimento.tipo === "AJUSTE" ? "registrado" : "registrada"}: ${movimento.produto?.nome ?? "produto"} ${deltaComSinal(movimento.delta)} (saldo ${movimento.saldoAnterior} → ${movimento.saldoPosterior}).`,
    });
    setRegistradosAgora((atuais) => [movimento, ...atuais]);
    setVersaoProdutos((v) => v + 1);
    setVersaoRecentes((v) => v + 1);
  }

  return (
    <div className="perdas-container">
      <h1>Perdas</h1>
      <p className="paragrafo">Registre perdas, amostras e ajustes de estoque. Tudo vai para o histórico de estoque.</p>

      {temPermissao("estoque_ver") && <GarrafasAbertas />}

      <section className="pu-secao" aria-labelledby="pu-titulo">
        <div className="pu-topo">
          <div>
            <h2 id="pu-titulo">Perdas e ajustes de unidades</h2>
            <p>Garrafas lacradas, latas e outros itens contados em unidades. O ml das garrafas abertas fica acima.</p>
          </div>
          <div className="pu-botoes">
            {podePerda && (
              <>
                <button type="button" className="btn-adicionar" onClick={() => setModalTipo("PERDA")}>
                  + {TIPOS.PERDA.botao}
                </button>
                <button type="button" className="pu-botao-secundario" onClick={() => setModalTipo("AMOSTRA")}>
                  {TIPOS.AMOSTRA.botao}
                </button>
              </>
            )}
            {podeAjuste && (
              <button type="button" className="pu-botao-secundario" onClick={() => setModalTipo("AJUSTE")}>
                {TIPOS.AJUSTE.botao}
              </button>
            )}
          </div>
        </div>

        {!podeRegistrar && (
          <p className="pu-info">Você não tem permissão para registrar perdas, amostras ou ajustes.</p>
        )}

        {aviso && <p className={`pu-aviso pu-${aviso.tipo}`} role="status">{aviso.texto}</p>}

        {podeHistorico ? (
          <UltimosRegistros versaoExterna={versaoRecentes} />
        ) : (
          registradosAgora.length > 0 && (
            <>
              <h3 className="pu-subtitulo">Registrados agora</h3>
              <TabelaMovimentos movimentos={registradosAgora} />
            </>
          )
        )}
      </section>

      {modalTipo && (
        <ModalRegistro
          tipo={modalTipo}
          tiposPermitidos={Object.keys(TIPOS).filter((t) => temPermissao(TIPOS[t].permissao))}
          produtos={produtos}
          carregandoProdutos={produtos.versao !== versaoProdutos}
          onFechar={() => setModalTipo(null)}
          onRegistrado={registrado}
          onDesatualizado={() => setVersaoProdutos((v) => v + 1)}
        />
      )}
    </div>
  );
}

// Últimas perdas, amostras ou ajustes (GET /estoque/movimentos?tipo=…&limit=10), um tipo por vez.
function UltimosRegistros({ versaoExterna }) {
  const [tipo, setTipo] = useState("PERDA");
  const [versao, setVersao] = useState(0);
  const [resultado, setResultado] = useState({ chave: null, movimentos: [], erro: null });
  const chave = `${tipo}|${versao}|${versaoExterna}`;
  const carregando = resultado.chave !== chave;

  useEffect(() => {
    let ativo = true;
    const [tipoAtual] = chave.split("|");
    api.get("/estoque/movimentos", { ...autenticacao(), params: { tipo: tipoAtual, limit: LIMITE_RECENTES } })
      .then((resposta) => {
        if (ativo) setResultado({ chave, movimentos: resposta.data?.content ?? [], erro: null });
      })
      .catch((erro) => {
        console.error(erro);
        if (ativo) {
          setResultado({
            chave,
            movimentos: [],
            erro: erro.response?.status === 403
              ? "Você não tem permissão para ver o histórico de estoque."
              : erro.response?.data?.message || "Não foi possível carregar os últimos registros.",
          });
        }
      });
    return () => { ativo = false };
  }, [chave]);

  return (
    <div className="pu-recentes">
      <div className="pu-recentes-topo">
        <div className="pu-abas" role="tablist" aria-label="Tipo de registro">
          {Object.entries(TIPOS).map(([codigo, info]) => (
            <button
              key={codigo}
              type="button"
              role="tab"
              aria-selected={tipo === codigo}
              className={tipo === codigo ? "ativa" : ""}
              onClick={() => setTipo(codigo)}
            >
              {info.rotulo}s
            </button>
          ))}
        </div>
        <div className="pu-recentes-acoes">
          <button type="button" className="pu-botao-secundario" onClick={() => setVersao((v) => v + 1)}>
            <RefreshCw size={14} aria-hidden="true" /> Atualizar
          </button>
          <Link className="pu-link" to={`/historico-estoque?tipo=${tipo}`}>Ver histórico completo</Link>
        </div>
      </div>

      {carregando && <p className="pu-info">Carregando…</p>}
      {!carregando && resultado.erro && <p className="pu-aviso pu-erro" role="alert">{resultado.erro}</p>}
      {!carregando && !resultado.erro && resultado.movimentos.length === 0 && (
        <p className="pu-info">Nenhum registro de {TIPOS[tipo].rotulo.toLowerCase()} ainda.</p>
      )}
      {!carregando && !resultado.erro && resultado.movimentos.length > 0 && (
        <TabelaMovimentos movimentos={resultado.movimentos} />
      )}
    </div>
  );
}

function TabelaMovimentos({ movimentos }) {
  return (
    <div className="perdas-table-wrap">
      <table>
        <thead>
          <tr>
            <th>Data</th>
            <th>Produto</th>
            <th>Tipo</th>
            <th>Qtd.</th>
            <th>Saldo</th>
            <th>Motivo</th>
            <th>Responsável</th>
          </tr>
        </thead>
        <tbody>
          {movimentos.map((m) => {
            const delta = Number(m.delta ?? 0);
            return (
              <tr key={m.id}>
                <td className="pu-nowrap">{dataHoraMovimento(m.criadoEm)}</td>
                <td>{m.produto?.nome ?? "—"}</td>
                <td>{rotuloTipoMovimento(m.tipo)}</td>
                <td className={delta < 0 ? "prejuizo" : "pu-positivo"}>{deltaComSinal(delta)}</td>
                <td className="pu-nowrap">{m.saldoAnterior} → {m.saldoPosterior}</td>
                <td>{m.motivo || "—"}</td>
                <td>{m.responsavel?.nome ?? "—"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ModalRegistro({ tipo: tipoInicial, tiposPermitidos, produtos, carregandoProdutos, onFechar, onRegistrado, onDesatualizado }) {
  const [tipo, setTipo] = useState(tipoInicial);
  const [busca, setBusca] = useState("");
  const [idProduto, setIdProduto] = useState("");
  const [quantidade, setQuantidade] = useState("");
  const [sentido, setSentido] = useState("SUBTRAIR"); // só no ajuste
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    const fecharEsc = (evento) => { if (evento.key === "Escape") onFechar(); };
    document.addEventListener("keydown", fecharEsc);
    return () => document.removeEventListener("keydown", fecharEsc);
  }, [onFechar]);

  const termo = busca.trim().toLowerCase();
  const opcoes = produtos.lista.filter((p) =>
    !termo || String(p.nome).toLowerCase().includes(termo) || String(p.idProduto) === termo.replace("#", ""));
  const produto = produtos.lista.find((p) => String(p.idProduto) === idProduto) ?? null;
  const saldo = produto ? Number(produto.qtdUnidade ?? 0) : null;
  const valor = Number(quantidade);
  const quantidadeValida = Number.isInteger(valor) && valor > 0;
  const delta = !quantidadeValida ? null : tipo === "AJUSTE" && sentido === "SOMAR" ? valor : -valor;
  const saldoDepois = saldo != null && delta != null ? saldo + delta : null;

  async function registrar(evento) {
    evento.preventDefault();
    if (!produto) return setErro("Escolha o produto.");
    if (!quantidadeValida) return setErro("Informe a quantidade (número inteiro maior que zero).");
    if (delta < 0 && saldoDepois < 0) {
      return setErro(`O saldo de ${produto.nome} é ${saldo}. Uma saída não pode deixar o estoque negativo.`);
    }
    if (!motivo.trim()) return setErro("Informe o motivo.");

    setEnviando(true);
    setErro("");
    try {
      const resposta = await api.post(
        `/produtos/${produto.idProduto}/movimentos`,
        { tipo, quantidade: tipo === "AJUSTE" ? delta : valor, motivo: motivo.trim() },
        autenticacao()
      );
      onRegistrado(resposta.data);
    } catch (falha) {
      console.error(falha);
      setErro(mensagemDoErro(falha, "Não foi possível registrar."));
      if (falha.response?.status === 409) onDesatualizado();
      setEnviando(false);
    }
  }

  return createPortal(
    <div className="modal-fundo" onClick={onFechar}>
      <form
        className="modal-caixa pu-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pu-modal-titulo"
        onClick={(e) => e.stopPropagation()}
        onSubmit={registrar}
      >
        <h3 id="pu-modal-titulo" className="modal-perda-titulo">{TIPOS[tipo].botao}</h3>

        {tiposPermitidos.length > 1 && (
          <fieldset className="pu-tipo">
            <legend>Tipo</legend>
            {tiposPermitidos.map((codigo) => (
              <label key={codigo}>
                <input type="radio" name="pu-tipo" checked={tipo === codigo} onChange={() => { setTipo(codigo); setErro(""); }} />
                {TIPOS[codigo].rotulo}
              </label>
            ))}
          </fieldset>
        )}

        <label className="pu-campo">
          Produto
          {produtos.erro ? (
            <span className="pu-aviso pu-erro" role="alert">{produtos.erro}</span>
          ) : (
            <>
              <input
                type="search"
                placeholder={carregandoProdutos ? "Carregando produtos…" : "Filtrar por nome ou código"}
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
              <select value={idProduto} onChange={(e) => { setIdProduto(e.target.value); setErro(""); }} required>
                <option value="">{opcoes.length === 0 ? "Nenhum produto encontrado" : "Escolha o produto…"}</option>
                {/* Mantém o escolhido visível mesmo se o filtro o esconder. */}
                {produto && !opcoes.includes(produto) && (
                  <option value={produto.idProduto}>{produto.nome} · saldo {produto.qtdUnidade ?? 0}</option>
                )}
                {opcoes.map((p) => (
                  <option key={p.idProduto} value={p.idProduto}>
                    {p.nome} · {rotuloCategoria(categoriaDe(p))} · saldo {p.qtdUnidade ?? 0}
                  </option>
                ))}
              </select>
            </>
          )}
        </label>

        {tipo === "AJUSTE" && (
          <fieldset className="pu-tipo">
            <legend>Ajuste</legend>
            <label>
              <input type="radio" name="pu-sentido" checked={sentido === "SUBTRAIR"} onChange={() => setSentido("SUBTRAIR")} />
              Tirar do estoque
            </label>
            <label>
              <input type="radio" name="pu-sentido" checked={sentido === "SOMAR"} onChange={() => setSentido("SOMAR")} />
              Somar ao estoque
            </label>
          </fieldset>
        )}

        <label className="pu-campo">
          Quantidade (unidades)
          <input
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            max={delta != null && delta < 0 && saldo != null && saldo > 0 ? saldo : undefined}
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
            required
          />
        </label>

        {produto && (
          <p className={`pu-previa${saldoDepois != null && saldoDepois < 0 && delta < 0 ? " pu-previa-erro" : ""}`}>
            Saldo atual: <strong>{saldo}</strong>
            {saldoDepois != null && <> → depois: <strong>{saldoDepois}</strong></>}
          </p>
        )}

        <label className="pu-campo">
          Motivo
          <textarea
            rows={3}
            maxLength={255}
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            placeholder={TIPOS[tipo].exemplo}
            required
          />
          <span className="pu-contador">{motivo.length}/255</span>
        </label>

        {erro && <p className="pu-aviso pu-erro" role="alert">{erro}</p>}

        <div className="modal-botoes">
          <button type="button" onClick={onFechar}>Cancelar</button>
          <button type="submit" className="btn-salvar" disabled={enviando || Boolean(produtos.erro)}>
            {enviando ? "Registrando…" : "Registrar"}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

export default PerdasPage;
