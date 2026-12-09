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
import { moeda, valorDoMovimento } from "../utils/moeda";
import "./Perdas.css";

// Perdas, amostras e ajustes de unidade (D-R, item 18): POST /produtos/{id}/movimentos
//   { tipo: PERDA|AMOSTRA|AJUSTE, quantidade, motivo (obrigatório, ≤ 255) } → 201 MovimentoEstoqueDTO.
// - PERDA/AMOSTRA: estoque_perdas, quantidade > 0 (baixa). AJUSTE: estoque_ajuste, delta com sinal (≠ 0).
// - 409: saída maior que o saldo (estoque negativo só pela venda). Nada é gravado.
// Drink pronto (etapa 5): POST /drinks/{id}/baixas { tipo: PERDA|AMOSTRA, quantidade (nº de drinks, > 0),
//   motivo (obrigatório, ≤ 255) } (estoque_perdas) → 201 { drink:{idProduto, nome}, tipo, quantidade, motivo,
//   responsavel:{nome}, criadoEm, ingredientes:[ { produto:{idProduto, nome}, medida: ML|UNIDADES, quantidade,
//   saldoAnterior, saldoPosterior } ] } (em ML os saldos vêm null). Baixa os ingredientes pela composição
//   (GET /combos/{id}, usada aqui só para a prévia). 400: sem composição, ingrediente excluído, não é drink;
//   404; 403; 409: falta ingrediente (a mensagem diz qual e quanto; nada é gravado). A mensagem do back é mostrada.
//   Drink não tem ajuste (AJUSTE não lista drinks). As linhas em unidades vão para o livro de estoque (Últimos
//   registros, motivo "Drink <nome> xN: ..."); o ml sai das garrafas (GarrafasAbertas é recarregado).
// Últimos registros: GET /estoque/movimentos?tipo=... (estoque_historico). Sem essa permissão, a tela mostra
// só o que foi registrado nesta visita (a partir das respostas 201).
// Combos não têm saldo próprio (baixam os componentes) e ficam fora da lista.
// Valor das perdas (etapa 3): os movimentos de GET /estoque/movimentos trazem custoTotal (R$ ou null; só PERDA e
// AMOSTRA têm valor, null nelas = sem custo cadastrado no registro). GET /estoque/perdas/resumo?dataInicio&dataFim
// (AAAA-MM-DD, opcionais; estoque_historico) → { dataInicio, dataFim, total, registros, registrosComCusto,
// porTipo:[ { tipo, total, registros, registrosComCusto } ] }; registros = movimentos dos dois livros (unidades e ml),
// não ocorrências. As respostas 201 não trazem valor: depois de registrar, o resumo e a lista são recarregados.

const TIPOS = {
  PERDA: { rotulo: "Perda", botao: "Registrar perda", permissao: "estoque_perdas", exemplo: "Ex.: garrafa quebrou no recebimento" },
  AMOSTRA: { rotulo: "Amostra", botao: "Registrar amostra", permissao: "estoque_perdas", exemplo: "Ex.: degustação para cliente" },
  AJUSTE: { rotulo: "Ajuste", botao: "Ajustar estoque", permissao: "estoque_ajuste", exemplo: "Ex.: contagem do inventário" },
};

// Fora da lista em todos os tipos. DRINK entra só em PERDA/AMOSTRA (baixa os ingredientes; não tem ajuste).
const FORA_DA_LISTA = ["COMBO"];
const ehDrink = (produto) => categoriaDe(produto) === "DRINK";

// "80 ml de Vodka" / "2 un de Gelo".
const textoMedida = (quantidade, medida, nome) => `${quantidade} ${medida === "ML" ? "ml" : "un"} de ${nome}`;

const LIMITE_RECENTES = 10;

// Períodos do resumo de prejuízo, em datas de America/Sao_Paulo. Não há helper com fuso no projeto (o Dashboard usa
// a data local do navegador): aqui a data de "hoje" vem do Intl com o fuso fixo.
const PERIODOS_RESUMO = [
  ["HOJE", "Hoje"],
  ["SETE_DIAS", "7 dias"],
  ["MES", "Mês atual"],
  ["TUDO", "Tudo"],
];

function hojeEmSaoPaulo() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
}

function diasAntes(iso, dias) {
  const data = new Date(`${iso}T12:00:00Z`);
  data.setUTCDate(data.getUTCDate() - dias);
  return data.toISOString().slice(0, 10);
}

