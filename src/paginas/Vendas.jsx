import { useState, useEffect, useRef, useMemo, useCallback } from "react";
import { Plus, ShoppingCart, Trash2, User } from "lucide-react";
import iconMoney from "../assets/iconMoney.svg";
import "./Vendas.css";
import { temPermissao } from "../utils/permissoes";
import { paraCentavos, calcularResumo, calcularPagamento, formatarDinheiro } from "../utils/pagamento";
import { listarProdutosPdv, listarClientesPdv, listarResponsaveisPdv, registrarVendaPdv } from "../services/pdv";
import { consultarContextoCaixaPdv, consultarCaixa, abrirCaixaApi, registrarSangriaApi, fecharCaixaApi } from "../services/caixa";
import { adaptarCaixaApi } from "../utils/adaptarCaixa";
import { carregarRascunhoPdv, salvarRascunhoPdv, apagarRascunhoPdv } from "../utils/rascunhoPdv";

function mensagemErroCaixa(erro, padrao, operacaoEnviada = false) {
  if (erro.response?.status === 401) {
    return "Sua sessão expirou. Entre novamente.";
  }

  if (erro.response?.status === 403) {
    return "Seu usuário não tem permissão para esta operação.";
  }

  if (
    operacaoEnviada &&
    ((!erro.response && erro.request) || erro.response?.status >= 500)
  ) {
    return "Não recebemos confirmação da operação. Atualize os dados do caixa e confira o resultado antes de repetir.";
  }

  const dados = erro.response?.data;
  const mensagem =
    typeof dados === "string"
      ? dados
      : dados?.mensagem || dados?.message || dados?.detail;

  if (
    typeof mensagem === "string" &&
    mensagem.trim() &&
    !mensagem.trimStart().startsWith("<")
  ) {
    return mensagem;
  }

  if (erro.request || erro.response) {
    return padrao;
  }

  return erro.message || padrao;
}

function PaginacaoPdv({ pagina, total, onChange, rotulo }) {
  if (total <= 1) {
    return null;
  }

  return (
    <nav className="pdv-paginacao" aria-label={rotulo}>
      <button
        type="button"
        disabled={pagina <= 1}
        onClick={() => onChange(pagina - 1)}
      >
        Anterior
      </button>

      <span aria-live="polite">
        {pagina} de {total}
      </span>

      <button
        type="button"
        disabled={pagina >= total}
        onClick={() => onChange(pagina + 1)}
      >
        Próxima
      </button>
    </nav>
  );
}

