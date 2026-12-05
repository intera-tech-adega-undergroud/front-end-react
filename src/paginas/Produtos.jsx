import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { ArrowLeftRight, FileText, History, Layers, Pencil, RotateCcw, Trash2, Upload, X } from "lucide-react";
import Buscar from "../componentes/Buscar";
import iconCaixaEstoque from "../assets/iconCaixaEstoque.png";
import "../paginas/Produtos.css";
import iconCaixa from "../assets/iconCaixa.png";
import api, { textoDoErro, API_TIMEOUT_UPLOAD_MS } from "../services/api";
import { temPermissao } from "../utils/permissoes";
import { CATEGORIAS, categoriaDe, rotuloCategoria } from "../utils/categorias";
import HistoricoPrecoProduto from "../componentes/HistoricoPrecoProduto";
import ComposicaoCombo from "../componentes/ComposicaoCombo";
import MiniaturaProduto from "../componentes/MiniaturaProduto";
import { TAMANHO_MAX_IMAGEM, erroUrlImagem } from "../utils/imagemProduto";

// Filtros de estoque da tabela. "No mínimo ou abaixo" segue a reposição do back (saldo <= mínimo).
const FILTROS_ESTOQUE = {
  "": "Todo o estoque",
  ABAIXO_MINIMO: "No mínimo ou abaixo",
  SEM_ESTOQUE: "Sem estoque",
};

const inativo = (produto) => produto.ativo === false;
const saldoDe = (produto) => Number(produto.qtdUnidade ?? 0);
const minimoDe = (produto) => (produto.qtdMinimo == null ? null : Number(produto.qtdMinimo));

function situacaoEstoque(produto) {
  if (saldoDe(produto) <= 0) return "zerado";
  const minimo = minimoDe(produto);
  if (minimo != null && saldoDe(produto) <= minimo) return "baixo";
  return "ok";
}

const formatarMl = (valor) => `${Number(valor).toLocaleString("pt-BR")} ml`;