function datasDoPeriodo(periodo) {
  const hoje = hojeEmSaoPaulo();
  if (periodo === "HOJE") return { dataInicio: hoje, dataFim: hoje };
  if (periodo === "SETE_DIAS") return { dataInicio: diasAntes(hoje, 6), dataFim: hoje };
  if (periodo === "MES") return { dataInicio: `${hoje.slice(0, 8)}01`, dataFim: hoje };
  return {};
}

const dataBr = (iso) => (iso ? String(iso).split("-").reverse().join("/") : "");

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
  // Baixa de drink tira ml das garrafas: muda a key de GarrafasAbertas para ele recarregar.
  const [versaoGarrafas, setVersaoGarrafas] = useState(0);

  // Produtos para escolher (só quem pode registrar precisa). GET /produtos exige produtos_ver.
  useEffect(() => {
    if (!podeRegistrar) return undefined;
    let ativo = true;
    api.get("/produtos", autenticacao())
      .then((resposta) => {
        if (!ativo) return;
        const lista = (Array.isArray(resposta.data) ? resposta.data : [])
          .filter((p) => p.ativo !== false && !FORA_DA_LISTA.includes(categoriaDe(p)))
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

  // Resposta do POST /drinks/{id}/baixas. Sem estoque_historico, as linhas em unidades entram em "Registrados agora".
  function drinkRegistrado(baixa) {
    setModalTipo(null);
    const nomeDrink = baixa.drink?.nome ?? "drink";
    const ingredientes = Array.isArray(baixa.ingredientes) ? baixa.ingredientes : [];
    const resumo = ingredientes.map((i) => textoMedida(i.quantidade, i.medida, i.produto?.nome ?? "ingrediente")).join(", ");
    setAviso({
      tipo: "sucesso",
      texto: `${rotuloTipoMovimento(baixa.tipo)} registrada: ${nomeDrink} x${baixa.quantidade}${resumo ? ` (${resumo})` : ""}.`,
    });
    const motivoGravado = `Drink ${nomeDrink} x${baixa.quantidade}: ${baixa.motivo ?? ""}`;
    const linhas = ingredientes
      .filter((i) => i.medida !== "ML")
      .map((i) => ({
        id: `drink-${baixa.criadoEm}-${i.produto?.idProduto}`,
        criadoEm: baixa.criadoEm,
        produto: i.produto,
        tipo: baixa.tipo,
        delta: -Number(i.quantidade ?? 0),
        saldoAnterior: i.saldoAnterior,
        saldoPosterior: i.saldoPosterior,
        motivo: motivoGravado,
        responsavel: baixa.responsavel,
      }));
    if (linhas.length > 0) setRegistradosAgora((atuais) => [...linhas, ...atuais]);
    setVersaoProdutos((v) => v + 1);
    setVersaoRecentes((v) => v + 1);
    setVersaoGarrafas((v) => v + 1);
  }

  return (
    <div className="perdas-container">
      <h1>Perdas</h1>
      <p className="paragrafo">Registre perdas, amostras e ajustes de estoque. Tudo vai para o histórico de estoque.</p>

      {temPermissao("estoque_ver") && (
        <GarrafasAbertas key={versaoGarrafas} onSaidaRegistrada={() => setVersaoRecentes((v) => v + 1)} />
      )}

      <section className="pu-secao" aria-labelledby="pu-titulo">
        <div className="pu-topo">
          <div>
            <h2 id="pu-titulo">Perdas e ajustes de unidades</h2>
            <p>
              Garrafas lacradas, latas e outros itens contados em unidades. Perda ou amostra de drink pronto baixa os
              ingredientes da composição. O ml das garrafas abertas fica acima.
            </p>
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

        {podeHistorico && <ResumoPrejuizo versaoExterna={versaoRecentes} />}

        {!podeRegistrar && (
          <p className="pu-info">Você não tem permissão para registrar perdas, amostras ou ajustes.</p>
        )}

        {aviso && <p className={`pu-aviso pu-${aviso.tipo}`} role="status">{aviso.texto}</p>}

        {podeHistorico ? (
          <UltimosRegistros versaoExterna={versaoRecentes} onAtualizar={() => setVersaoRecentes((v) => v + 1)} />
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
          onDrinkRegistrado={drinkRegistrado}
          onDesatualizado={() => setVersaoProdutos((v) => v + 1)}
        />
      )}
    </div>
  );
}

// "Prejuízo no período" (GET /estoque/perdas/resumo). Recarrega com versaoExterna (registros e Atualizar).
function ResumoPrejuizo({ versaoExterna }) {
  const [periodo, setPeriodo] = useState("MES");
  const [resultado, setResultado] = useState({ chave: null, dados: null, erro: null });
  const chave = `${periodo}|${versaoExterna}`;
  const carregando = resultado.chave !== chave;

  useEffect(() => {
    let ativo = true;
    const [periodoAtual] = chave.split("|");
    api.get("/estoque/perdas/resumo", { ...autenticacao(), params: datasDoPeriodo(periodoAtual) })
      .then((resposta) => {
        if (ativo) setResultado({ chave, dados: resposta.data ?? null, erro: null });
      })
      .catch((erro) => {
        console.error(erro);
        if (ativo) {
          setResultado({
            chave,
            dados: null,
            erro: erro.response?.status === 403
              ? "Você não tem permissão para ver o resumo das perdas."
              : erro.response?.data?.message || "Não foi possível carregar o resumo das perdas.",
          });
        }
      });
    return () => { ativo = false };
  }, [chave]);

  const dados = resultado.dados;
  const totalDoTipo = (tipo) => (dados?.porTipo ?? []).find((t) => t.tipo === tipo)?.total ?? 0;
  const registros = Number(dados?.registros ?? 0);
  const comCusto = Number(dados?.registrosComCusto ?? 0);
  const parcial = comCusto < registros;
  const intervalo = dados?.dataInicio || dados?.dataFim
    ? `${dataBr(dados.dataInicio) || "início"} a ${dataBr(dados.dataFim) || "hoje"}`
    : "Todo o período";

  return (
    <section className="pu-resumo" aria-labelledby="pu-resumo-titulo">
      <div className="pu-resumo-topo">
        <h3 id="pu-resumo-titulo" className="pu-subtitulo">Prejuízo no período</h3>
        <div className="pu-abas" role="group" aria-label="Período do resumo">
          {PERIODOS_RESUMO.map(([codigo, rotulo]) => (
            <button
              key={codigo}
              type="button"
              aria-pressed={periodo === codigo}
              className={periodo === codigo ? "ativa" : ""}
              onClick={() => setPeriodo(codigo)}
            >
              {rotulo}
            </button>
          ))}
        </div>
      </div>

      {carregando && <p className="pu-info">Carregando…</p>}
      {!carregando && resultado.erro && <p className="pu-aviso pu-erro" role="alert">{resultado.erro}</p>}
      {!carregando && !resultado.erro && dados && (
        <>
          <p className="pu-resumo-total">
            <strong>{moeda(dados.total ?? 0)}</strong>
            <span className="pu-resumo-intervalo">{intervalo}</span>
          </p>
          <p className="pu-resumo-linha">
            Perdas {moeda(totalDoTipo("PERDA"))} · Amostras {moeda(totalDoTipo("AMOSTRA"))}
          </p>
          <p className={`pu-resumo-cobertura${parcial ? " pu-resumo-parcial" : ""}`}>
            {comCusto} de {registros} {registros === 1 ? "movimento" : "movimentos"} com custo
            {parcial && " · o total considera só os movimentos com custo cadastrado"}
          </p>
        </>
      )}
    </section>
  );
}

// Últimas perdas, amostras ou ajustes (GET /estoque/movimentos?tipo=…&limit=10), um tipo por vez.
function UltimosRegistros({ versaoExterna, onAtualizar }) {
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
          <button
            type="button"
            className="pu-botao-secundario"
            onClick={() => {
              setVersao((v) => v + 1);
              onAtualizar?.();
            }}
          >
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
        <TabelaMovimentos movimentos={resultado.movimentos} comValor />
      )}
    </div>
  );
}