function VendasPage() {
  const podeAplicarDesconto = temPermissao("vendas_desconto");
  const podeAbrirFecharCaixa = temPermissao("caixa_abrir_fechar");
  const podeMovimentarCaixa = temPermissao("caixa_movimentar");
  const [idOperadorRascunho] = useState(() =>
    Number(localStorage.getItem("idFuncionario")),
  );

  const [rascunhoInicial] = useState(() =>
    carregarRascunhoPdv(idOperadorRascunho),
  );

  const [produtosBanco, setProdutosBanco] = useState([]);
  const [textoBusca, setTextoBusca] = useState("");
  const [categoriaSelecionada, setCategoriaSelecionada] = useState("");

  const [carrinho, setCarrinho] = useState(
    rascunhoInicial?.carrinho ?? [],
  );

  const [formaPagamento, setFormaPagamento] = useState(
    rascunhoInicial?.formaPagamento ?? "PIX",
  );

  const [divisaoAtiva, setDivisaoAtiva] = useState(
    rascunhoInicial?.divisaoAtiva ?? false,
  );

  const [pagamentosDivididos, setPagamentosDivididos] = useState(
    rascunhoInicial?.pagamentosDivididos ?? [],
  );

  const [proximoPagamentoId, setProximoPagamentoId] = useState(() =>
    (rascunhoInicial?.pagamentosDivididos ?? []).reduce(
      (proximo, linha) => Math.max(proximo, linha.id + 1),
      1,
    ),
  );

  const [desconto, setDesconto] = useState(
    rascunhoInicial?.desconto ?? "",
  );

  const [valorRecebido, setValorRecebido] = useState(
    rascunhoInicial?.valorRecebido ?? "",
  );

  const [mensagem, setMensagem] = useState(() =>
    rascunhoInicial?.confirmacaoVendaPendente
      ? "Há uma tentativa de venda sem confirmação. Confira o registro antes de repetir."
      : rascunhoInicial?.carrinho.length
        ? "Carrinho recuperado. Confira os produtos e os pagamentos."
        : "",
  );

  const [clientes, setClientes] = useState([]);
  const [responsaveis, setResponsaveis] = useState([]);

  const [clienteSelecionado, setClienteSelecionado] = useState(
    rascunhoInicial?.clienteSelecionado ?? "",
  );

  const [processando, setProcessando] = useState(false);
  const [ultimaVenda, setUltimaVenda] = useState(null);

  const [confirmacaoVendaPendente, setConfirmacaoVendaPendente] =
    useState(rascunhoInicial?.confirmacaoVendaPendente ?? false);

  const travaFinalizacao = useRef(false);
  const dialogoCaixaRef = useRef(null);
  const dialogoPagamentoRef = useRef(null);

  const [paginaProdutos, setPaginaProdutos] = useState(1);
  const [paginaCarrinho, setPaginaCarrinho] = useState(1);
  const [alturaTela, setAlturaTela] = useState(() => window.innerHeight);

  useEffect(() => {
    function atualizarAlturaTela() {
      setAlturaTela(window.innerHeight);
    }

    window.addEventListener("resize", atualizarAlturaTela);

    return () => {
      window.removeEventListener("resize", atualizarAlturaTela);
    };
  }, []);
  const idFuncionarioSalvo = Number(localStorage.getItem("idFuncionario"));

  const operadorAtual =
    Number.isSafeInteger(idFuncionarioSalvo) && idFuncionarioSalvo > 0
      ? {
        id: idFuncionarioSalvo,
        nome: localStorage.getItem("nomeUsuario") || "",
      }
      : null;

  const idOperadorAtual = operadorAtual?.id ?? null;
  const [caixaAtual, setCaixaAtual] = useState(null);
  const [caixasAbertos, setCaixasAbertos] = useState([]);
  const [idCaixaVenda, setIdCaixaVenda] = useState(
    rascunhoInicial?.idCaixaVenda ?? ""
  );

  const caixaDaVenda =
    caixasAbertos.find(
      (caixa) => String(caixa.id) === idCaixaVenda
    ) ?? null;

  const aplicarListaCaixas = useCallback((caixas) => {
    setCaixasAbertos(caixas);

    setIdCaixaVenda((atual) => {
      if (atual) {
        return atual;
      }

      const proprio = caixas.find(
        (caixa) => caixa.idResponsavel === idOperadorAtual
      );

      return String(
        proprio?.id ?? (caixas.length === 1 ? caixas[0].id : "")
      );
    });
  }, [idOperadorAtual]);
  const [situacaoConsultaCaixa, setSituacaoConsultaCaixa] =
    useState("carregando");
  const [versaoConsultaCaixa, setVersaoConsultaCaixa] = useState(0);
  const [valorAbertura, setValorAbertura] = useState("");
  const [mensagemCaixa, setMensagemCaixa] = useState("");
  const [valorSangria, setValorSangria] = useState("");
  const [motivoSangria, setMotivoSangria] = useState("");
  const resumoCaixa = caixaAtual?.resumo ?? null;
  const [motivoDiferenca, setMotivoDiferenca] = useState("");
  const [valorContadoFechamento, setValorContadoFechamento] = useState("");
  const [ultimoCaixaFechado, setUltimoCaixaFechado] = useState(null);
  const [idResponsavelVenda, setIdResponsavelVenda] = useState(() =>
    temPermissao("vendas_atribuir")
      ? rascunhoInicial?.idResponsavelVenda ||
      String(idOperadorAtual ?? "")
      : String(idOperadorAtual ?? ""),
  );

  const rascunhoAtual = useMemo(
    () => ({
      carrinho,
      formaPagamento,
      divisaoAtiva,
      pagamentosDivididos,
      desconto,
      valorRecebido,
      clienteSelecionado,
      idResponsavelVenda,
      idCaixaVenda,
      confirmacaoVendaPendente,
    }),
    [
      carrinho,
      formaPagamento,
      divisaoAtiva,
      pagamentosDivididos,
      desconto,
      valorRecebido,
      clienteSelecionado,
      idResponsavelVenda,
      idCaixaVenda,
      confirmacaoVendaPendente,
    ],
  );

  useEffect(() => {
    if (!processando && !travaFinalizacao.current) {
      salvarRascunhoPdv(idOperadorRascunho, rascunhoAtual);
    }
  }, [idOperadorRascunho, rascunhoAtual, processando]);

  const responsavelVenda =
    responsaveis.find(
      (funcionario) => String(funcionario.id) === idResponsavelVenda,
    ) ?? null;

  useEffect(() => {
    setPaginaProdutos(1);
  }, [textoBusca, categoriaSelecionada]);

  const rotuloCaixa =
    situacaoConsultaCaixa === "carregando"
      ? "Consultando caixa..."
      : situacaoConsultaCaixa === "erro"
        ? "Caixa a conferir"
        : caixaAtual
          ? "Caixa " + String(caixaAtual.numero).padStart(3, "0")
          : "Caixa fechado";

  const rotuloCaixaVenda =
    situacaoConsultaCaixa === "carregando"
      ? "Consultando caixas..."
      : situacaoConsultaCaixa === "erro"
        ? "Caixa a conferir"
        : caixaDaVenda
          ? "Caixa " + String(caixaDaVenda.id).padStart(3, "0")
          : "Selecione um caixa";

  // --- CONFERÊNCIA DE FECHAMENTO ---

  const conferenciaFechamento = (() => {
    if (situacaoConsultaCaixa !== "pronto" || !caixaAtual || !resumoCaixa) {
      return null;
    }

    try {
      if (resumoCaixa.erro) {
        throw new Error(resumoCaixa.erro);
      }

      if (!valorContadoFechamento.trim()) {
        throw new Error("Informe o dinheiro contado.");
      }

      const informadoCentavos = paraCentavos(valorContadoFechamento);

      const esperadoCentavos = resumoCaixa.dinheiroEsperadoCentavos;

      return {
        esperadoCentavos,
        informadoCentavos,
        diferencaCentavos: informadoCentavos - esperadoCentavos,
        erro: "",
      };
    } catch (erro) {
      return {
        erro: erro.message,
      };
    }
  })();

  // --- VERIFICAR CAIXA ABERTO ---

  useEffect(() => {
    const controle = new AbortController();

    async function verificarCaixa() {
      try {
        if (!idOperadorAtual) {
          throw new Error(
            "Operador não identificado. Entre novamente no sistema.",
          );
        }

        const contexto = await consultarContextoCaixaPdv(
          idOperadorAtual,
          controle.signal,
        );

        const caixa = contexto.relatorio
          ? adaptarCaixaApi(contexto.relatorio)
          : null;

        if (controle.signal.aborted) {
          return;
        }

        aplicarListaCaixas(contexto.caixas);
        setSituacaoConsultaCaixa("pronto");

        if (caixa?.status === "FECHADO") {
          setUltimoCaixaFechado(caixa);
          setCaixaAtual(null);
          setMensagemCaixa("Este caixa foi fechado. Abra outro para vender.");
          return;
        }

        setCaixaAtual(caixa);
        setMensagemCaixa("");
      } catch (erro) {
        if (controle.signal.aborted) {
          return;
        }

        setSituacaoConsultaCaixa("erro");

        if (erro.response?.status === 401) {
          setMensagemCaixa("Sua sessão expirou. Entre novamente.");
        } else if (erro.response?.status === 403) {
          setMensagemCaixa("Você não tem permissão para consultar este caixa.");
        } else if (erro.request) {
          setMensagemCaixa("Não foi possível consultar o caixa no servidor.");
        } else {
          setMensagemCaixa(
            erro.message || "Não foi possível consultar o caixa.",
          );
        }
      }
    }

    verificarCaixa();

    return () => controle.abort();
  }, [idOperadorAtual, versaoConsultaCaixa, aplicarListaCaixas]);

  // --- CARREGAR DADOS DO PDV ---

  useEffect(() => {
    const controle = new AbortController();

    async function carregarDadosPdv() {
      const consultas = [
        {
          nome: "produtos",
          buscar: listarProdutosPdv,
          aplicar: setProdutosBanco,
        },
        {
          nome: "clientes",
          buscar: listarClientesPdv,
          aplicar: setClientes,
        },
        {
          nome: "responsáveis",
          buscar: listarResponsaveisPdv,
          aplicar: setResponsaveis,
        },
      ];

      const resultados = await Promise.allSettled(
        consultas.map((consulta) => consulta.buscar(controle.signal)),
      );

      if (controle.signal.aborted) {
        return;
      }

      const falhas = [];

      resultados.forEach((resultado, indice) => {
        const consulta = consultas[indice];

        if (resultado.status === "fulfilled") {
          consulta.aplicar(resultado.value);
        } else {
          falhas.push(consulta.nome);
        }
      });

      if (falhas.length > 0) {
        setMensagem(
          "Não foi possível carregar: " +
          falhas.join(", ") +
          ". Confira a conexão com o backend e as permissões de acesso.",
        );
      }
    }

    carregarDadosPdv();

    return () => controle.abort();
  }, []);
  // --- BUSCAR PRODUTOS ---

  function normalizarTexto(valor) {
    return String(valor ?? "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .trim();
  }

  function obterCategoria(produto) {
    if (typeof produto.categoria === "string") {
      return produto.categoria;
    }

    return produto.categoria?.categoria || "Sem categoria";
  }

  const categoriasDisponiveis = [
    ...new Set(produtosBanco.map((produto) => obterCategoria(produto))),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));

  const termoBusca = normalizarTexto(textoBusca);

  const resultadosBusca = produtosBanco.filter((produto) => {
    const nome = normalizarTexto(produto.nome);

    const codigo = normalizarTexto(
      produto.codigo ?? produto.codigoBarras ?? produto.idProduto,
    );

    const correspondeAoTexto =
      nome.includes(termoBusca) || codigo.includes(termoBusca);

    const correspondeACategoria =
      categoriaSelecionada === "" ||
      obterCategoria(produto) === categoriaSelecionada;

    return correspondeAoTexto && correspondeACategoria;
  });

  const itensPorPagina = Math.max(
    1,
    Math.min(5, Math.floor((alturaTela - 510) / 64)),
  );
  const totalPaginasProdutos = Math.max(
    1,
    Math.ceil(resultadosBusca.length / itensPorPagina),
  );

  const paginaProdutosAtual = Math.min(paginaProdutos, totalPaginasProdutos);

  const produtosDaPagina = resultadosBusca.slice(
    (paginaProdutosAtual - 1) * itensPorPagina,
    paginaProdutosAtual * itensPorPagina,
  );

  const totalPaginasCarrinho = Math.max(
    1,
    Math.ceil(carrinho.length / itensPorPagina),
  );

  const paginaCarrinhoAtual = Math.min(paginaCarrinho, totalPaginasCarrinho);

  const carrinhoDaPagina = carrinho.slice(
    (paginaCarrinhoAtual - 1) * itensPorPagina,
    paginaCarrinhoAtual * itensPorPagina,
  );

  // --- ADICIONAR AO CARRINHO ---
  function adicionarAoCarrinho(produto) {
    setCarrinho((itens) => {
      const existente = itens.find(
        (item) => item.idProduto === produto.idProduto,
      );

      if (!existente) {
        return [...itens, { ...produto, quantidade: 1 }];
      }

      return itens.map((item) =>
        item.idProduto === produto.idProduto
          ? { ...item, quantidade: item.quantidade + 1 }
          : item,
      );
    });

    setMensagem("");
  }

  // --- ALTERAR QUANTIDADE NO CARRINHO ---
  function alterarQuantidade(id, delta) {
    setCarrinho((itens) =>
      itens
        .map((item) =>
          item.idProduto === id
            ? { ...item, quantidade: item.quantidade + delta }
            : item,
        )
        .filter((item) => item.quantidade > 0),
    );

    setMensagem("");
  }

  // --- REMOVER ITEM ---
  function removerDoCarrinho(id) {
    setCarrinho(carrinho.filter((item) => item.idProduto !== id));
  }

  // --- CALCULAR TOTAL ---
  const resumo = calcularResumo(carrinho, desconto, podeAplicarDesconto);

  const totalCarrinho = resumo.subtotalCentavos / 100;

  const pagamento = calcularPagamento({
    totalCentavos: resumo.totalCentavos,
    divisaoAtiva,
    formaPagamento,
    valorRecebido,
    pagamentosDivididos,
    clienteSelecionado,
  });

  const troco = pagamento.trocoCentavos / 100;

  function iniciarDivisaoPagamento() {
    const formaInicial = formaPagamento === "Fiado" ? "PIX" : formaPagamento;

    const segundaForma = formaInicial === "Dinheiro" ? "PIX" : "Dinheiro";

    setPagamentosDivididos([
      {
        id: 0,
        formaPagamento: formaInicial,
        valor: "",
      },
      {
        id: 1,
        formaPagamento: segundaForma,
        valor: "",
      },
    ]);

    setProximoPagamentoId(2);
    setDivisaoAtiva(true);
    setMensagem("");
  }

  function adicionarPagamentoDividido() {
    if (pagamentosDivididos.length >= 4) return;

    setPagamentosDivididos((pagamentos) => [
      ...pagamentos,
      { id: proximoPagamentoId, formaPagamento: "Cartão de Débito", valor: "" },
    ]);
    setProximoPagamentoId((id) => id + 1);
  }

  function atualizarPagamentoDividido(id, campo, valor) {
    setPagamentosDivididos((pagamentos) =>
      pagamentos.map((pagamento) =>
        pagamento.id === id ? { ...pagamento, [campo]: valor } : pagamento,
      ),
    );
  }

  function solicitarAtualizacaoCaixa() {
    if (processando || travaFinalizacao.current) {
      return;
    }

    setSituacaoConsultaCaixa("carregando");
    setVersaoConsultaCaixa((versao) => versao + 1);
  }

  function aplicarCaixaConsultado(caixa) {
    if (caixa.status === "FECHADO") {
      setUltimoCaixaFechado(caixa);
      setCaixaAtual(null);
    } else {
      setCaixaAtual(caixa);
    }

    setSituacaoConsultaCaixa("pronto");
  }

  async function atualizarResumoAposOperacao(idCaixa, mensagemSucesso) {
    setSituacaoConsultaCaixa("carregando");

    try {
      const contexto = await consultarContextoCaixaPdv(idOperadorAtual);

      const caixa = contexto.relatorio
        ? adaptarCaixaApi(contexto.relatorio)
        : null;

      if (!caixa || caixa.id !== Number(idCaixa)) {
        throw new Error("Não foi possível conferir o caixa da operação.");
      }

      aplicarListaCaixas(contexto.caixas);

      if (caixa.operador.id !== idOperadorAtual) {
        throw new Error("O relatório não pertence ao operador atual.");
      }

      aplicarCaixaConsultado(caixa);
      setMensagemCaixa(
        mensagemSucesso +
        (caixa.status === "FECHADO" ? " O caixa consta como fechado." : ""),
      );
    } catch {
      setSituacaoConsultaCaixa("erro");
      setMensagemCaixa(
        mensagemSucesso +
        " O resumo não pôde ser atualizado. Use Atualizar dados para conferir. Não repita a operação já confirmada.",
      );
    }
  }

  // --- ABRIR CAIXA ---

  async function abrirCaixa() {
    if (processando || travaFinalizacao.current) {
      return;
    }

    setMensagemCaixa("");

    if (situacaoConsultaCaixa !== "pronto") {
      setMensagemCaixa("Atualize os dados do caixa antes de abrir outro.");
      return;
    }

    if (!podeAbrirFecharCaixa) {
      setMensagemCaixa("Seu usuário não tem permissão para abrir caixas.");
      return;
    }

    if (!operadorAtual || caixaAtual) {
      setMensagemCaixa(
        caixaAtual
          ? "Você já possui um caixa aberto."
          : "Entre novamente no sistema.",
      );
      return;
    }

    travaFinalizacao.current = true;
    setProcessando(true);

    try {
      const dados = await abrirCaixaApi(valorAbertura);

      setValorAbertura("");
      setUltimoCaixaFechado(null);

      await atualizarResumoAposOperacao(
        dados?.id,
        "Abertura do caixa confirmada.",
      );
    } catch (erro) {
      if (erro.request || erro.response) {
        setSituacaoConsultaCaixa("erro");
      }

      setMensagemCaixa(
        mensagemErroCaixa(erro, "Não foi possível abrir o caixa.", true),
      );
    } finally {
      travaFinalizacao.current = false;
      setProcessando(false);
    }
  }

  function fecharModalAoClicarFora(event) {
    if (processando || travaFinalizacao.current) {
      return;
    }

    const modal = event.currentTarget;

    if (event.target !== modal) {
      return;
    }

    const limites = modal.getBoundingClientRect();

    const clicouFora =
      event.clientX < limites.left ||
      event.clientX > limites.right ||
      event.clientY < limites.top ||
      event.clientY > limites.bottom;

    if (clicouFora) {
      modal.close();
    }
  }

  async function fazerSangria() {
    if (processando || travaFinalizacao.current) {
      return;
    }

    setMensagemCaixa("");

    if (
      situacaoConsultaCaixa !== "pronto" ||
      !caixaAtual ||
      caixaAtual.status !== "ABERTO" ||
      caixaAtual.operador.id !== idOperadorAtual
    ) {
      setMensagemCaixa(
        "Consulte o seu caixa aberto antes de registrar a sangria.",
      );
      return;
    }

    if (!podeMovimentarCaixa) {
      setMensagemCaixa(
        "Seu usuário não tem permissão para registrar sangrias.",
      );
      return;
    }

    travaFinalizacao.current = true;
    setProcessando(true);

    try {
      await registrarSangriaApi(
        caixaAtual.id,
        valorSangria,
        motivoSangria,
      );

      setValorSangria("");
      setMotivoSangria("");

      await atualizarResumoAposOperacao(
        caixaAtual.id,
        "Sangria registrada.",
      );
    } catch (erro) {
      if (erro.request || erro.response) {
        setSituacaoConsultaCaixa("erro");
      }

      setMensagemCaixa(
        mensagemErroCaixa(
          erro,
          "Não foi possível registrar a sangria.",
          true,
        ),
      );
    } finally {
      travaFinalizacao.current = false;
      setProcessando(false);
    }
  }

  // --- FECHAR CAIXA ---

  async function confirmarFechamento() {
    if (processando || travaFinalizacao.current) {
      return;
    }

    setMensagemCaixa("");

    if (
      situacaoConsultaCaixa !== "pronto" ||
      !caixaAtual ||
      caixaAtual.status !== "ABERTO" ||
      caixaAtual.operador.id !== idOperadorAtual
    ) {
      setMensagemCaixa("Consulte o seu caixa aberto antes de fechar.");
      return;
    }

    if (!podeAbrirFecharCaixa) {
      setMensagemCaixa("Seu usuário não tem permissão para fechar caixas.");
      return;
    }

    if (carrinho.length > 0) {
      setMensagemCaixa(
        "Finalize a venda em andamento ou remova os itens do carrinho antes de fechar.",
      );
      return;
    }

    if (!conferenciaFechamento || conferenciaFechamento.erro) {
      setMensagemCaixa(
        conferenciaFechamento?.erro || "Confira os valores do fechamento.",
      );
      return;
    }

    travaFinalizacao.current = true;
    setProcessando(true);
    let fechamentoEnviado = false;

    try {
      const relatorio = await consultarCaixa(caixaAtual.id);
      const caixaConferido = adaptarCaixaApi(relatorio);

      if (caixaConferido.operador.id !== idOperadorAtual) {
        throw new Error("O relatório não pertence ao operador atual.");
      }

      aplicarCaixaConsultado(caixaConferido);

      if (caixaConferido.status !== "ABERTO") {
        setMensagemCaixa("Este caixa já foi fechado.");
        return;
      }

      const esperadoCentavos =
        caixaConferido.resumo.dinheiroEsperadoCentavos;
      const informadoCentavos = paraCentavos(valorContadoFechamento);
      const diferencaCentavos = informadoCentavos - esperadoCentavos;

      if (diferencaCentavos !== 0 && !motivoDiferenca.trim()) {
        setMensagemCaixa("Informe o motivo da diferença antes de fechar.");
        return;
      }

      const confirmou = window.confirm(
        [
          "Fechar o caixa nº " + caixaConferido.numero + "?",
          "",
          "Esperado: " + formatarDinheiro(esperadoCentavos),
          "Contado: " + formatarDinheiro(informadoCentavos),
          "Diferença: " + formatarDinheiro(diferencaCentavos),
          "",
          "Após confirmar, novas vendas exigirão outro caixa aberto.",
        ].join("\n"),
      );

      if (!confirmou) {
        return;
      }

      fechamentoEnviado = true;

      const dados = await fecharCaixaApi(
        caixaConferido.id,
        valorContadoFechamento,
        motivoDiferenca,
      );

      setCaixasAbertos((lista) =>
        lista.filter((caixa) => caixa.id !== caixaConferido.id)
      );

      setIdCaixaVenda((atual) =>
        atual === String(caixaConferido.id) ? "" : atual
      );

      setCaixaAtual(null);
      setUltimoCaixaFechado(null);
      setValorContadoFechamento("");
      setMotivoDiferenca("");

      try {
        const caixa = adaptarCaixaApi({
          caixa: dados,
          observacao: motivoDiferenca.trim(),
        });

        if (
          caixa.id !== caixaConferido.id ||
          caixa.operador.id !== idOperadorAtual ||
          caixa.status !== "FECHADO"
        ) {
          throw new Error("Resposta de fechamento incompatível.");
        }

        setUltimoCaixaFechado(caixa);
        setSituacaoConsultaCaixa("pronto");
        setMensagemCaixa("Caixa fechado com sucesso.");
      } catch {
        setSituacaoConsultaCaixa("erro");
        setMensagemCaixa(
          "O fechamento foi confirmado, mas os dados retornados não puderam ser exibidos. Use Atualizar dados para conferir.",
        );
      }
    } catch (erro) {
      if (erro.request || erro.response) {
        setSituacaoConsultaCaixa("erro");
      }

      setMensagemCaixa(
        mensagemErroCaixa(
          erro,
          fechamentoEnviado
            ? "Não foi possível confirmar o fechamento. Atualize os dados antes de repetir."
            : "Não foi possível conferir os valores. Nenhum fechamento foi enviado.",
          fechamentoEnviado,
        ),
      );
    } finally {
      travaFinalizacao.current = false;
      setProcessando(false);
    }
  }

  async function finalizarVenda() {
    if (processando || travaFinalizacao.current) {
      return;
    }

    setMensagem("");


    if (
      situacaoConsultaCaixa !== "pronto" ||
      !operadorAtual ||
      !caixaDaVenda ||
      caixaDaVenda.status !== "ABERTO"
    ) {
      setMensagem("Selecione um caixa aberto para esta venda.");
      return;
    }

    if (resumo.erro || !pagamento.valido || !responsavelVenda) {
      setMensagem(
        resumo.erro ||
        pagamento.erro ||
        "Selecione o responsável pela venda.",
      );
      return;
    }

    if (
      responsavelVenda.id !== idOperadorAtual &&
      !temPermissao("vendas_atribuir")
    ) {
      setMensagem(
        "Você não tem permissão para atribuir a venda a outro responsável.",
      );
      return;
    }

    if (
      !pagamento.pago &&
      !clientes.some(
        (cliente) => Number(cliente.idCliente) === pagamento.clienteId,
      )
    ) {
      setMensagem("Selecione um cliente válido para o fiado.");
      return;
    }

    if (
      confirmacaoVendaPendente &&
      !window.confirm(
        "A tentativa anterior ficou sem confirmação. Confira com o responsável antes de continuar. Você confirmou que aquela venda NÃO foi registrada?",
      )
    ) {
      setMensagem("Mantenha o carrinho para conferir a tentativa anterior.");
      return;
    }

    setConfirmacaoVendaPendente(false);
    travaFinalizacao.current = true;
    setProcessando(true);

    let envioIniciado = false;
    let registroConfirmado = false;

    try {
      const produtosAtuais = await listarProdutosPdv();
      setProdutosBanco(produtosAtuais);

      const itensAtualizados = carrinho.map((item) => {
        const produto = produtosAtuais.find(
          (atual) => atual.idProduto === item.idProduto,
        );

        if (!produto) {
          throw new Error(
            "O produto " + item.nome + " não está disponível.",
          );
        }

        return {
          ...item,
          preco: produto.preco,
          precoOriginal: produto.precoOriginal,
          nomePromocao: produto.nomePromocao,
          estoque: produto.estoque,
        };
      });

      const precoAlterado = itensAtualizados.some(
        (item, indice) =>
          paraCentavos(item.preco) !==
          paraCentavos(carrinho[indice].preco),
      );

      setCarrinho(itensAtualizados);

      if (precoAlterado) {
        setMensagem(
          "Os preços foram atualizados. Confira o total e os pagamentos antes de finalizar.",
        );
        return;
      }

      if (
        Number(localStorage.getItem("idFuncionario")) !==
        idOperadorRascunho
      ) {
        throw new Error(
          "O usuário mudou. Recarregue a página antes de vender.",
        );
      }

      const rascunhoSalvo = salvarRascunhoPdv(idOperadorRascunho, {
        ...rascunhoAtual,
        carrinho: itensAtualizados,
        confirmacaoVendaPendente: true,
      });

      if (!rascunhoSalvo) {
        throw new Error(
          "Não foi possível salvar o carrinho nesta aba. Verifique o armazenamento do navegador antes de finalizar.",
        );
      }

      setConfirmacaoVendaPendente(true);


      envioIniciado = true;

      const dados = await registrarVendaPdv({
        idCaixa: caixaDaVenda.id,
        idResponsavel: responsavelVenda.id,
        carrinho: itensAtualizados,
        resumo,
        divisaoAtiva,
        formaPagamento,
        valorRecebido,
        pagamentosDivididos,
        clienteSelecionado,
      });

      let venda;

      try {
        if (
          !Number.isSafeInteger(dados?.idEvento) ||
          dados.idEvento <= 0 ||
          Number(dados.idCaixa) !== caixaDaVenda.id ||
          dados.status !== "CONCLUIDA" ||
          dados.pago !== pagamento.pago
        ) {
          throw new Error("Resposta da venda incompleta.");
        }

        const converter = (valor) => {
          if (
            (typeof valor !== "number" && typeof valor !== "string") ||
            String(valor).trim() === ""
          ) {
            throw new Error("Valor ausente na resposta da venda.");
          }

          return paraCentavos(valor);
        };

        const subtotalCentavos = converter(dados.subtotal);
        const descontoCentavos = converter(dados.descontoValor);
        const totalCentavos = converter(dados.total);

        const trocoCentavos = dados.pago
          ? pagamento.totalInformadoCentavos - totalCentavos
          : 0;

        if (
          totalCentavos <= 0 ||
          subtotalCentavos - descontoCentavos !== totalCentavos ||
          !Number.isSafeInteger(trocoCentavos) ||
          trocoCentavos < 0
        ) {
          throw new Error("Totais inconsistentes na resposta da venda.");
        }

        venda = {
          id: dados.idEvento,
          idCaixa: caixaDaVenda.id,
          data: dados.dataHoraEvento || null,
          operador: {
            id: operadorAtual.id,
            nome: operadorAtual.nome,
          },
          responsavel: {
            id: dados.funcionario?.idFuncionario ?? responsavelVenda.id,
            nome: dados.funcionario?.nomeUsuario || responsavelVenda.nome,
          },
          subtotalCentavos,
          descontoCentavos,
          totalCentavos,
          trocoCentavos,
          pago: dados.pago,
          idCliente: pagamento.pago ? null : pagamento.clienteId,
        };
      } catch {
        setConfirmacaoVendaPendente(true);
        setSituacaoConsultaCaixa("erro");
        setMensagem(
          "O servidor respondeu, mas a venda não pôde ser conferida. Carrinho mantido. Atualize o caixa e confira o registro com o responsável antes de repetir.",
        );
        return;
      }

      registroConfirmado = true;
      apagarRascunhoPdv(idOperadorRascunho);
      setConfirmacaoVendaPendente(false);

      setUltimaVenda(venda);
      setCarrinho([]);
      dialogoPagamentoRef.current?.close();

      setIdResponsavelVenda(String(idOperadorAtual));
      setDesconto("");
      setValorRecebido("");
      setClienteSelecionado("");
      setFormaPagamento("PIX");
      setDivisaoAtiva(false);
      setPagamentosDivididos([]);
      setTextoBusca("");

      const mensagemSucesso =
        "Venda nº " +
        venda.id +
        " registrada. Total: " +
        formatarDinheiro(venda.totalCentavos) +
        (venda.trocoCentavos > 0
          ? ". Troco: " + formatarDinheiro(venda.trocoCentavos)
          : ".");

      setMensagem(mensagemSucesso);
      setSituacaoConsultaCaixa("carregando");

      const resultados = await Promise.allSettled([
        listarProdutosPdv(),
        consultarContextoCaixaPdv(idOperadorAtual),
      ]);

      const avisos = [];

      if (resultados[0].status === "fulfilled") {
        setProdutosBanco(resultados[0].value);
      } else {
        setProdutosBanco([]);
        avisos.push("Produtos indisponíveis; recarregue a página.");
      }

      try {
        if (resultados[1].status !== "fulfilled") {
          throw new Error("Resumo indisponível.");
        }

        const contexto = resultados[1].value;

        aplicarListaCaixas(contexto.caixas);

        const caixa = contexto.relatorio
          ? adaptarCaixaApi(contexto.relatorio)
          : null;

        if (caixa) {
          if (caixa.operador.id !== idOperadorAtual) {
            throw new Error("Operador incompatível.");
          }

          aplicarCaixaConsultado(caixa);
        } else {
          setCaixaAtual(null);
          setSituacaoConsultaCaixa("pronto");
        }
      } catch {
        setSituacaoConsultaCaixa("erro");
        setMensagemCaixa(
          "Venda registrada. Use Atualizar dados para conferir o caixa.",
        );
        avisos.push("Atualize os dados do caixa antes de continuar.");
      }

      setMensagem([mensagemSucesso, ...avisos].join(" "));
    } catch (erro) {
      if (registroConfirmado) {
        setSituacaoConsultaCaixa("erro");
        setMensagem(
          "Venda registrada. Atualize os dados antes de continuar.",
        );
      } else {
        const semConfirmacao =
          envioIniciado &&
          ((!erro.response && erro.request) ||
            erro.response?.status >= 500);

        if (semConfirmacao) {
          setConfirmacaoVendaPendente(true);
          setSituacaoConsultaCaixa("erro");
        } else if (envioIniciado) {
          setConfirmacaoVendaPendente(false);

          salvarRascunhoPdv(idOperadorRascunho, {
            ...rascunhoAtual,
            confirmacaoVendaPendente: false,
          });
        }

        if (envioIniciado && [404, 409].includes(erro.response?.status)) {
          setSituacaoConsultaCaixa("carregando");
          setVersaoConsultaCaixa((versao) => versao + 1);
        }

        setMensagem(
          mensagemErroCaixa(
            erro,
            envioIniciado
              ? "A venda não foi confirmada. O carrinho foi mantido."
              : "Não foi possível conferir os produtos. Nenhuma venda foi enviada.",
            envioIniciado,
          ),
        );
      }
    } finally {
      travaFinalizacao.current = false;
      setProcessando(false);
    }
  }

  const ultimasVendas = ultimaVenda ? [ultimaVenda] : [];

  return (
    <div className="vendas-container">
      <header className="vendas-page-header">
        <div>
          <h1>Frente de Caixa</h1>
          <p role="status">
            {mensagem || "Registre produtos e finalize vendas com facilidade."}
          </p>
        </div>
        <div className="pdv-barra-caixa">
          <div>
            <strong title={caixaDaVenda?.responsavel}>
              {rotuloCaixaVenda}
            </strong>

            <span>{operadorAtual?.nome ?? "Operador não identificado"}</span>
          </div>

          <button
            type="button"
            disabled={processando}
            onClick={() => dialogoCaixaRef.current?.showModal()}
          >
            {caixaAtual
              ? "Gerenciar caixa"
              : podeAbrirFecharCaixa
                ? "Abrir caixa"
                : "Consultar caixa"}
          </button>
        </div>
      </header>

      <dialog
        ref={dialogoCaixaRef}
        className="pdv-dialogo pdv-dialogo-caixa"
        aria-labelledby="titulo-dialogo-caixa"
        onClick={fecharModalAoClicarFora}
        onCancel={(event) => {
          if (processando || travaFinalizacao.current) {
            event.preventDefault();
          }
        }}
      >
        <header className="pdv-dialogo-cabecalho">
          <h2 id="titulo-dialogo-caixa">Operações do caixa</h2>

          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={solicitarAtualizacaoCaixa}
              disabled={processando || situacaoConsultaCaixa === "carregando"}
            >
              Atualizar dados
            </button>
            <button
              type="button"
              disabled={processando}
              onClick={() => dialogoCaixaRef.current?.close()}
            >
              Voltar à venda
            </button>
          </div>
        </header>

        <label
          className="pdv-responsavel-venda"
          htmlFor="caixa-da-venda"
        >
          Caixa da venda

          <select
            id="caixa-da-venda"
            value={caixaDaVenda ? idCaixaVenda : ""}
            disabled={
              processando ||
              situacaoConsultaCaixa === "carregando"
            }
            onChange={(event) => {
              setIdCaixaVenda(event.target.value);
              setMensagem("");
            }}
          >
            <option value="">Selecione o caixa</option>

            {caixasAbertos.map((caixa) => (
              <option key={caixa.id} value={caixa.id}>
                Caixa {String(caixa.id).padStart(3, "0")}
                {" — "}
                {caixa.responsavel}
              </option>
            ))}
          </select>
        </label>

        <section
          className="pdv-caixa"
          aria-label="Identificação do meu caixa"
        >
          <h3>Meu caixa — operações do operador logado</h3>
          <div className="pdv-caixa-identificacao">
            <div>
              <span>Caixa</span>

              <strong>{rotuloCaixa}</strong>
            </div>

            <div>
              <span>Operador</span>

              <strong>{operadorAtual?.nome || "Não identificado"}</strong>
            </div>

            <span
              className={
                caixaAtual && situacaoConsultaCaixa === "pronto"
                  ? "pdv-caixa-status aberto"
                  : "pdv-caixa-status fechado"
              }
            >
              {situacaoConsultaCaixa !== "pronto"
                ? "A conferir"
                : caixaAtual
                  ? "Aberto"
                  : "Fechado"}
            </span>
          </div>

          {caixaAtual ? (
            <p className="pdv-caixa-fundo">
              Valor inicial em dinheiro:{" "}
              <strong translate="no">
                {formatarDinheiro(caixaAtual.fundoInicialCentavos)}
              </strong>
            </p>
          ) : (
            <div className="pdv-caixa-abertura">
              <label htmlFor="valor-abertura">
                Valor inicial em dinheiro (R$)
                <input
                  id="valor-abertura"
                  disabled={
                    processando ||
                    situacaoConsultaCaixa !== "pronto" ||
                    !podeAbrirFecharCaixa
                  }
                  type="text"
                  inputMode="decimal"
                  placeholder="0,00"
                  value={valorAbertura}
                  onChange={(event) => {
                    setValorAbertura(event.target.value);
                    setMensagemCaixa("");
                  }}
                />
              </label>

              <button
                type="button"
                onClick={abrirCaixa}
                disabled={
                  processando ||
                  situacaoConsultaCaixa !== "pronto" ||
                  !podeAbrirFecharCaixa
                }
              >
                Abrir caixa
              </button>
            </div>
          )}

          {caixaAtual && (
            <p className="pdv-caixa-fundo" aria-live="polite">
              Vendas registradas neste caixa:{" "}
              <strong>{resumoCaixa?.quantidadeVendas ?? "—"}</strong>
            </p>
          )}

          {situacaoConsultaCaixa === "pronto" &&
            resumoCaixa &&
            (resumoCaixa.erro ? (
              <p className="pdv-caixa-erro" role="alert">
                {resumoCaixa.erro}
              </p>
            ) : (
              <details className="pdv-caixa-resumo" name="operacoes-caixa">
                <summary>
                  <span>Ver resumo do caixa</span>

                  <strong translate="no">
                    Dinheiro esperado:{" "}
                    {formatarDinheiro(resumoCaixa.dinheiroEsperadoCentavos)}
                  </strong>
                </summary>

                <div className="pdv-caixa-totais">
                  <div>
                    <span>Total de sangrias</span>

                    <strong translate="no">
                      {formatarDinheiro(resumoCaixa.sangriasCentavos)}
                    </strong>
                  </div>

                  <div>
                    <span>Total das vendas</span>

                    <strong translate="no">
                      {formatarDinheiro(resumoCaixa.totalVendasCentavos)}
                    </strong>
                  </div>

                  {Object.entries(resumoCaixa.porForma).map(
                    ([forma, valor]) => (
                      <div key={forma}>
                        <span>{forma}</span>

                        <strong translate="no">
                          {formatarDinheiro(valor)}
                        </strong>
                      </div>
                    ),
                  )}

                  <div>
                    <span>Vendas em fiado</span>

                    <strong translate="no">
                      {formatarDinheiro(resumoCaixa.fiadoCentavos)}
                    </strong>
                  </div>

                  <div>
                    <span>Troco devolvido</span>

                    <strong translate="no">
                      {formatarDinheiro(resumoCaixa.trocoCentavos)}
                    </strong>
                  </div>
                </div>
              </details>
            ))}

          {caixaAtual &&
            situacaoConsultaCaixa === "pronto" &&
            podeMovimentarCaixa && (
              <details className="pdv-sangria" name="operacoes-caixa">
                <summary>Registrar sangria</summary>

                <fieldset
                  className="pdv-sangria-campos"
                  disabled={
                    processando ||
                    situacaoConsultaCaixa !== "pronto" ||
                    Boolean(resumoCaixa?.erro)
                  }
                >
                  <p>
                    Dinheiro disponível:{" "}
                    <strong translate="no">
                      {formatarDinheiro(resumoCaixa.dinheiroEsperadoCentavos)}
                    </strong>
                  </p>

                  <label htmlFor="valor-sangria">
                    Valor da sangria (R$)
                    <input
                      id="valor-sangria"
                      type="text"
                      inputMode="decimal"
                      placeholder="Ex.: 20,00"
                      value={valorSangria}
                      onChange={(event) => {
                        setValorSangria(event.target.value);
                        setMensagemCaixa("");
                      }}
                    />
                  </label>

                  <label htmlFor="motivo-sangria">
                    Motivo
                    <input
                      id="motivo-sangria"
                      type="text"
                      placeholder="Ex.: retirada para o cofre"
                      value={motivoSangria}
                      onChange={(event) => {
                        setMotivoSangria(event.target.value);
                        setMensagemCaixa("");
                      }}
                    />
                  </label>

                  <button
                    type="button"
                    onClick={fazerSangria}
                    disabled={!valorSangria.trim() || !motivoSangria.trim()}
                  >
                    Confirmar sangria
                  </button>
                </fieldset>
              </details>
            )}

          {caixaAtual &&
            situacaoConsultaCaixa === "pronto" &&
            podeAbrirFecharCaixa && (
              <details className="pdv-sangria">
                <summary>Fechar caixa</summary>

                <fieldset
                  className="pdv-sangria-campos"
                  disabled={
                    processando ||
                    situacaoConsultaCaixa !== "pronto" ||
                    Boolean(resumoCaixa?.erro)
                  }
                >
                  <p>
                    Dinheiro esperado:{" "}
                    <strong translate="no">
                      {formatarDinheiro(resumoCaixa.dinheiroEsperadoCentavos)}
                    </strong>
                  </p>

                  <label htmlFor="dinheiro-contado">
                    Dinheiro contado na gaveta (R$)
                    <input
                      id="dinheiro-contado"
                      type="text"
                      inputMode="decimal"
                      placeholder="Informe o valor que você contou"
                      value={valorContadoFechamento}
                      onChange={(event) => {
                        setValorContadoFechamento(event.target.value);
                        setMensagemCaixa("");
                      }}
                    />
                  </label>

                  {conferenciaFechamento?.erro ? (
                    <p>{conferenciaFechamento.erro}</p>
                  ) : conferenciaFechamento ? (
                    <p aria-live="polite">
                      <strong translate="no">
                        {conferenciaFechamento.diferencaCentavos === 0
                          ? "Sem diferença"
                          : conferenciaFechamento.diferencaCentavos < 0
                            ? `Falta de ${formatarDinheiro(
                              -conferenciaFechamento.diferencaCentavos,
                            )}`
                            : `Sobra de ${formatarDinheiro(
                              conferenciaFechamento.diferencaCentavos,
                            )}`}
                      </strong>
                    </p>
                  ) : null}

                  <label htmlFor="motivo-diferenca">
                    Observação — obrigatória se houver diferença
                    <input
                      id="motivo-diferenca"
                      type="text"
                      value={motivoDiferenca}
                      placeholder="Descreva o motivo da falta ou sobra"
                      onChange={(event) => {
                        setMotivoDiferenca(event.target.value);
                        setMensagemCaixa("");
                      }}
                    />
                  </label>

                  {carrinho.length > 0 && (
                    <p>
                      Finalize a venda em andamento ou remova os itens do
                      carrinho antes de fechar.
                    </p>
                  )}

                  <button
                    type="button"
                    onClick={confirmarFechamento}
                    disabled={
                      carrinho.length > 0 ||
                      !conferenciaFechamento ||
                      Boolean(conferenciaFechamento.erro) ||
                      (conferenciaFechamento.diferencaCentavos !== 0 &&
                        !motivoDiferenca.trim())
                    }
                  >
                    Conferir e fechar caixa
                  </button>
                </fieldset>
              </details>
            )}

          {situacaoConsultaCaixa === "pronto" &&
            !caixaAtual &&
            ultimoCaixaFechado?.operador.id === idOperadorAtual && (
              <div className="pdv-caixa-resumo" role="status">
                <h3>Caixa nº {ultimoCaixaFechado.numero} fechado</h3>

                <div className="pdv-caixa-totais">
                  <div>
                    <span>Dinheiro esperado</span>
                    <strong translate="no">
                      {formatarDinheiro(
                        ultimoCaixaFechado.fechamento.esperadoCentavos,
                      )}
                    </strong>
                  </div>

                  <div>
                    <span>Dinheiro contado</span>
                    <strong translate="no">
                      {formatarDinheiro(
                        ultimoCaixaFechado.fechamento.informadoCentavos,
                      )}
                    </strong>
                  </div>

                  <div>
                    <span>Diferença — negativo indica falta</span>
                    <strong translate="no">
                      {formatarDinheiro(
                        ultimoCaixaFechado.fechamento.diferencaCentavos,
                      )}
                    </strong>
                  </div>
                </div>

                {ultimoCaixaFechado.fechamento.motivoDiferenca && (
                  <p>
                    Observação: {ultimoCaixaFechado.fechamento.motivoDiferenca}
                  </p>
                )}
              </div>
            )}

          {!caixaAtual && !podeAbrirFecharCaixa && (
            <p>Seu usuário não tem permissão para abrir ou fechar caixas.</p>
          )}

          {mensagemCaixa && (
            <p className="pdv-caixa-erro" role="alert">
              {mensagemCaixa}
            </p>
          )}
        </section>
      </dialog>

      <fieldset
        className="pdv-grid"
        disabled={processando || !caixaDaVenda}
        aria-label="Dados da venda"
        style={{
          border: 0,
          padding: 0,
          margin: 0,
          minWidth: 0,
        }}
      >
        <section className="produtos-venda-section">
          <div className="busca-produtos">
            <div className="produtos-venda-heading">
              <h2>Produtos</h2>
              <ShoppingCart size={20} aria-hidden="true" />
            </div>
            <div className="top-bar pdv-filtros">
              <div className="pdv-campo-busca">
                <label htmlFor="pdv-busca">Buscar produto</label>

                <input
                  id="pdv-busca"
                  type="search"
                  className="buscar-input"
                  placeholder="Digite o nome ou código..."
                  value={textoBusca}
                  onChange={(event) => setTextoBusca(event.target.value)}
                />
              </div>

              <div className="pdv-campo-categoria">
                <label htmlFor="pdv-categoria">Categoria</label>

                <select
                  id="pdv-categoria"
                  value={categoriaSelecionada}
                  onChange={(event) =>
                    setCategoriaSelecionada(event.target.value)
                  }
                >
                  <option value="">Todas as categorias</option>

                  {categoriasDisponiveis.map((categoria) => (
                    <option key={categoria} value={categoria}>
                      {categoria}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <p className="pdv-resultado-busca" role="status">
              {resultadosBusca.length === 0
                ? "Nenhum produto encontrado."
                : `${resultadosBusca.length} produto(s) encontrado(s).`}
            </p>

            {resultadosBusca.length > 0 && (
              <table className="tabela-busca">
                <thead>
                  <tr>
                    <th>Produto</th>
                    <th>Estoque</th>
                    <th>Preço</th>
                    <th>Ação</th>
                  </tr>
                </thead>
                <tbody>
                  {produtosDaPagina.map((produto) => (
                    <tr key={produto.idProduto}>
                      <td>
                        <strong>{produto.nome}</strong>

                        <small className="pdv-codigo-produto">
                          Código:{" "}
                          {produto.codigo ??
                            produto.codigoBarras ??
                            produto.idProduto}
                        </small>
                      </td>
                      <td>
                        {["COMBO", "DRINK"].includes(produto.categoria)
                          ? "Por composição"
                          : produto.estoque}
                      </td>

                      <td
                        translate="no"
                        title={
                          produto.nomePromocao
                            ? `${produto.nomePromocao}. Preço normal: ${formatarDinheiro(
                              paraCentavos(produto.precoOriginal),
                            )}`
                            : undefined
                        }
                      >
                        {formatarDinheiro(paraCentavos(produto.preco))}
                      </td>
                      <td>
                        <button
                          className="btn-adicionar-carrinho"
                          onClick={() => adicionarAoCarrinho(produto)}
                        >
                          + Add
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <PaginacaoPdv
              pagina={paginaProdutosAtual}
              total={totalPaginasProdutos}
              onChange={setPaginaProdutos}
              rotulo="Páginas dos produtos"
            />
          </div>

          <div className="carrinho-items">
            <div className="produtos-venda-heading">
              <h2>Carrinho</h2>
              <span>{carrinho.length} produto(s)</span>
            </div>

            <label
              className="pdv-responsavel-venda"
              htmlFor="responsavel-venda"
            >
              Responsável pela venda
              <select
                id="responsavel-venda"
                value={idResponsavelVenda}
                onChange={(event) => {
                  setIdResponsavelVenda(event.target.value);
                  setMensagem("");
                }}
              >
                <option value="">Selecione o responsável</option>

                {responsaveis.map((funcionario) => (
                  <option key={funcionario.id} value={String(funcionario.id)}>
                    {funcionario.nome}
                  </option>
                ))}
              </select>
            </label>

            {carrinho.length === 0 ? (
              <section className="carrinho-vazio" role="status">
                <div className="carrinho-vazio-icone">
                  <ShoppingCart size={27} aria-hidden="true" />
                </div>
                <h3>Nenhum produto adicionado</h3>
                <p>Busque um produto para iniciar a venda.</p>
              </section>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Produto</th>
                    <th>Qtd</th>
                    <th>Subtotal</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {carrinhoDaPagina.map((item) => (
                    <tr key={item.idProduto}>
                      <td>{item.nome}</td>
                      <td className="qtd-controls">
                        <button
                          onClick={() => alterarQuantidade(item.idProduto, -1)}
                        >
                          −
                        </button>
                        <span>{item.quantidade}</span>
                        <button
                          onClick={() => alterarQuantidade(item.idProduto, 1)}
                        >
                          +
                        </button>
                      </td>
                      <td>R$ {(item.preco * item.quantidade).toFixed(2)}</td>
                      <td>
                        <button
                          className="btn-remover"
                          onClick={() => removerDoCarrinho(item.idProduto)}
                        >
                          🗑
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <PaginacaoPdv
              pagina={paginaCarrinhoAtual}
              total={totalPaginasCarrinho}
              onChange={setPaginaCarrinho}
              rotulo="Páginas do carrinho"
            />
          </div>

          <div className="itens-carrinho-footer">
            <span>
              {carrinho.reduce((total, item) => total + item.quantidade, 0)}{" "}
              item(ns) no carrinho
            </span>

            <div className="pdv-total-visivel">
              <span>Total da venda</span>

              <strong translate="no">
                {formatarDinheiro(resumo.totalCentavos)}
              </strong>
            </div>

            <button
              type="button"
              className="btn-finalizar"
              disabled={
                processando ||
                situacaoConsultaCaixa !== "pronto" ||
                !caixaDaVenda ||
                carrinho.length === 0 ||
                Boolean(resumo.erro) ||
                !responsavelVenda
              }
              onClick={() => dialogoPagamentoRef.current?.showModal()}
            >
              Ir para pagamento
            </button>
          </div>
        </section>

        <dialog
          ref={dialogoPagamentoRef}
          className="resumo-financeiro pdv-dialogo pdv-dialogo-pagamento"
          aria-labelledby="titulo-dialogo-pagamento"
          onClick={fecharModalAoClicarFora}
          onCancel={(event) => {
            if (processando || travaFinalizacao.current) {
              event.preventDefault();
            }
          }}
        >
          <header className="pdv-dialogo-cabecalho">
            <h2 id="titulo-dialogo-pagamento">Pagamento da venda</h2>

            <button
              type="button"
              disabled={processando}
              onClick={() => dialogoPagamentoRef.current?.close()}
            >
              Voltar à venda
            </button>
          </header>
          <h2>Resumo da venda</h2>

          <div className="pdv-responsavel-venda">
            <label htmlFor="responsavel-venda">Responsável pela venda</label>

            <select
              id="responsavel-venda"
              value={idResponsavelVenda}
              disabled={processando || !caixaDaVenda}
              onChange={(event) => {
                setIdResponsavelVenda(event.target.value);
                setMensagem("");
              }}
            >
              <option value="">Selecione o responsável</option>

              {responsaveis.map((funcionario) => (
                <option key={funcionario.id} value={String(funcionario.id)}>
                  {funcionario.nome}
                </option>
              ))}
            </select>

            <small>
              Operador do caixa: {operadorAtual?.nome ?? "Não identificado"}
            </small>

            {ultimaVenda?.responsavel &&
              ultimaVenda.operador?.id === idOperadorAtual && (
                <p aria-live="polite">
                  Responsável pela última venda:{" "}
                  <strong>{ultimaVenda.responsavel.nome}</strong>
                </p>
              )}
          </div>

          {carrinho.length > 0 && !resumo.erro && pagamento.erro && (
            <p
              role="status"
              style={{
                color: "#fde68a",
                fontSize: "13px",
                margin: 0,
              }}
            >
              {pagamento.erro}
            </p>
          )}
          {resumo.erro && (
            <p
              role="alert"
              style={{
                color: "#fca5a5",
                fontSize: "13px",
                margin: 0,
              }}
            >
              {resumo.erro}
            </p>
          )}
          <div className="financeiro-linha">
            <span>Subtotal</span>
            <strong translate="no">
              {formatarDinheiro(resumo.subtotalCentavos)}
            </strong>
          </div>

          {podeAplicarDesconto ? (
            <label className="campo-desconto">
              Desconto (R$)
              <input
                type="number"
                min="0"
                max={totalCarrinho}
                step="0.01"
                value={desconto}
                disabled={carrinho.length === 0}
                onChange={(event) => setDesconto(event.target.value)}
                placeholder="0,00"
              />
            </label>
          ) : (
            <p
              style={{
                margin: 0,
                color: "#aab4c0",
                fontSize: "13px",
              }}
            >
              Seu perfil não possui permissão para aplicar descontos.
            </p>
          )}

          <div className="financeiro-linha total-final">
            <span>Total</span>
            <strong translate="no">
              {formatarDinheiro(resumo.totalCentavos)}
            </strong>{" "}
          </div>

          <div className="pagamento-form">
            {!divisaoAtiva ? (
              <>
                <label htmlFor="forma-pagamento">Forma de pagamento</label>
                <select
                  id="forma-pagamento"
                  value={formaPagamento}
                  onChange={(e) => setFormaPagamento(e.target.value)}
                  className="select-pagamento"
                >
                  <option value="PIX">PIX</option>
                  <option value="Cartão de Crédito">Cartão de Crédito</option>
                  <option value="Cartão de Débito">Cartão de Débito</option>
                  <option value="Dinheiro">Dinheiro</option>
                  <option value="Fiado">Fiado (Registrar pendência)</option>
                </select>

                {formaPagamento === "Dinheiro" && (
                  <>
                    <label htmlFor="valor-recebido">Valor recebido</label>
                    <input
                      id="valor-recebido"
                      className="input-recebido"
                      type="number"
                      min="0"
                      step="0.01"
                      value={valorRecebido}
                      onChange={(event) => setValorRecebido(event.target.value)}
                      placeholder="0,00"
                    />
                    <div className="financeiro-linha troco-display">
                      <span>Troco</span>
                      <strong>R$ {troco.toFixed(2)}</strong>
                    </div>
                  </>
                )}

                {formaPagamento === "Fiado" && (
                  <>
                    <label
                      className="cliente-fiado-label"
                      htmlFor="cliente-fiado"
                    >
                      <User size={16} aria-hidden="true" />
                      Cliente
                    </label>
                    <select
                      id="cliente-fiado"
                      className="select-pagamento"
                      value={clienteSelecionado}
                      onChange={(e) => setClienteSelecionado(e.target.value)}
                    >
                      <option value="">Selecione</option>
                      {clientes.map((cliente) => (
                        <option
                          key={cliente.idCliente}
                          value={cliente.idCliente}
                        >
                          {cliente.nome}
                        </option>
                      ))}
                    </select>
                  </>
                )}

                <button
                  type="button"
                  className="btn-dividir-pagamento"
                  onClick={iniciarDivisaoPagamento}
                >
                  <Plus size={16} aria-hidden="true" />
                  Dividir pagamento
                </button>
              </>
            ) : (
              <div className="pagamentos-divididos">
                <div className="pagamentos-divididos-cabecalho">
                  <span>Formas de pagamento</span>
                  <button
                    type="button"
                    className="btn-pagamento-unico"
                    onClick={() => setDivisaoAtiva(false)}
                  >
                    Pagamento único
                  </button>
                </div>

                {pagamentosDivididos.map((pagamento, index) => (
                  <div className="pagamento-dividido-linha" key={pagamento.id}>
                    <label className="pagamento-dividido-forma">
                      <span>Forma {index + 1}</span>
                      <select
                        className="select-pagamento"
                        value={pagamento.formaPagamento}
                        onChange={(event) =>
                          atualizarPagamentoDividido(
                            pagamento.id,
                            "formaPagamento",
                            event.target.value,
                          )
                        }
                      >
                        <option value="PIX">PIX</option>
                        <option value="Cartão de Crédito">Crédito</option>
                        <option value="Cartão de Débito">Débito</option>
                        <option value="Dinheiro">Dinheiro</option>
                      </select>
                    </label>

                    <label className="pagamento-dividido-valor">
                      <span>Valor</span>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        value={pagamento.valor}
                        onChange={(event) =>
                          atualizarPagamentoDividido(
                            pagamento.id,
                            "valor",
                            event.target.value,
                          )
                        }
                        placeholder="0,00"
                      />
                    </label>

                    <button
                      type="button"
                      className="btn-remover-pagamento"
                      aria-label={`Remover forma ${index + 1}`}
                      disabled={pagamentosDivididos.length <= 2}
                      onClick={() =>
                        setPagamentosDivididos((pagamentos) =>
                          pagamentos.filter((item) => item.id !== pagamento.id),
                        )
                      }
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </div>
                ))}

                <button
                  type="button"
                  className="btn-adicionar-pagamento"
                  onClick={adicionarPagamentoDividido}
                  disabled={pagamentosDivididos.length >= 2}
                >
                  <Plus size={16} aria-hidden="true" />
                  Adicionar forma
                </button>

                <div aria-live="polite">
                  <div className="financeiro-linha divisao-restante">
                    <span>Saldo restante</span>

                    <strong translate="no">
                      {formatarDinheiro(pagamento.restanteCentavos)}
                    </strong>
                  </div>

                  <div className="financeiro-linha troco-display">
                    <span>Troco em dinheiro</span>

                    <strong translate="no">
                      {formatarDinheiro(pagamento.trocoCentavos)}
                    </strong>
                  </div>
                </div>
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn-finalizar"
            onClick={finalizarVenda}
            disabled={
              processando ||
              situacaoConsultaCaixa !== "pronto" ||
              !caixaDaVenda ||
              carrinho.length === 0 ||
              Boolean(resumo.erro) ||
              !pagamento.valido
            }
          >
            <img src={iconMoney} alt="" />

            {processando ? "Processando..." : "Finalizar venda"}
          </button>
          {mensagem && <div className="mensagem-pdv">{mensagem}</div>}
          {ultimaVenda && (
            <details className="pdv-ultima-venda">
              <summary>
                Última venda: {formatarDinheiro(ultimaVenda.totalCentavos)}
              </summary>

              <p>Operador: {ultimaVenda.operador.nome}</p>

              <p>
                Responsável: {ultimaVenda.responsavel?.nome ?? "Não registrado"}
              </p>

              <p>Troco: {formatarDinheiro(ultimaVenda.trocoCentavos)}</p>

              <p>
                {ultimaVenda.pago
                  ? "Recebimento registrado."
                  : "Fiado registrado como pendente."}
              </p>
            </details>
          )}
        </dialog>
      </fieldset>
      <section className="pdv-historico">

        <h2>Última venda registrada nesta tela</h2>

        {ultimasVendas.length === 0 ? (
          <p>Nenhuma venda registrada nesta sessão da tela.</p>
        ) : (
          <div className="pdv-historico-tabela">
            <table>
              <thead>
                <tr>
                  <th scope="col">Data e hora</th>
                  <th scope="col">Operador</th>
                  <th scope="col">Responsável pela venda</th>
                  <th scope="col">Total</th>
                </tr>
              </thead>

              <tbody>
                {ultimasVendas.map((venda) => (
                  <tr key={venda.id}>
                    <td>
                      {venda.data
                        ? new Date(venda.data).toLocaleString("pt-BR")
                        : "—"}
                    </td>
                    <td>{venda.operador?.nome ?? "Não informado"}</td>
                    <td>{venda.responsavel?.nome ?? "Não informado"}</td>
                    <td>{formatarDinheiro(venda.totalCentavos)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}


export default VendasPage;