// Item 9: volume aberto por produto (BEBIDA_FRACIONADA). Uma só consulta (GET /unidadesBebidas/status/ABERTO,
// estoque_ver) somando mlAtual das garrafas ABERTO por produto. O saldo do produto (qtdUnidade) já é o número
// de garrafas fechadas: o back baixa 1 unidade ao abrir uma garrafa. Retorna null se não puder consultar.
async function carregarVolumesAbertos() {
  if (!temPermissao("estoque_ver")) return null;
  try {
    const token = localStorage.getItem("tokenAdega");
    const resposta = await api.get("/unidadesBebidas/status/ABERTO", {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!Array.isArray(resposta.data)) return null;
    const porProduto = {};
    for (const garrafa of resposta.data) {
      const id = garrafa.produto?.idProduto;
      if (id == null) continue;
      const atual = porProduto[id] ?? { ml: 0, garrafas: 0 };
      atual.ml += Math.max(0, Number(garrafa.mlAtual ?? 0));
      atual.garrafas += 1;
      porProduto[id] = atual;
    }
    return porProduto;
  } catch (error) {
    console.error("Não foi possível carregar o volume das garrafas abertas.", error);
    return null;
  }
}

function mensagemDoErro(error, padrao) {
  const status = error.response?.status;
  const detalhe = error.response?.data?.message;
  if (detalhe) return detalhe;
  if (status === 403) return "Você não tem permissão para esta ação.";
  if (status === 404) return "Produto não encontrado.";
  return padrao;
}

function ProductsPage() {
  const [produtos, setProdutos] = useState([]);
  const [mensagem, setMensagem] = useState("");
  const [tipoMensagem, setTipoMensagem] = useState("sucesso");
  const [erroCarregar, setErroCarregar] = useState(false);
  const [textoBusca, setTextoBusca] = useState("");
  const [filtroCategoria, setFiltroCategoria] = useState("");
  const [filtroEstoque, setFiltroEstoque] = useState("");
  const [historicoDe, setHistoricoDe] = useState(null);
  const [composicaoDe, setComposicaoDe] = useState(null);
  // D-N: o back oculta inativos por padrão; "Mostrar inativos" pede incluirInativos=true.
  const [mostrarInativos, setMostrarInativos] = useState(false);
  // { [idProduto]: { ml, garrafas } } ou null (sem estoque_ver ou falha): aí fica só o saldo.
  const [volumesAbertos, setVolumesAbertos] = useState(null);

  const podeCriar = temPermissao("produtos_criar");
  const podeExcluir = temPermissao("produtos_excluir");
  const podeVerPrecos = temPermissao("produtos_preco");
  const podeDarEntrada = temPermissao("estoque_entrada");
  const podeVerMovimentos = temPermissao("estoque_historico");
  const navigate = useNavigate();

  // Repor estoque e nota fiscal só oferecem ativos, mesmo com "Mostrar inativos" ligado.
  const produtosAtivos = produtos.filter((p) => !inativo(p));

  // Mensagens padronizadas: sucesso (verde), erro (vermelho), info (cinza). Somem sozinhas,
  // menos "info" (ex.: lendo a nota), que é trocada pela mensagem seguinte.
  function avisar(texto, tipo = "sucesso") {
    setMensagem(texto);
    setTipoMensagem(tipo);
  }

  useEffect(() => {
    if (!mensagem || tipoMensagem === "info") return undefined;
    const timer = setTimeout(() => setMensagem(""), 4000);
    return () => clearTimeout(timer);
  }, [mensagem, tipoMensagem]);

  const [modalEditar, setModalEditar] = useState(false);
  const [modalAdicionar, setModalAdicionar] = useState(false);
  const [modalAdicionarEstoque, setModalAdicionarEstoque] = useState(false);
  const [modalExcluir, setModalExcluir] = useState(false);
  const [confirmarSaidaProduto, setConfirmarSaidaProduto] = useState(false);
  const [modalProdutoOrigem, setModalProdutoOrigem] = useState(null);

  const [modalNotaFiscal, setModalNotaFiscal] = useState(false);
  const [arquivoNotaFiscal, setArquivoNotaFiscal] = useState(null);
  const [arrastandoArquivo, setArrastandoArquivo] = useState(false);
  const [textoNotaFiscal, setTextoNotaFiscal] = useState("");
  const [carregandoNotaFiscal, setCarregandoNotaFiscal] = useState(false);
  const [itensNotaFiscal, setItensNotaFiscal] = useState([]);

  const [confirmarSaidaNF, setConfirmarSaidaNF] = useState(false);
  const [paginaAtual, setPaginaAtual] = useState(1);

  const produtosPorPagina = 5;

  const [produtoParaExcluir, setProdutoParaExcluir] = useState(null);

  const [formEditar, setFormEditar] = useState({
    nome: "",
    preco: "",
    embalagem: "",
    volumeMl: "",
    qtdMinima: "",
    qtdUnidade: "",
    categoria: "",
    imagem: "",
    idProduto: "",
  });

  const [formAdicionar, setFormAdicionar] = useState({
    nome: "",
    preco: "",
    embalagem: "",
    volumeMl: "",
    qtdMinima: "",
    qtdUnidade: "",
    categoria: "",
    imagem: "",
  });

  const [formAdicionarEstoque, setFormAdicionarEstoque] = useState({
    idProduto: "",
    quantidade: "",
    motivo: "",
  });

  async function carregarProdutos(incluirInativos) {
    const token = localStorage.getItem("tokenAdega");
    carregarVolumesAbertos().then(setVolumesAbertos);

    try {
      const resposta = await api.get("/produtos", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        params: incluirInativos ? { incluirInativos: true } : undefined,
      });
      setProdutos(resposta.data);
      setErroCarregar(false);
    } catch (error) {
      if (error.response) {
        console.log("STATUS PRODUTOS:", error.response.status);
        console.log("ERRO BACKEND PRODUTOS:", textoDoErro(error.response.data));
      }
      console.error("Erro de conexão com o servidor.", error);
      setErroCarregar(true);
    }
  }

  useEffect(() => {
    carregarProdutos(false);
  }, []);

  // GET /produtos não usa cursor: trocar o filtro só recarrega a lista (e volta para a página 1).
  function alternarInativos(marcado) {
    setMostrarInativos(marcado);
    setPaginaAtual(1);
    carregarProdutos(marcado);
  }

  // D-N: reativa pelo PUT com ativo=true (produtos_criar). Reenvia os dados atuais (o PUT exige todos);
  // o preço é o mesmo, então não pede produtos_preco. Sem "imagem" no corpo = mantém a imagem.
  async function reativar(produto) {
    const token = localStorage.getItem("tokenAdega");
    try {
      await api.put(
        `/produtos/${produto.idProduto}`,
        {
          nome: produto.nome,
          preco: Number(produto.preco ?? 0),
          embalagem: produto.embalagem || "ND",
          volumeMl: Number(produto.volumeMl ?? 0),
          qtdMinima: Number(produto.qtdMinimo ?? 0),
          qtdUnidade: Number(produto.qtdUnidade ?? 0),
          categoria: categoriaDe(produto),
          ativo: true,
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      avisar(`"${produto.nome}" foi reativado e volta ao PDV.`);
      carregarProdutos(mostrarInativos);
    } catch (error) {
      console.error(error);
      avisar(mensagemDoErro(error, "Não foi possível reativar o produto."), "erro");
    }
  }

  async function abrirModalEditar(idProduto) {
    const produto = produtos.find((p) => p.idProduto === idProduto);

    if (produto) {
      setFormEditar({
        nome: produto.nome || "",
        preco: produto.preco || "",
        embalagem: produto.embalagem || "ND",
        volumeMl: produto.volumeMl || "",
        qtdMinima: produto.qtdMinimo ?? "",
        qtdUnidade: produto.qtdUnidade || "",
        categoria: produto.categoria?.categoria || produto.categoria || "",
        imagem: produto.imagem || "",
        idProduto: idProduto,
      });
      setModalEditar(true);
    }
  }

  async function salvar() {
    const token = localStorage.getItem("tokenAdega");
    const erroImagem = erroUrlImagem(formEditar.imagem);
    if (erroImagem) {
      avisar(erroImagem, "erro");
      return;
    }

    const produto = {
      nome: formEditar.nome,
      preco: Number(formEditar.preco),
      embalagem: formEditar.embalagem,
      volumeMl: Number(formEditar.volumeMl),
      qtdMinima: Number(formEditar.qtdMinima),
      qtdUnidade: Number(formEditar.qtdUnidade),
      categoria: formEditar.categoria,
      // D-O: vazio remove a imagem.
      imagem: String(formEditar.imagem ?? "").trim(),
    };

    try {
      await api.put(`/produtos/${formEditar.idProduto}`, produto, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      setModalEditar(false);
      avisar("Produto atualizado.");
      carregarProdutos(mostrarInativos);

      setFormEditar({
        nome: "",
        preco: "",
        embalagem: "",
        volumeMl: "",
        qtdMinima: "",
        qtdUnidade: "",
        categoria: "",
        idProduto: "",
      });
    } catch (error) {
      console.error(error);
      avisar(mensagemDoErro(error, "Não foi possível salvar o produto."), "erro");
    }
  }

  function abrirModalExcluir(produto) {
    setProdutoParaExcluir(produto);
    setModalExcluir(true);
  }

  async function excluir() {
    if (!produtoParaExcluir) return;

    const token = localStorage.getItem("tokenAdega");
    const id = produtoParaExcluir.idProduto;

    try {
      await api.delete(`/produtos/${id}`, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      avisar("Produto excluído. Vendas antigas e históricos foram mantidos. Para reativar, use \"Mostrar inativos\".");
      setModalExcluir(false);
      setProdutoParaExcluir(null);
      carregarProdutos(mostrarInativos);
    } catch (error) {
      console.error(error);
      avisar(mensagemDoErro(error, "Não foi possível excluir o produto."), "erro");
    }
  }

  async function adicionar() {
    const token = localStorage.getItem("tokenAdega");

    console.log("TOKEN:", token);

    if (!token) {
      avisar("Sua sessão expirou. Entre novamente.", "erro");
      return;
    }

    const erroImagem = erroUrlImagem(formAdicionar.imagem);
    if (erroImagem) {
      avisar(erroImagem, "erro");
      return;
    }

    const produto = {
      nome: formAdicionar.nome,
      preco: Number(formAdicionar.preco),
      embalagem: formAdicionar.embalagem,
      volumeMl: Number(formAdicionar.volumeMl),
      qtdMinima: Number(formAdicionar.qtdMinima),
      qtdUnidade: Number(formAdicionar.qtdUnidade || 0),
      categoria: formAdicionar.categoria,
      imagem: String(formAdicionar.imagem ?? "").trim(),
    };

    console.log("PRODUTO ENVIADO:", produto);

    try {
      const resposta = await api.post("/produtos", produto, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      // Combo novo (D-P): abre a composição em seguida, já em edição (sem componentes a venda não baixa nada).
      const novoCombo = produto.categoria === "COMBO" && resposta.data?.idProduto != null;
      avisar(
        novoCombo
          ? "Combo cadastrado. Monte a composição para a venda baixar os componentes do estoque."
          : produto.qtdUnidade > 0
            ? "Produto cadastrado. O saldo inicial foi registrado no histórico de estoque."
            : "Produto cadastrado."
      );
      setModalAdicionar(false);
      carregarProdutos(mostrarInativos);
      if (novoCombo) setComposicaoDe({ ...resposta.data, iniciarEdicao: true });
    } catch (error) {
      if (error.response) {
        console.log("ERRO BACKEND:", textoDoErro(error.response.data));
      }
      console.error(error);
      avisar(mensagemDoErro(error, "Não foi possível cadastrar o produto."), "erro");
    }
  }

  async function salvarAdicaoEstoque() {
    const token = localStorage.getItem("tokenAdega");

    if (!formAdicionarEstoque.idProduto || !formAdicionarEstoque.quantidade) {
      avisar("Escolha o produto e a quantidade para repor o estoque.", "erro");
      return;
    }

    const qtdAdicionada = Number(formAdicionarEstoque.quantidade);

    if (!Number.isInteger(qtdAdicionada) || qtdAdicionada <= 0) {
      avisar("A quantidade deve ser um número inteiro maior que zero.", "erro");
      return;
    }

    // D-R: a entrada vai para o histórico de estoque (ENTRADA) com o usuário; motivo opcional (≤ 255).
    const motivoEntrada = formAdicionarEstoque.motivo.trim();
    const corpoEntrada = { quantidade: qtdAdicionada };
    if (motivoEntrada) corpoEntrada.motivo = motivoEntrada;

    try {
      await api.patch(
        `/produtos/${formAdicionarEstoque.idProduto}/entrada`,
        corpoEntrada,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      setModalAdicionarEstoque(false);
      avisar("Estoque reposto. A entrada foi registrada no histórico de estoque.");
      setFormAdicionarEstoque({ idProduto: "", quantidade: "", motivo: "" });

      carregarProdutos(mostrarInativos);

      setFormEditar({
        nome: "",
        preco: "",
        embalagem: "",
        volumeMl: "",
        qtdMinima: "",
        qtdUnidade: "",
        categoria: "",
        idProduto: "",
      });
    } catch (error) {
      console.error(error);
      avisar(
        error.response?.status === 403 && !error.response?.data?.message
          ? "Você não tem permissão para dar entrada no estoque."
          : mensagemDoErro(error, "Não foi possível repor o estoque."),
        "erro"
      );
    }
  }

  function selecionarArquivoNotaFiscal(arquivo) {
    if (!arquivo) return;

    const tipoAceito =
      arquivo.type === "application/pdf" ||
      arquivo.type.startsWith("image/") ||
      /\.(pdf|png|jpe?g|gif|webp|bmp)$/i.test(arquivo.name);

    if (tipoAceito) {
      setArquivoNotaFiscal(arquivo);
      setMensagem("");
    }
  }

  function receberArquivoNotaFiscal(event) {
    event.preventDefault();
    setArrastandoArquivo(false);
    selecionarArquivoNotaFiscal(event.dataTransfer.files?.[0]);
  }

  async function lerNotaFiscal() {
    if (!arquivoNotaFiscal) {
      avisar("Selecione uma imagem ou PDF da nota fiscal.", "erro");
      return;
    }

    const token = localStorage.getItem("tokenAdega");

    const formData = new FormData();
    formData.append("arquivo", arquivoNotaFiscal);

    try {
      setCarregandoNotaFiscal(true);
      avisar("Lendo a nota fiscal…", "info");

      // O Axios define o Content-Type multipart (com boundary) automaticamente para FormData
      const resposta = await api.post("/notas-fiscais/ocr", formData, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        timeout: API_TIMEOUT_UPLOAD_MS,
      });

      const dados = resposta.data;

      setTextoNotaFiscal(dados.textoExtraido);
      identificarProdutosNaNota(dados.textoExtraido);

      avisar("Nota fiscal lida.");
    } catch (error) {
      console.error(error);
      avisar("Não foi possível ler a nota fiscal.", "erro");
    } finally {
      setCarregandoNotaFiscal(false);
    }
  }

  function normalizarTexto(texto) {
    return String(texto || "")
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9\s]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  }

  function removerPalavrasGenericas(texto) {
    const palavrasGenericas = [
      "cerveja",
      "refrigerante",
      "vodka",
      "whisky",
      "energetico",
      "bebida",
      "lata",
      "garrafa",
      "long",
      "neck",
      "ml",
      "l",
      "un",
      "unidade",
      "quantidade",
    ];

    return normalizarTexto(texto)
      .split(" ")
      .filter((palavra) => !palavrasGenericas.includes(palavra))
      .join(" ");
  }

  function extrairQuantidade(linhas, indexProduto) {
    const linhaAtual = linhas[indexProduto] || "";
    const proximaLinha = linhas[indexProduto + 1] || "";

    const matchQuantidadeProxima = proximaLinha.match(/quantidade\s*[:-]?\s*(\d+)/i);

    if (matchQuantidadeProxima) {
      return Number(matchQuantidadeProxima[1]);
    }

    const numerosLinhaAtual = linhaAtual.match(/\d+/g);

    if (numerosLinhaAtual && numerosLinhaAtual.length > 0) {
      return Number(numerosLinhaAtual[numerosLinhaAtual.length - 1]);
    }

    return 1;
  }

  function identificarProdutosNaNota(texto) {
    const linhas = texto
      .split("\n")
      .map((linha) => linha.trim())
      .filter((linha) => linha.length > 0);

    const encontrados = [];

    produtosAtivos.forEach((produto) => {
      const nomeProdutoSemGenericos = removerPalavrasGenericas(produto.nome);

      const indexProduto = linhas.findIndex((linha) => {
        const linhaSemGenericos = removerPalavrasGenericas(linha);

        if (!linhaSemGenericos || !nomeProdutoSemGenericos) return false;

        const palavrasProduto = nomeProdutoSemGenericos.split(" ");

        return palavrasProduto.some((palavra) =>
          linhaSemGenericos.includes(palavra)
        );
      });

      if (indexProduto !== -1) {
        const quantidade = extrairQuantidade(linhas, indexProduto);

        encontrados.push({
          idProduto: produto.idProduto,
          nome: produto.nome,
          quantidade,
          estoqueAtual: produto.qtdUnidade,
          novoEstoque: produto.qtdUnidade + quantidade,
        });
      }
    });

    console.log("ENCONTRADOS:", encontrados);
    setItensNotaFiscal(encontrados);

    if (encontrados.length === 0) {
      avisar("Nenhum produto cadastrado foi encontrado na nota fiscal.", "erro");
    }
  }

  async function confirmarEntradaNotaFiscal() {
    const token = localStorage.getItem("tokenAdega");

    if (itensNotaFiscal.length === 0) {
      avisar("Nenhum produto cadastrado foi encontrado na nota fiscal.", "erro");
      return;
    }

    // Cada item é uma entrada separada (ENTRADA no histórico, motivo "Entrada por nota fiscal").
    // Se um falhar, os anteriores já entraram: a mensagem diz quantos e qual parou.
    let lancados = 0;
    try {
      for (const item of itensNotaFiscal) {
        try {
          await api.patch(
            `/produtos/${item.idProduto}/entrada`,
            { quantidade: Number(item.quantidade), motivo: "Entrada por nota fiscal" },
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
            }
          );
        } catch (erro) {
          throw new Error(
            `Não foi possível dar entrada em "${item.nome}": ${mensagemDoErro(erro, "erro no servidor")}`,
            { cause: erro }
          );
        }
        lancados += 1;
      }

      avisar("Estoque atualizado pela nota fiscal.");

      setModalNotaFiscal(false);
      setArquivoNotaFiscal(null);
      setTextoNotaFiscal("");
      setItensNotaFiscal([]);

      carregarProdutos(mostrarInativos);
    } catch (error) {
      console.error(error);
      avisar(
        `${error.message}${lancados > 0 ? ` (${lancados} ${lancados === 1 ? "item anterior já entrou" : "itens anteriores já entraram"} no estoque.)` : ""}`,
        "erro"
      );
      if (lancados > 0) carregarProdutos(mostrarInativos);
    }

  }

  // Busca (nome ou código), categoria e situação do estoque. Inativos só vêm do back com "Mostrar inativos".
  const termoBusca = textoBusca.trim().toLowerCase();
  const produtosFiltrados = produtos.filter((produto) => {
    if (termoBusca && !(
      String(produto.nome ?? "").toLowerCase().includes(termoBusca) ||
      String(produto.idProduto) === termoBusca.replace("#", "")
    )) return false;
    if (filtroCategoria && categoriaDe(produto) !== filtroCategoria) return false;
    if (filtroEstoque === "SEM_ESTOQUE" && saldoDe(produto) > 0) return false;
    if (filtroEstoque === "ABAIXO_MINIMO" && situacaoEstoque(produto) === "ok") return false;
    return true;
  });
  const categoriasPresentes = [...new Set([...Object.keys(CATEGORIAS), ...produtos.map(categoriaDe)])]
    .filter(Boolean);
  const filtrosAtivos = Boolean(termoBusca || filtroCategoria || filtroEstoque);

  const totalPaginas = Math.ceil(produtosFiltrados.length / produtosPorPagina);
  // Página válida mesmo quando a lista encolhe (filtro, exclusão).
  const paginaVisivel = Math.min(paginaAtual, Math.max(totalPaginas, 1));

  function mudarFiltro(atualizar) {
    return (valor) => {
      atualizar(valor);
      setPaginaAtual(1);
    };
  }

  const indiceInicial = (paginaVisivel - 1) * produtosPorPagina;
  const indiceFinal = indiceInicial + produtosPorPagina;

  const produtosPaginados = produtosFiltrados.slice(indiceInicial, indiceFinal);

  return (
    <div className="produtos-container">
      <div className="section-produto">
        <h1 className="titulo">Produtos</h1>
        <p className="paragrafo">Gerencie os produtos, estoques da sua adega.</p>
      </div>
      

      <div className="top-bar">
        <Buscar placeholder="Buscar por nome ou código..." onSearch={mudarFiltro(setTextoBusca)} />

        <div className="top-bar-buttons">
          {podeDarEntrada && (
            <button
              className="btn-add-nf"
              onClick={() => setModalNotaFiscal(true)}
            >
              <FileText size={16} aria-hidden="true" />
              Ler nota fiscal
            </button>
          )}

          {podeDarEntrada && (
            <button
              className="btn-add-estoque"
              onClick={() => setModalAdicionarEstoque(true)}
            >
              <img className="icon-repor-estoque" src={iconCaixaEstoque} alt="" />
              Repor estoque
            </button>
          )}

          {podeCriar && (
            <button
              className="btn-adicionar"
              onClick={() => setModalAdicionar(true)}
            >
              + Cadastrar produto
            </button>
          )}
        </div>
      </div>

      <div className="filtros-produtos">
        <label>
          <span>Categoria</span>
          <select value={filtroCategoria} onChange={(e) => mudarFiltro(setFiltroCategoria)(e.target.value)}>
            <option value="">Todas as categorias</option>
            {categoriasPresentes.map((codigo) => (
              <option key={codigo} value={codigo}>{rotuloCategoria(codigo)}</option>
            ))}
          </select>
        </label>
        <label>
          <span>Estoque</span>
          <select value={filtroEstoque} onChange={(e) => mudarFiltro(setFiltroEstoque)(e.target.value)}>
            {Object.entries(FILTROS_ESTOQUE).map(([codigo, rotulo]) => (
              <option key={codigo} value={codigo}>{rotulo}</option>
            ))}
          </select>
        </label>
        <label className="filtro-inativos">
          <input
            type="checkbox"
            checked={mostrarInativos}
            onChange={(e) => alternarInativos(e.target.checked)}
          />
          <span>Mostrar inativos</span>
        </label>
        <span className="filtros-produtos-contagem" role="status">
          {produtosFiltrados.length} {produtosFiltrados.length === 1 ? "produto" : "produtos"}
        </span>
      </div>

      <table>
        <thead>
          <tr>
            <th>Produto</th>
            <th>Categoria</th>
            <th className="col-num">Estoque</th>
            <th className="col-num">Mínimo</th>
            <th className="col-num">Preço de custo</th>
            <th className="col-num">Preço de venda</th>
            <th>Ações</th>
          </tr>
        </thead>

        <tbody>
          {erroCarregar ? (
            <tr>
              <td colSpan="7">
                <section className="estado-erro-produtos" role="alert">
                  <div className="estado-erro-produtos-icone">
                    <img src={iconCaixa} alt="" />
                  </div>
                  <h2>Erro ao carregar produtos</h2>
                  <p>Não foi possível carregar os produtos agora. Tente novamente em instantes.</p>
                </section>
              </td>
            </tr>
          ) : produtosFiltrados.length === 0 ? (
            <tr>
              <td colSpan="7" className="produtos-vazio">
                {filtrosAtivos ? "Nenhum produto encontrado com esses filtros." : "Nenhum produto cadastrado."}
              </td>
            </tr>
          ) : (
            produtosPaginados.map((item) => {
              const situacao = situacaoEstoque(item);
              const aberto = volumesAbertos?.[item.idProduto];
              return (
                <tr key={item.idProduto} className={inativo(item) ? "produto-inativo" : undefined}>
                  <td>
                    <div className="produto-nome">
                      <MiniaturaProduto key={item.imagem || "sem-imagem"} url={item.imagem} />
                      <span>{item.nome}</span>
                      {inativo(item) && <span className="selo-inativo">Inativo</span>}
                    </div>
                  </td>
                  <td>{rotuloCategoria(categoriaDe(item))}</td>
                  <td className="col-num">
                    <span
                      className={`saldo-estoque saldo-${situacao}`}
                      title={situacao === "zerado" ? "Sem estoque" : situacao === "baixo" ? "No mínimo ou abaixo" : undefined}
                    >
                      {saldoDe(item)}
                    </span>
                    {categoriaDe(item) === "BEBIDA_FRACIONADA" && volumesAbertos && (
                      <span className="saldo-fracionado">
                        {saldoDe(item) === 1 ? "garrafa fechada" : "garrafas fechadas"}
                        <br />
                        {aberto
                          ? `+ ${formatarMl(aberto.ml)} aberto${aberto.garrafas > 1 ? ` (${aberto.garrafas} garrafas)` : ""}`
                          : "nenhuma aberta"}
                      </span>
                    )}
                  </td>
                  <td className="col-num">{minimoDe(item) ?? "—"}</td>
                  <td className="col-num">R$ {Number(item.custoUnitario || 0).toFixed(2)}</td>
                  <td className="col-num">R$ {Number(item.preco || 0).toFixed(2)}</td>
                  <td>
                    <div className="acoes-produto">
                      {podeCriar && (
                        <button type="button" className="btn-acao" onClick={() => abrirModalEditar(item.idProduto)}>
                          <Pencil size={14} aria-hidden="true" /> Editar
                        </button>
                      )}
                      {podeVerPrecos && (
                        <button type="button" className="btn-acao" onClick={() => setHistoricoDe(item)}>
                          <History size={14} aria-hidden="true" /> Histórico de preços
                        </button>
                      )}
                      {podeVerMovimentos && (
                        <button
                          type="button"
                          className="btn-acao"
                          onClick={() => navigate(`/historico-estoque?idProduto=${item.idProduto}`)}
                        >
                          <ArrowLeftRight size={14} aria-hidden="true" /> Movimentações
                        </button>
                      )}
                      {categoriaDe(item) === "COMBO" && (
                        <button type="button" className="btn-acao" onClick={() => setComposicaoDe(item)}>
                          <Layers size={14} aria-hidden="true" /> Composição
                        </button>
                      )}
                      {podeCriar && inativo(item) && (
                        <button type="button" className="btn-acao btn-acao-reativar" onClick={() => reativar(item)}>
                          <RotateCcw size={14} aria-hidden="true" /> Reativar
                        </button>
                      )}
                      {podeExcluir && !inativo(item) && (
                        <button type="button" className="btn-acao btn-acao-perigo" onClick={() => abrirModalExcluir(item)}>
                          <Trash2 size={14} aria-hidden="true" /> Excluir
                        </button>
                      )}
                      {!podeCriar && !podeVerPrecos && !podeExcluir && !podeVerMovimentos && categoriaDe(item) !== "COMBO" && (
                        <span className="acoes-vazio">—</span>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>

      {totalPaginas > 1 && (
        <div className="paginacao-produtos">
          <button
            disabled={paginaVisivel === 1}
            onClick={() => setPaginaAtual(paginaVisivel - 1)}
          >
            Anterior
          </button>

          {Array.from({ length: totalPaginas }, (_, index) => (
            <button
              key={index + 1}
              className={paginaVisivel === index + 1 ? "pagina-ativa" : ""}
              onClick={() => setPaginaAtual(index + 1)}
            >
              {index + 1}
            </button>
          ))}

          <button
            disabled={paginaVisivel === totalPaginas}
            onClick={() => setPaginaAtual(paginaVisivel + 1)}
          >
            Próxima
          </button>
        </div>
      )}

      {mensagem && (
        <div className={`mensagem mensagem-${tipoMensagem}`} role={tipoMensagem === "erro" ? "alert" : "status"}>
          {mensagem}
        </div>
      )}

      {composicaoDe && (
        <ComposicaoCombo
          combo={composicaoDe}
          produtos={produtos}
          podeEditar={podeCriar}
          iniciarEdicao={Boolean(composicaoDe.iniciarEdicao)}
          onFechar={() => setComposicaoDe(null)}
        />
      )}
      {historicoDe && (
        <HistoricoPrecoProduto produto={historicoDe} onFechar={() => setHistoricoDe(null)} />
      )}

      {/* MODAL LER NOTA FISCAL */}
      {modalNotaFiscal &&
        createPortal(
          <div
            className="modal-fundo"
            onClick={() => {
              if (textoNotaFiscal || itensNotaFiscal.length > 0) {
                setConfirmarSaidaNF(true);
              } else {
                setModalNotaFiscal(false);
              }
            }}
          >
            <div
              className="modal-caixa modal-caixa-nf"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="nota-fiscal-cabecalho">
                <div className="nota-fiscal-cabecalho-icone">
                  <FileText size={26} aria-hidden="true" />
                </div>
                <div className="nota-fiscal-cabecalho-texto">
                  <h2>Ler Nota Fiscal</h2>
                  <p>Selecione ou arraste o arquivo da nota fiscal para leitura e cadastro dos produtos.</p>
                </div>
                <button
                  type="button"
                  className="nota-fiscal-fechar"
                  aria-label="Fechar leitura da nota fiscal"
                  onClick={() => {
                    if (textoNotaFiscal || itensNotaFiscal.length > 0) {
                      setConfirmarSaidaNF(true);
                    } else {
                      setModalNotaFiscal(false);
                      setArquivoNotaFiscal(null);
                      setTextoNotaFiscal("");
                      setItensNotaFiscal([]);
                    }
                  }}
                >
                  <X size={18} aria-hidden="true" />
                </button>
              </div>

              <div
                className={`nota-fiscal-dropzone${arrastandoArquivo ? " nota-fiscal-dropzone-ativa" : ""}`}
                onDragEnter={(event) => {
                  event.preventDefault();
                  setArrastandoArquivo(true);
                }}
                onDragOver={(event) => {
                  event.preventDefault();
                  setArrastandoArquivo(true);
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget)) {
                    setArrastandoArquivo(false);
                  }
                }}
                onDrop={receberArquivoNotaFiscal}
              >
                <input
                  id="arquivo-nota-fiscal"
                  type="file"
                  className="nota-fiscal-input-arquivo"
                  accept="image/*,.pdf"
                  onChange={(event) => {
                    selecionarArquivoNotaFiscal(event.target.files?.[0]);
                    event.target.value = "";
                  }}
                />
                <label htmlFor="arquivo-nota-fiscal" className="nota-fiscal-dropzone-conteudo">
                  <span className="nota-fiscal-dropzone-icone">
                    <FileText size={38} aria-hidden="true" />
                    <Upload size={20} aria-hidden="true" />
                  </span>
                  <span className="nota-fiscal-dropzone-titulo">
                    Arraste e solte o arquivo da nota fiscal <strong>aqui</strong>
                  </span>
                  <span className="nota-fiscal-dropzone-ajuda">
                    ou <strong>clique para selecionar</strong> o arquivo
                  </span>
                  {arquivoNotaFiscal && (
                    <span className="nota-fiscal-arquivo-selecionado">
                      {arquivoNotaFiscal.name}
                    </span>
                  )}
                </label>
              </div>

              <p className="nota-fiscal-formatos">Formatos aceitos: PDF, JPG, PNG e outras imagens</p>

              {textoNotaFiscal && (
                <div className="form-group">
                  <label>Texto extraído:</label>
                  <textarea
                    value={textoNotaFiscal}
                    readOnly
                    rows={10}
                    style={{
                      width: "100%",
                      resize: "vertical",
                      padding: "10px",
                      borderRadius: "8px",
                    }}
                  />

                  {itensNotaFiscal.length > 0 && (
                    <div className="form-group">
                      <label>Produtos encontrados:</label>

                      <table>
                        <thead>
                          <tr>
                            <th>Produto</th>
                            <th>Qtd NF</th>
                            <th>Estoque atual</th>
                            <th>Novo estoque</th>
                          </tr>
                        </thead>

                        <tbody>
                          {itensNotaFiscal.map((item) => (
                            <tr key={item.idProduto}>
                              <td>{item.nome}</td>
                              <td>{item.quantidade}</td>
                              <td>{item.estoqueAtual}</td>
                              <td>{item.novoEstoque}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              <div className="modal-botoes">
                <button
                  onClick={() => {
                    if (textoNotaFiscal || itensNotaFiscal.length > 0) {
                      setConfirmarSaidaNF(true);
                    } else {
                      setModalNotaFiscal(false);
                      setArquivoNotaFiscal(null);
                      setTextoNotaFiscal("");
                      setItensNotaFiscal([]);
                    }
                  }}
                >
                  Fechar
                </button>

                <button
                  className="btn-salvar"
                  onClick={lerNotaFiscal}
                  disabled={carregandoNotaFiscal}
                >
                  <FileText size={16} aria-hidden="true" />
                  {carregandoNotaFiscal ? "Lendo..." : "Ler NF"}
                </button>

                {itensNotaFiscal.length > 0 && (
                  <button
                    className="btn-salvar"
                    onClick={confirmarEntradaNotaFiscal}
                  >
                    Confirmar entrada no estoque
                  </button>
                )}
              </div>

              {confirmarSaidaNF && (
                <div className="confirmacao-saida-nf">
                  <div
                    className="confirmacao-caixa"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <h3>Tem certeza que deseja sair sem finalizar?</h3>

                    <div className="confirmacao-botoes">
                      <button
                        className="btn-sim-sair"
                        onClick={() => {
                          setModalNotaFiscal(false);
                          setConfirmarSaidaNF(false);
                          setArquivoNotaFiscal(null);
                          setTextoNotaFiscal("");
                          setItensNotaFiscal([]);
                        }}
                      >
                        Sim
                      </button>

                      <button
                        className="btn-nao-sair"
                        onClick={() => setConfirmarSaidaNF(false)}
                      >
                        Não
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* MODAL EDITAR */}

      {modalEditar &&
        createPortal(
          <div
            className="modal-fundo"
            onClick={() => {
              setModalProdutoOrigem("editar");
              setConfirmarSaidaProduto(true);
            }}
          >
            <div
              className="modal-caixa modal-caixa-scroll"
              onClick={(e) => e.stopPropagation()}
            >
              <h3>Editar Produto</h3>

              <div className="form-group">
                <label>Nome:</label>
                <input
                  value={formEditar.nome}
                  onChange={(e) =>
                    setFormEditar({ ...formEditar, nome: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label>Preço:</label>
                <input
                  type="number"
                  value={formEditar.preco}
                  disabled={!temPermissao("produtos_preco")}
                  title={temPermissao("produtos_preco") ? undefined : "Você não tem permissão para alterar preços"}
                  onChange={(e) =>
                    setFormEditar({ ...formEditar, preco: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label>Embalagem:</label>
                <select
                  value={formEditar.embalagem}
                  onChange={(e) =>
                    setFormEditar({ ...formEditar, embalagem: e.target.value })
                  }
                >
                  <option value="ND" disabled>
                    Selecione uma Embalagem
                  </option>
                  <option value="GARRAFA">Garrafa</option>
                  <option value="LATA">Lata</option>
                </select>
              </div>

              <div className="form-group">
                <label>Volume (ml):</label>
                <input
                  type="number"
                  value={formEditar.volumeMl}
                  onChange={(e) =>
                    setFormEditar({ ...formEditar, volumeMl: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label>Qtd mínima:</label>
                <input
                  type="number"
                  value={formEditar.qtdMinima}
                  onChange={(e) =>
                    setFormEditar({ ...formEditar, qtdMinima: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label>Qtd unidade:</label>
                <input
                  type="number"
                  value={formEditar.qtdUnidade}
                  onChange={(e) =>
                    setFormEditar({
                      ...formEditar,
                      qtdUnidade: e.target.value,
                    })
                  }
                />
              </div>

              <div className="form-group">
                <label>Imagem (URL):</label>
                <input
                  type="url"
                  inputMode="url"
                  maxLength={TAMANHO_MAX_IMAGEM}
                  placeholder="https://... (opcional)"
                  value={formEditar.imagem ?? ""}
                  onChange={(e) =>
                    setFormEditar({ ...formEditar, imagem: e.target.value })
                  }
                />
                {erroUrlImagem(formEditar.imagem) ? (
                  <small className="campo-erro">{erroUrlImagem(formEditar.imagem)}</small>
                ) : (
                  <small className="campo-dica">Deixe vazio para ficar sem imagem.</small>
                )}
              </div>

              <div className="form-group">
                <label>Categoria:</label>
                <select
                  value={formEditar.categoria}
                  onChange={(e) =>
                    setFormEditar({ ...formEditar, categoria: e.target.value })
                  }
                >
                  <option value="" disabled>
                    Selecione uma Categoria
                  </option>
                  <option value="BEBIDA_UNIDADE">Bebida Unidade</option>
                  <option value="BEBIDA_FRACIONADA">Bebida Fracionada</option>
                  <option value="DIVERSOS">Diversos</option>
                  <option value="DRINK">Dose</option>
                  <option value="COMBO">Combo</option>
                </select>
              </div>

              <div className="modal-botoes">
                <button onClick={() => setModalEditar(false)}>Cancelar</button>
                <button className="btn-salvar" onClick={salvar}>
                  Salvar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL ADICIONAR NOVO PRODUTO */}
      {modalAdicionar &&
        createPortal(
          <div
            className="modal-fundo"
            onClick={() => {
              setModalProdutoOrigem("adicionar");
              setConfirmarSaidaProduto(true);
            }}
          >
            <div
              className="modal-caixa modal-caixa-scroll"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="modal-titulo-novo-produto">
                <img src={iconCaixa} alt="" />
                Novo Produto
              </h3>
              <p>Preencha as informações para cadastrar um novo produto no seu estoque</p>

              <div className="form-group">
                <label>Nome:</label>
                <input
                  value={formAdicionar.nome}
                  onChange={(e) =>
                    setFormAdicionar({ ...formAdicionar, nome: e.target.value })
                  }
                />
              </div>

              <div className="form-group">
                <label>Preço:</label>
                <input
                  type="number"
                  value={formAdicionar.preco}
                  onChange={(e) =>
                    setFormAdicionar({
                      ...formAdicionar,
                      preco: e.target.value,
                    })
                  }
                />
              </div>

              <div className="form-group">
                <label>Embalagem:</label>
                <select
                  value={formAdicionar.embalagem}
                  onChange={(e) =>
                    setFormAdicionar({
                      ...formAdicionar,
                      embalagem: e.target.value,
                    })
                  }
                >
                  <option value="ND" disabled>
                    Selecione uma Embalagem
                  </option>
                  <option value="GARRAFA">Garrafa</option>
                  <option value="LATA">Lata</option>
                  <option value="Pacote">Pacote</option>
                </select>
              </div>

              <div className="form-group">
                <label>Volume (ml):</label>
                <input
                  type="number"
                  value={formAdicionar.volumeMl}
                  onChange={(e) =>
                    setFormAdicionar({
                      ...formAdicionar,
                      volumeMl: e.target.value,
                    })
                  }
                />
              </div>

              <div className="form-group">
                <label>Qtd mínima:</label>
                <input
                  type="number"
                  value={formAdicionar.qtdMinima}
                  onChange={(e) =>
                    setFormAdicionar({
                      ...formAdicionar,
                      qtdMinima: e.target.value,
                    })
                  }
                />
              </div>

              <div className="form-group">
                <label>Qtd unidade:</label>
                <input
                  type="number"
                  value={formAdicionar.qtdUnidade}
                  onChange={(e) =>
                    setFormAdicionar({
                      ...formAdicionar,
                      qtdUnidade: e.target.value,
                    })
                  }
                />
              </div>

              <div className="form-group">
                <label>Imagem (URL):</label>
                <input
                  type="url"
                  inputMode="url"
                  maxLength={TAMANHO_MAX_IMAGEM}
                  placeholder="https://... (opcional)"
                  value={formAdicionar.imagem ?? ""}
                  onChange={(e) =>
                    setFormAdicionar({ ...formAdicionar, imagem: e.target.value })
                  }
                />
                {erroUrlImagem(formAdicionar.imagem) ? (
                  <small className="campo-erro">{erroUrlImagem(formAdicionar.imagem)}</small>
                ) : (
                  <small className="campo-dica">Deixe vazio para ficar sem imagem.</small>
                )}
              </div>

              <div className="form-group">
                <label>Categoria:</label>
                <select
                  value={formAdicionar.categoria}
                  onChange={(e) =>
                    setFormAdicionar({
                      ...formAdicionar,
                      categoria: e.target.value,
                    })
                  }
                >
                  <option value="" disabled>
                    Selecione uma Categoria
                  </option>
                  <option value="BEBIDA_UNIDADE">Bebida Unidade</option>
                  <option value="BEBIDA_FRACIONADA">Bebida Fracionada</option>
                  <option value="DIVERSOS">Diversos</option>
                  <option value="DRINK">Dose</option>
                  <option value="COMBO">Combo</option>
                </select>
              </div>

              <div className="modal-botoes">
                <button onClick={() => setModalAdicionar(false)}>
                  Cancelar
                </button>
                <button className="btn-salvar" onClick={adicionar}>
                  Adicionar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL ADICIONAR AO ESTOQUE */}
      {modalAdicionarEstoque &&
        createPortal(
          <div className="modal-fundo">
            <div className="modal-caixa modal-caixa-estoque">
              <h3 className="modal-caixa-titulo-estoque">
                <img src={iconCaixa} alt="" />
                Adicionar ao Estoque
              </h3>
              <p>Selecione o produto e informe a quantidade</p>

              <div className="form-group">
                <label>Nome <span>*</span></label>
                <select
                  value={formAdicionarEstoque.idProduto}
                  onChange={(e) =>
                    setFormAdicionarEstoque({
                      ...formAdicionarEstoque,
                      idProduto: e.target.value,
                    })
                  }
                >
                  <option value="">Selecione um produto...</option>
                  {produtosAtivos.map((p) => (
                    <option key={p.idProduto} value={p.idProduto}>
                      {p.nome}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label>Quantidade <span> *</span></label>
                <input
                  placeholder="Digite a quantidade"
                  type="number"
                  min="1"
                  value={formAdicionarEstoque.quantidade}
                  onChange={(e) =>
                    setFormAdicionarEstoque({
                      ...formAdicionarEstoque,
                      quantidade: e.target.value,
                    })
                  }
                  
                />
                
              </div>

              <div className="form-group">
                <label>Motivo (opcional)</label>
                <input
                  placeholder="Ex.: compra do fornecedor X"
                  maxLength={255}
                  value={formAdicionarEstoque.motivo}
                  onChange={(e) =>
                    setFormAdicionarEstoque({
                      ...formAdicionarEstoque,
                      motivo: e.target.value,
                    })
                  }
                />
                <small className="campo-dica">{formAdicionarEstoque.motivo.length}/255 · vai para o histórico de estoque</small>
              </div>

              <div className="modal-botoes">
                <button className="btn-cancelar"
                  onClick={() => {
                    setModalAdicionarEstoque(false);
                    setFormAdicionarEstoque({ idProduto: "", quantidade: "", motivo: "" });
                  }}
                >
                  Cancelar
                </button>
                <button className="btn-salvar" onClick={salvarAdicaoEstoque}>
                  Confirmar
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* MODAL EXCLUIR */}
      {modalExcluir &&
        createPortal(
          <div className="modal-fundo">
            <div className="modal-caixa">
              <h3>Excluir produto</h3>
              <p>
                Excluir o produto{" "}
                <strong>{produtoParaExcluir?.nome}</strong>?
              </p>
              <p className="aviso-exclusao">
                Ele sai da lista de produtos e do PDV. Vendas antigas, histórico de preços e movimentos de
                estoque são mantidos. Dá para reativar depois em "Mostrar inativos".
              </p>

              <div className="modal-botoes">
                <button
                  onClick={() => {
                    setModalExcluir(false);
                    setProdutoParaExcluir(null);
                  }}
                >
                  Cancelar
                </button>
                <button
                  className="btn-add-estoque"
                  style={{ backgroundColor: "#d9534f", color: "white" }}
                  onClick={excluir}
                >
                  Excluir produto
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {confirmarSaidaProduto &&
        createPortal(
          <div className="confirmacao-saida-nf">
            <div className="confirmacao-caixa">
              <h3>Tem certeza que deseja sair sem finalizar?</h3>

              <div className="confirmacao-botoes">
                <button
                  className="btn-sim-sair"
                  onClick={() => {
                    if (modalProdutoOrigem === "editar") {
                      setModalEditar(false);
                    }

                    if (modalProdutoOrigem === "adicionar") {
                      setModalAdicionar(false);
                    }

                    setConfirmarSaidaProduto(false);
                    setModalProdutoOrigem(null);
                  }}
                >
                  Sim
                </button>

                <button
                  className="btn-nao-sair"
                  onClick={() => {
                    setConfirmarSaidaProduto(false);
                    setModalProdutoOrigem(null);
                  }}
                >
                  Não
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}

export default ProductsPage;