// comValor: só com os dados do GET (as respostas 201 de "Registrados agora" não trazem custoTotal).
function TabelaMovimentos({ movimentos, comValor = false }) {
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
            {comValor && <th className="pu-num">Valor</th>}
            <th>Motivo</th>
            <th>Responsável</th>
          </tr>
        </thead>
        <tbody>
          {movimentos.map((m) => {
            const delta = Number(m.delta ?? 0);
            const valor = comValor ? valorDoMovimento(m.tipo, m.custoTotal) : null;
            return (
              <tr key={m.id}>
                <td className="pu-nowrap">{dataHoraMovimento(m.criadoEm)}</td>
                <td>{m.produto?.nome ?? "—"}</td>
                <td>{rotuloTipoMovimento(m.tipo)}</td>
                <td className={delta < 0 ? "prejuizo" : "pu-positivo"}>{deltaComSinal(delta)}</td>
                <td className="pu-nowrap">{m.saldoAnterior} → {m.saldoPosterior}</td>
                {comValor && <td className="pu-num pu-nowrap" title={valor.title}>{valor.texto}</td>}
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

function ModalRegistro({
  tipo: tipoInicial,
  tiposPermitidos,
  produtos,
  carregandoProdutos,
  onFechar,
  onRegistrado,
  onDrinkRegistrado,
  onDesatualizado,
}) {
  const [tipo, setTipo] = useState(tipoInicial);
  const [busca, setBusca] = useState("");
  const [idProduto, setIdProduto] = useState("");
  const [quantidade, setQuantidade] = useState("");
  const [sentido, setSentido] = useState("SUBTRAIR"); // só no ajuste
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  // Composição do drink escolhido (GET /combos/{id}), só para a prévia. id = de qual drink é o resultado.
  const [composicao, setComposicao] = useState({ id: null, componentes: [], erro: "" });

  useEffect(() => {
    const fecharEsc = (evento) => { if (evento.key === "Escape") onFechar(); };
    document.addEventListener("keydown", fecharEsc);
    return () => document.removeEventListener("keydown", fecharEsc);
  }, [onFechar]);

  // AJUSTE não existe para drink: ele só aparece em PERDA/AMOSTRA.
  const listaDoTipo = tipo === "AJUSTE" ? produtos.lista.filter((p) => !ehDrink(p)) : produtos.lista;
  const termo = busca.trim().toLowerCase();
  const opcoes = listaDoTipo.filter((p) =>
    !termo || String(p.nome).toLowerCase().includes(termo) || String(p.idProduto) === termo.replace("#", ""));
  const produto = listaDoTipo.find((p) => String(p.idProduto) === idProduto) ?? null;
  const drink = produto != null && ehDrink(produto);
  const saldo = produto && !drink ? Number(produto.qtdUnidade ?? 0) : null;
  const valor = Number(quantidade);
  const quantidadeValida = Number.isInteger(valor) && valor > 0;
  const delta = !quantidadeValida ? null : tipo === "AJUSTE" && sentido === "SOMAR" ? valor : -valor;
  const saldoDepois = saldo != null && delta != null ? saldo + delta : null;

  const idDrink = drink ? produto.idProduto : null;
  useEffect(() => {
    if (idDrink == null) return undefined;
    let ativo = true;
    api.get(`/combos/${idDrink}`, autenticacao())
      .then((resposta) => {
        if (ativo) setComposicao({ id: idDrink, componentes: resposta.data?.componentes ?? [], erro: "" });
      })
      .catch((falha) => {
        console.error(falha);
        if (ativo) {
          setComposicao({
            id: idDrink,
            componentes: [],
            erro: falha.response?.data?.message || "Não foi possível carregar a composição do drink para a prévia.",
          });
        }
      });
    return () => { ativo = false };
  }, [idDrink]);

  const carregandoComposicao = drink && composicao.id !== idDrink;
  const semComposicao = drink && !carregandoComposicao && !composicao.erro && composicao.componentes.length === 0;
  // Prévia da baixa do drink: total por ingrediente (quantidade digitada, ou 1 drink enquanto vazia). Em unidades,
  // saldo atual → depois quando o ingrediente está na lista. Só informa: o back é quem recusa (409).
  const drinksNaPrevia = quantidadeValida ? valor : 1;
  const previaDrink = drink && !carregandoComposicao
    ? composicao.componentes.map((c) => {
        const emMl = c.quantidadeMl != null;
        const total = (emMl ? Number(c.quantidadeMl) : Number(c.quantidade)) * drinksNaPrevia;
        const naLista = emMl ? null : produtos.lista.find((p) => p.idProduto === c.idProduto);
        const saldoIngrediente = naLista ? Number(naLista.qtdUnidade ?? 0) : null;
        return {
          chave: c.idProduto,
          texto: textoMedida(total, emMl ? "ML" : "UNIDADES", c.nome),
          saldo: saldoIngrediente,
          depois: saldoIngrediente != null ? saldoIngrediente - total : null,
        };
      })
    : [];
  const ingredienteNegativo = previaDrink.some((l) => l.depois != null && l.depois < 0);

  function trocarTipo(codigo) {
    setTipo(codigo);
    setErro("");
    if (codigo === "AJUSTE" && produto && ehDrink(produto)) setIdProduto("");
  }

  async function registrar(evento) {
    evento.preventDefault();
    if (!produto) return setErro("Escolha o produto.");
    if (!quantidadeValida) return setErro("Informe a quantidade (número inteiro maior que zero).");
    if (!drink && delta < 0 && saldoDepois < 0) {
      return setErro(`O saldo de ${produto.nome} é ${saldo}. Uma saída não pode deixar o estoque negativo.`);
    }
    if (!motivo.trim()) return setErro("Informe o motivo.");

    setEnviando(true);
    setErro("");
    try {
      if (drink) {
        const resposta = await api.post(
          `/drinks/${produto.idProduto}/baixas`,
          { tipo, quantidade: valor, motivo: motivo.trim() },
          autenticacao()
        );
        onDrinkRegistrado(resposta.data);
        return;
      }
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
                <input type="radio" name="pu-tipo" checked={tipo === codigo} onChange={() => trocarTipo(codigo)} />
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
                  <option value={produto.idProduto}>{rotuloOpcao(produto)}</option>
                )}
                {opcoes.map((p) => (
                  <option key={p.idProduto} value={p.idProduto}>{rotuloOpcao(p)}</option>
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
          {drink ? "Quantidade (drinks)" : "Quantidade (unidades)"}
          <input
            type="number"
            min="1"
            step="1"
            inputMode="numeric"
            max={!drink && delta != null && delta < 0 && saldo != null && saldo > 0 ? saldo : undefined}
            value={quantidade}
            onChange={(e) => setQuantidade(e.target.value)}
            required
          />
        </label>

        {produto && !drink && (
          <p className={`pu-previa${saldoDepois != null && saldoDepois < 0 && delta < 0 ? " pu-previa-erro" : ""}`}>
            Saldo atual: <strong>{saldo}</strong>
            {saldoDepois != null && <> → depois: <strong>{saldoDepois}</strong></>}
          </p>
        )}

        {drink && carregandoComposicao && <p className="pu-info">Carregando a composição…</p>}
        {drink && composicao.erro && !carregandoComposicao && <p className="pu-aviso pu-erro" role="alert">{composicao.erro}</p>}
        {semComposicao && (
          <p className="pu-aviso pu-erro" role="alert">
            Este drink não tem composição. Monte a composição em Produtos para registrar a perda.
          </p>
        )}
        {previaDrink.length > 0 && (
          <p className="pu-previa">
            {quantidadeValida ? "Vai baixar: " : "Por drink: "}
            {previaDrink.map((linha, indice) => (
              <span key={linha.chave}>
                {indice > 0 && " · "}
                {linha.texto}
                {linha.saldo != null && (
                  <>
                    {" "}(saldo {linha.saldo} →{" "}
                    <strong className={linha.depois < 0 ? "texto-perigo" : undefined}>{linha.depois}</strong>)
                  </>
                )}
              </span>
            ))}
          </p>
        )}
        {ingredienteNegativo && (
          <p className="pu-aviso pu-erro" role="status">
            Algum ingrediente em unidades ficaria negativo. O registro será recusado se faltar ingrediente.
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
          <button
            type="submit"
            className="btn-salvar"
            disabled={enviando || Boolean(produtos.erro) || semComposicao || carregandoComposicao}
          >
            {enviando ? "Registrando…" : "Registrar"}
          </button>
        </div>
      </form>
    </div>,
    document.body
  );
}

// Drink não tem saldo: mostra a categoria e o que a baixa faz.
function rotuloOpcao(produto) {
  const categoria = rotuloCategoria(categoriaDe(produto));
  if (ehDrink(produto)) return `${produto.nome} · ${categoria} · baixa os ingredientes`;
  return `${produto.nome} · ${categoria} · saldo ${produto.qtdUnidade ?? 0}`;
}

export default PerdasPage;
