import { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { GlassWater, Layers, Martini, Minus, Package, Plus, ShoppingCart, Trash2, User, Wine } from "lucide-react";
import iconMoney from "../assets/iconMoney.svg";
import "./Vendas.css";
import api, { textoDoErro } from "../services/api";
import { temPermissao } from "../utils/permissoes";
import { categoriaDe, rotuloCategoria } from "../utils/categorias";
import MiniaturaProduto from "../componentes/MiniaturaProduto";
import DetalheVenda from "../componentes/DetalheVenda";

// Promoções (D-Q): GET /promocoes/vigentes (produtos_ver) dá o preço que a venda vai cobrar agora (mesmo cálculo do
// back). O PDV só EXIBE: o corpo da venda não leva preço nem promoção; o back escolhe e aplica, e o total final é o
// devolvido pelo POST. Atualiza ao abrir, a cada minuto e depois de cada venda (ou erro 400).
const INTERVALO_PROMOCOES_MS = 60000

// D-N: a venda com produto excluído (ou combo/drink com item excluído, ou drink sem composição) volta 400, sem
// gravar nada. Lê o id do item do carrinho na mensagem do back para marcar a linha. Sem id, null (mostra só a mensagem).
function itemBloqueado(mensagem) {
  const texto = String(mensagem ?? "");
  const combo = texto.match(/Produto excluído no combo "(.*?)" \(id (\d+)\): o componente "(.*?)" \(id \d+\)/);
  if (combo) {
    return { idProduto: Number(combo[2]), aviso: `O componente "${combo[3]}" deste combo foi excluído. Remova o combo para finalizar.` };
  }
  const drink = texto.match(/Produto excluído no drink "(.*?)" \(id (\d+)\): o ingrediente "(.*?)" \(id \d+\)/);
  if (drink) {
    return { idProduto: Number(drink[2]), aviso: `O ingrediente "${drink[3]}" deste drink foi excluído. Remova o drink para finalizar.` };
  }
  const semComposicao = texto.match(/Drink sem composição cadastrada: "(.*?)" \(id (\d+)\)/);
  if (semComposicao) {
    return {
      idProduto: Number(semComposicao[2]),
      aviso: `O drink "${semComposicao[1]}" está sem composição. Remova-o do carrinho ou monte a composição.`,
    };
  }
  const produto = texto.match(/Produto excluído: "(.*?)" \(id (\d+)\)/);
  if (produto) {
    return { idProduto: Number(produto[2]), aviso: "Produto excluído do cadastro. Remova-o para finalizar." };
  }
  return null;
}

// Texto do erro devolvido pelo back (ex.: 400 "total da venda não pode ser zero"), em qualquer dos formatos usuais.
function mensagemDoBack(data) {
  if (typeof data === "string") return data.trim() || null;
  return data?.message ?? data?.mensagem ?? data?.erro ?? null;
}

// Código de cada forma de pagamento no backend (tabela dmsao_forma_pagamento).
const autenticacao = () => ({
  headers: { Authorization: `Bearer ${localStorage.getItem("tokenAdega")}` }
})

const horaDeAbertura = (iso) =>
  new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })

// Carrinho guardado na aba (sessionStorage): sobrevive à navegação; limpo ao finalizar e ao sair
// (limparSessao).
const CHAVE_CARRINHO = "pdvCarrinho"

function carrinhoSalvo() {
  try {
    const salvo = JSON.parse(sessionStorage.getItem(CHAVE_CARRINHO) ?? "[]")
    return Array.isArray(salvo) ? salvo : []
  } catch {
    return []
  }
}

// Busca sem diferenciar maiúsculas nem acentos.
const normalizar = (texto) =>
  String(texto ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim()

const ORDENACOES = {
  NOME_ASC: { rotulo: "Nome (A–Z)", comparar: (a, b) => a.nome.localeCompare(b.nome, "pt-BR") },
  NOME_DESC: { rotulo: "Nome (Z–A)", comparar: (a, b) => b.nome.localeCompare(a.nome, "pt-BR") },
  PRECO_ASC: { rotulo: "Menor preço", comparar: (a, b) => Number(a.preco) - Number(b.preco) },
  PRECO_DESC: { rotulo: "Maior preço", comparar: (a, b) => Number(b.preco) - Number(a.preco) },
}

// Catálogo em cartões: mostra um lote por vez ("Mostrar mais") em vez de rolagem interna.
const PRODUTOS_POR_LOTE = 12
// Carrinho: até 8 linhas na altura natural; acima disso a lista ganha rolagem própria (única exceção).
const LINHAS_CARRINHO_VISIVEIS = 8
// Sem saldo próprio (mesma regra de Perdas): o combo baixa os componentes; o drink, os ingredientes da composição
// (o cartão do drink mostra a disponibilidade calculada pela composição, quando dá para calcular).
const SEM_SALDO_PROPRIO = ["COMBO", "DRINK"]
const ICONE_CATEGORIA = {
  BEBIDA_UNIDADE: Wine,
  BEBIDA_FRACIONADA: GlassWater,
  DRINK: Martini,
  COMBO: Layers,
}

const idPaiDe = (produto) => produto?.produtoPai?.idProduto ?? produto?.idProdutoPai ?? null

// Doses disponíveis de uma dose (BEBIDA_FRACIONADA com garrafa de origem): (ml aberto + garrafas fechadas × volume
// da garrafa) ÷ volume da dose, como a venda consome no back. null quando não dá para calcular (sem garrafa de
// origem, sem volumes ou sem a consulta de garrafas abertas): o cartão mostra só o saldo.
function dosesDisponiveis(dose, produtosPorId, mlAbertoPorProduto) {
  if (!mlAbertoPorProduto || categoriaDe(dose) !== "BEBIDA_FRACIONADA") return null
  const idPai = idPaiDe(dose)
  if (idPai == null) return null
  const pai = produtosPorId.get(idPai) ?? dose.produtoPai
  const mlDose = Number(dose.volumeMl)
  const mlGarrafa = Number(pai?.volumeMl)
  if (!(mlDose > 0) || !(mlGarrafa > 0)) return null
  const fechadas = Math.max(0, Number(pai.qtdUnidade ?? 0))
  return Math.floor(((mlAbertoPorProduto[idPai] ?? 0) + fechadas * mlGarrafa) / mlDose)
}

// Drinks disponíveis pela composição (linhas do GET /combos do drink): o menor, entre os ingredientes, de
// - linha em ml: (ml aberto + garrafas fechadas × volume da garrafa) ÷ ml por drink;
// - linha em unidades: saldo ÷ quantidade por drink (dose como ingrediente: doses disponíveis ÷ quantidade).
// null quando não dá para calcular (sem linhas, sem a consulta de garrafas abertas ou dados incompletos).
function drinksDisponiveis(linhas, produtosPorId, mlAbertoPorProduto) {
  if (!mlAbertoPorProduto || !linhas?.length) return null
  let menor = Infinity
  for (const linha of linhas) {
    const id = linha.produtoFilho?.idProduto
    const ingrediente = produtosPorId.get(id) ?? linha.produtoFilho
    if (id == null || !ingrediente) return null
    let possiveis
    if (linha.quantidadeMl != null) {
      const mlPorDrink = Number(linha.quantidadeMl)
      const mlGarrafa = Number(ingrediente.volumeMl)
      if (!(mlPorDrink > 0) || !(mlGarrafa > 0)) return null
      const fechadas = Math.max(0, Number(ingrediente.qtdUnidade ?? 0))
      possiveis = Math.floor(((mlAbertoPorProduto[id] ?? 0) + fechadas * mlGarrafa) / mlPorDrink)
    } else {
      const porDrink = Number(linha.quantidade)
      if (!(porDrink > 0)) return null
      const base = categoriaDe(ingrediente) === "BEBIDA_FRACIONADA"
        ? dosesDisponiveis(ingrediente, produtosPorId, mlAbertoPorProduto)
        : Number(ingrediente.qtdUnidade ?? 0)
      if (base == null) return null
      possiveis = Math.floor(Math.max(0, base) / porDrink)
    }
    menor = Math.min(menor, possiveis)
  }
  return menor
}

// Linha de saldo e selo do cartão. null para quem não tem saldo próprio (e drink sem disponibilidade calculável).
// drink: { semComposicao, disponiveis } só para DRINK. Selos só informam: a venda não é bloqueada por saldo.
function estoqueDoCartao(produto, doses, drink) {
  if (categoriaDe(produto) === "DRINK") {
    if (drink?.semComposicao) return { texto: null, selo: { classe: "selo-perigo", texto: "Sem composição" } }
    if (drink?.disponiveis == null) return null
    const n = drink.disponiveis
    return {
      texto: `${n} ${n === 1 ? "drink disponível" : "drinks disponíveis"}`,
      selo: n <= 0 ? { classe: "selo-perigo", texto: "Sem estoque" } : null,
    }
  }
  if (SEM_SALDO_PROPRIO.includes(categoriaDe(produto))) return null
  if (doses != null) {
    return {
      texto: `${doses} ${doses === 1 ? "dose disponível" : "doses disponíveis"}`,
      selo: doses <= 0 ? { classe: "selo-perigo", texto: "Sem doses" } : null,
    }
  }
  const saldo = Number(produto.qtdUnidade ?? 0)
  const minimo = produto.qtdMinimo == null ? null : Number(produto.qtdMinimo)
  let selo = null
  if (saldo < 0) selo = { classe: "selo-perigo", texto: "Estoque negativo" }
  else if (saldo === 0) selo = { classe: "selo-perigo", texto: "Sem estoque" }
  else if (minimo != null && saldo <= minimo) selo = { classe: "selo-alerta", texto: "Estoque baixo" }
  return { texto: `Saldo: ${saldo}`, selo }
}

const CODIGO_FORMA_PAGAMENTO = {
  "PIX": "PIX",
  "Cartão de Crédito": "CREDITO",
  "Cartão de Débito": "DEBITO",
  "Dinheiro": "DINHEIRO",
  "Fiado": "FIADO"
}

function VendasPage() {
  const [produtosBanco, setProdutosBanco] = useState([])
  const [textoBusca, setTextoBusca] = useState("");
  const [categoriaFiltro, setCategoriaFiltro] = useState("");
  const [ordenacao, setOrdenacao] = useState("NOME_ASC");
  const [carrinho, setCarrinho] = useState(carrinhoSalvo);
  // { [idProduto]: aviso } dos itens recusados pelo back na última finalização (D-N).
  const [itensBloqueados, setItensBloqueados] = useState({});
  // { [idProduto]: texto } da quantidade sendo digitada no carrinho.
  const [rascunhoQtd, setRascunhoQtd] = useState({});
  const [formaPagamento, setFormaPagamento] = useState("PIX");
  const [divisaoAtiva, setDivisaoAtiva] = useState(false);
  const [pagamentosDivididos, setPagamentosDivididos] = useState([]);
  const [proximoPagamentoId, setProximoPagamentoId] = useState(1);
  const [desconto, setDesconto] = useState("");
  const [descontoTipo, setDescontoTipo] = useState("VALOR");
  const [valorRecebido, setValorRecebido] = useState("");
  const [mensagem, setMensagem] = useState("");
  // Recusa do back na finalização. Guarda o carrinho da tentativa: ao mexer no carrinho o aviso some sozinho.
  const [erroVenda, setErroVenda] = useState(null);
  const [clientes, setClientes] = useState([])
  const [clienteSelecionado, setClienteSelecionado] = useState('')
  // No fiado só entram clientes liberados para comprar fiado (o back recusa os demais).
  const clientesFiado = clientes.filter((cliente) => cliente.compraFiado === true)
  const fiadoAtivo = !divisaoAtiva && formaPagamento === "Fiado"
  const fiadoSemCliente = fiadoAtivo && clientesFiado.length === 0
  // { [idProduto]: PrecoPromocionalDTO } das promoções vigentes.
  const [promocoes, setPromocoes] = useState({})
  const [versaoPromocoes, setVersaoPromocoes] = useState(0)
  const podeVerPromocoes = temPermissao("produtos_ver")
  // Última venda gravada (comprovante = detalhe da venda, com promoção por item). Precisa de vendas_historico.
  const [ultimaVenda, setUltimaVenda] = useState(null)
  const [comprovanteAberto, setComprovanteAberto] = useState(false)
  const podeVerComprovante = temPermissao("vendas_historico")

  // --- CAIXA, OPERADOR E RESPONSÁVEL ---
  // Operador = quem está logado (o backend lê do token). Responsável = de quem é a venda; só muda com permissão.
  const [caixasAbertos, setCaixasAbertos] = useState([])
  const [carregandoCaixas, setCarregandoCaixas] = useState(true)
  const [versaoCaixas, setVersaoCaixas] = useState(0)
  const [caixaSelecionado, setCaixaSelecionado] = useState(() => localStorage.getItem("caixaPdv") ?? "")
  const [responsaveis, setResponsaveis] = useState([])
  const [responsavelSelecionado, setResponsavelSelecionado] = useState("")
  const podeEscolherResponsavel = temPermissao("vendas_atribuir")
  const podeAbrirCaixa = temPermissao("caixa_abrir_fechar")
  const idLogado = localStorage.getItem("idFuncionario") ?? ""
  const nomeLogado = localStorage.getItem("nomeUsuario") ?? ""
  // Nunca assume "o primeiro caixa aberto": com vários abertos o operador escolhe; com um só ele já vem marcado.
  const caixaEfetivo = caixasAbertos.some((c) => String(c.id) === caixaSelecionado)
    ? caixaSelecionado
    : caixasAbertos.length === 1 ? String(caixasAbertos[0].id) : ""
  const responsavelEfetivo = responsavelSelecionado || idLogado

  // Recarrega saldo e garrafas abertas depois de cada venda gravada.
  const [versaoEstoque, setVersaoEstoque] = useState(0)
  // { [idProduto da garrafa]: ml aberto } para as doses; null = sem permissão ou consulta falhou.
  const [mlAberto, setMlAberto] = useState(null)
  // Map idProduto do combo/drink → linhas do GET /combos; null = consulta falhou (aí o drink não mostra nada).
  const [composicoes, setComposicoes] = useState(null)
  const podeVerEstoque = temPermissao("estoque_ver")
  const buscaRef = useRef(null)
  const gradeRef = useRef(null)
  const corpoLateralRef = useRef(null)
  const rodapeLateralRef = useRef(null)
  // Coluna direita presa no topo só quando cabe inteira na janela; senão rola com a página e o rodapé
  // (total + Finalizar) fica grudado embaixo. Assim nada dela fica escondido nem precisa de rolagem própria.
  const [lateralCabe, setLateralCabe] = useState(true)
  const [lote, setLote] = useState({ chave: "", quantidade: PRODUTOS_POR_LOTE })

  // --- CONEXÃO COM O BACKEND: CARREGAR PRODUTOS ---
  useEffect(() => {

    async function carregarProdutos() {

      try {

        const token =
          localStorage.getItem(
            "tokenAdega"
          )

        const resposta = await api.get("/produtos", {
          headers: {
            Authorization:
              `Bearer ${token}`
          }
        })

        // O back já oculta inativos (D-N); o filtro fica como proteção do PDV.
        setProdutosBanco(resposta.data.filter((produto) => produto.ativo !== false))

      } catch (erro) {

        console.error(erro)
      }
    }

    carregarProdutos()

  }, [versaoEstoque])

  // --- COMPOSIÇÕES (GET /combos: uma linha por item de cada combo e drink), para a disponibilidade dos drinks ---
  useEffect(() => {
    let ativo = true

    api.get("/combos", autenticacao())
      .then((resposta) => {
        if (!ativo) return
        if (!Array.isArray(resposta.data)) {
          setComposicoes(null)
          return
        }
        const porDono = new Map()
        for (const linha of resposta.data) {
          const id = linha.produtoPai?.idProduto
          if (id == null) continue
          if (!porDono.has(id)) porDono.set(id, [])
          porDono.get(id).push(linha)
        }
        setComposicoes(porDono)
      })
      .catch((erro) => {
        console.error(erro)
        if (ativo) setComposicoes(null)
      })

    return () => { ativo = false }
  }, [versaoEstoque])

  // --- GARRAFAS ABERTAS (ml), para as doses disponíveis ---
  useEffect(() => {
    if (!podeVerEstoque) return undefined
    let ativo = true

    api.get("/unidadesBebidas/status/ABERTO", autenticacao())
      .then((resposta) => {
        if (!ativo) return
        if (!Array.isArray(resposta.data)) {
          setMlAberto(null)
          return
        }
        const porProduto = {}
        for (const garrafa of resposta.data) {
          const id = garrafa.produto?.idProduto
          if (id == null) continue
          porProduto[id] = (porProduto[id] ?? 0) + Math.max(0, Number(garrafa.mlAtual ?? 0))
        }
        setMlAberto(porProduto)
      })
      .catch((erro) => {
        console.error(erro)
        if (ativo) setMlAberto(null)
      })

    return () => { ativo = false }
  }, [podeVerEstoque, versaoEstoque])

  // --- A COLUNA DIREITA CABE NA JANELA? ---
  useEffect(() => {
    const corpo = corpoLateralRef.current
    const rodape = rodapeLateralRef.current
    if (!corpo || !rodape || typeof ResizeObserver === "undefined") return undefined
    const medir = () => {
      const raiz = getComputedStyle(document.documentElement)
      const header = parseFloat(raiz.getPropertyValue("--altura-header")) || 62
      // corpo + rodapé + padding e espaço entre eles (2 × 16 + 14) + folga de 2 × 16 em volta
      const altura = corpo.offsetHeight + rodape.offsetHeight + 46 + 32
      setLateralCabe(altura <= window.innerHeight - header)
    }
    const observador = new ResizeObserver(medir)
    observador.observe(corpo)
    observador.observe(rodape)
    window.addEventListener("resize", medir)
    return () => {
      observador.disconnect()
      window.removeEventListener("resize", medir)
    }
  }, [])

  // --- BUSCAR CLIENTES ---
  useEffect(() => {

    async function buscarClientes() {

      try {

        const token =
          localStorage.getItem(
            "tokenAdega"
          )

        const response = await api.get("/clientes", {
          headers: {
            Authorization:
              `Bearer ${token}`
          }
        })

        setClientes(response.data)

      } catch (erro) {

        console.error(erro)
      }
    }

    buscarClientes()

  }, [])

  // --- CAIXAS ABERTOS ---
  useEffect(() => {
    let ativo = true

    api.get("/caixas/abertos", autenticacao())
      .then((resposta) => {
        if (ativo) setCaixasAbertos(resposta.data)
      })
      .catch((erro) => console.error(erro))
      .finally(() => {
        if (ativo) setCarregandoCaixas(false)
      })

    return () => { ativo = false }
  }, [versaoCaixas])

  // --- QUEM PODE SER RESPONSÁVEL PELA VENDA ---
  useEffect(() => {
    if (!podeEscolherResponsavel) return undefined
    let ativo = true

    api.get("/funcionarios/responsaveis", autenticacao())
      .then((resposta) => {
        if (ativo) setResponsaveis(resposta.data)
      })
      .catch((erro) => console.error(erro))

    return () => { ativo = false }
  }, [podeEscolherResponsavel])

  // --- PROMOÇÕES VIGENTES (só exibição) ---
  useEffect(() => {
    if (!podeVerPromocoes) return undefined
    let ativo = true

    api.get("/promocoes/vigentes", autenticacao())
      .then((resposta) => {
        if (!ativo) return
        const lista = Array.isArray(resposta.data) ? resposta.data : []
        setPromocoes(Object.fromEntries(lista.map((promocao) => [promocao.idProduto, promocao])))
      })
      // Falha: mantém a última lista; o back aplica a promoção de qualquer forma e o total vem na resposta.
      .catch((erro) => console.error(erro))

    const timer = setTimeout(() => setVersaoPromocoes((v) => v + 1), INTERVALO_PROMOCOES_MS)
    return () => {
      ativo = false
      clearTimeout(timer)
    }
  }, [podeVerPromocoes, versaoPromocoes])

  // Preço por unidade que a venda deve cobrar agora: o promocional quando há promoção vigente.
  const promocaoDe = (idProduto) => promocoes[idProduto] ?? null
  const precoVenda = (produto) => {
    const promocao = promocaoDe(produto.idProduto)
    return promocao ? Number(promocao.precoPromocional) : Number(produto.preco)
  }

  // --- CARRINHO PRESERVADO NA ABA ---
  useEffect(() => {
    if (carrinho.length > 0) sessionStorage.setItem(CHAVE_CARRINHO, JSON.stringify(carrinho))
    else sessionStorage.removeItem(CHAVE_CARRINHO)
  }, [carrinho])

  function escolherCaixa(valor) {
    setCaixaSelecionado(valor)
    localStorage.setItem("caixaPdv", valor)
  }

  // --- BUSCAR PRODUTOS ---
  // Por nome ou pelo código (idProduto; aceita "#12"). Código exato vem primeiro.
  // Sem busca nem categoria, o catálogo mostra todos os produtos (em lotes).
  const categorias = [...new Set(produtosBanco.map(categoriaDe).filter(Boolean))]
    .sort((a, b) => rotuloCategoria(a).localeCompare(rotuloCategoria(b), "pt-BR"))
  const termo = normalizar(textoBusca)
  const codigoBuscado = /^#?\d+$/.test(termo) ? Number(termo.replace("#", "")) : null
  const resultadosBusca = produtosBanco
    .filter((p) => !categoriaFiltro || categoriaDe(p) === categoriaFiltro)
    .filter((p) => !termo || p.idProduto === codigoBuscado || normalizar(p.nome).includes(termo))
    .sort((a, b) => {
      const exatoA = a.idProduto === codigoBuscado
      const exatoB = b.idProduto === codigoBuscado
      if (exatoA !== exatoB) return exatoA ? -1 : 1
      return ORDENACOES[ordenacao].comparar(a, b)
    })
  // O lote volta ao primeiro quando a busca, a categoria ou a ordem mudam.
  const chaveLote = `${termo}|${categoriaFiltro}|${ordenacao}`
  const quantidadeVisivel = lote.chave === chaveLote ? lote.quantidade : PRODUTOS_POR_LOTE
  const produtosVisiveis = resultadosBusca.slice(0, quantidadeVisivel)
  const produtosPorId = new Map(produtosBanco.map((p) => [p.idProduto, p]))
  const quantidadeNoCarrinho = Object.fromEntries(carrinho.map((item) => [item.idProduto, item.quantidade]))
  // Drink sem nenhuma linha de composição: o back recusa a venda. Só vale quando a consulta das composições deu certo.
  const drinkSemComposicao = (produto) =>
    categoriaDe(produto) === "DRINK" && composicoes != null && !composicoes.has(produto.idProduto)
  const infoDrink = (produto) =>
    categoriaDe(produto) !== "DRINK"
      ? null
      : {
          semComposicao: drinkSemComposicao(produto),
          disponiveis: drinksDisponiveis(composicoes?.get(produto.idProduto), produtosPorId, mlAberto),
        }

  function mostrarMais() {
    const primeiroNovo = produtosVisiveis.length
    setLote({ chave: chaveLote, quantidade: quantidadeVisivel + PRODUTOS_POR_LOTE })
    // Teclado: o foco vai para o primeiro cartão novo.
    requestAnimationFrame(() => gradeRef.current?.querySelectorAll(".pdv-card")[primeiroNovo]?.focus())
  }

  // Enter na busca: com um único resultado, adiciona e limpa a busca para o próximo item.
  function teclaNaBusca(event) {
    if (event.key !== "Enter") return
    event.preventDefault()
    if (resultadosBusca.length === 1) {
      adicionarAoCarrinho(resultadosBusca[0])
      setTextoBusca("")
    }
  }

  // --- ADICIONAR AO CARRINHO ---
  function adicionarAoCarrinho(produto) {
    if (drinkSemComposicao(produto)) {
      setMensagem(`Monte a composição do drink "${produto.nome}" para vender.`);
      setTimeout(() => setMensagem(""), 3000);
      return;
    }
    // Estoque negativo é permitido (a venda nunca é bloqueada por saldo): só o carrinho avisa (avisoSaldo).
    const itemExistente = carrinho.find(item => item.idProduto === produto.idProduto);

    if (itemExistente) {
      const novoCarrinho = carrinho.map(item =>
        item.idProduto === produto.idProduto ? { ...item, quantidade: item.quantidade + 1 } : item
      );
      setCarrinho(novoCarrinho);
    } else {
      setCarrinho([...carrinho, { ...produto, quantidade: 1 }]);
    }
    setMensagem("");
  }

  // --- ALTERAR QUANTIDADE NO CARRINHO ---
  // Sem limite por saldo. Chegando a 0 pelo "−", remove do carrinho.
  function alterarQuantidade(id, delta) {
    const novoCarrinho = carrinho.map(item =>
      item.idProduto === id ? { ...item, quantidade: item.quantidade + delta } : item
    ).filter(item => item.quantidade > 0);

    setCarrinho(novoCarrinho);
    descartarRascunho(id);
  }

  // Quantidade digitada no carrinho: o texto fica em rascunho enquanto se digita; inteiro >= 1 já vale para o
  // carrinho. Vazio/0/inválido nunca remove o item: ao sair do campo (ou Enter) volta para a última válida.
  function digitarQuantidade(id, texto) {
    setRascunhoQtd((atuais) => ({ ...atuais, [id]: texto }));
    if (/^\d+$/.test(texto.trim()) && Number(texto) >= 1) {
      const quantidade = Number(texto);
      setCarrinho((atual) => atual.map((item) => (item.idProduto === id ? { ...item, quantidade } : item)));
    }
  }

  function descartarRascunho(id) {
    setRascunhoQtd((atuais) => {
      if (!(id in atuais)) return atuais;
      const resto = { ...atuais };
      delete resto[id];
      return resto;
    });
  }

  // Disponível para o item do carrinho, pela mesma regra dos cartões (saldo; doses e drinks pela disponibilidade).
  // null quando não há como calcular (combo, dose/drink sem a consulta de garrafas ou composição).
  function disponivelDe(item) {
    const produto = produtosPorId.get(item.idProduto) ?? item
    const categoria = categoriaDe(produto)
    if (categoria === "DRINK") return infoDrink(produto)?.disponiveis ?? null
    if (categoria === "BEBIDA_FRACIONADA") return dosesDisponiveis(produto, produtosPorId, mlAberto)
    if (SEM_SALDO_PROPRIO.includes(categoria)) return null
    return Number(produto.qtdUnidade ?? 0)
  }

  // Aviso discreto (não impede finalizar): a quantidade pedida passa do saldo.
  function avisoSaldo(item) {
    const disponivel = disponivelDe(item)
    if (disponivel == null || item.quantidade <= disponivel) return null
    return `Saldo ficará negativo: ${disponivel} → ${disponivel - item.quantidade}`
  }

  // --- REMOVER ITEM ---
  function removerDoCarrinho(id) {
    setCarrinho(carrinho.filter(item => item.idProduto !== id));
    descartarRascunho(id);
    setItensBloqueados((atuais) => {
      const resto = { ...atuais };
      delete resto[id];
      return resto;
    });
  }

  // --- CALCULAR TOTAL ---
  // Em centavos por item (o back arredonda o desconto por unidade, então quantidade × unitário promocional bate).
  const totalCarrinho = carrinho.reduce((acc, item) => acc + Math.round(precoVenda(item) * 100) * item.quantidade, 0) / 100;
  const economiaPromocoes = carrinho.reduce((acc, item) => {
    const promocao = promocaoDe(item.idProduto)
    return promocao ? acc + Math.round(Number(promocao.descontoPorUnidade) * 100) * item.quantidade : acc
  }, 0) / 100;
  // Só quem tem a permissão de desconto aplica; o backend também confere.
  const podeDarDesconto = temPermissao("vendas_desconto");
  // Desconto em R$ (VALOR) ou % (PERCENTUAL). Conta em centavos inteiros, arredondando
  // meio centavo para cima como o back. Desconto inválido não é limitado: vira erro e
  // bloqueia o Finalizar.
  const subtotalCentavos = Math.round(totalCarrinho * 100);
  const descontoDigitado = podeDarDesconto ? Number(desconto) || 0 : 0;
  const descontoCentavos = descontoTipo === "PERCENTUAL"
    ? Math.floor((subtotalCentavos * Math.round(descontoDigitado * 100) + 5000) / 10000)
    : Math.round(descontoDigitado * 100);
  let erroDesconto = "";
  if (descontoDigitado < 0) {
    erroDesconto = "O desconto não pode ser negativo.";
  } else if (descontoTipo === "PERCENTUAL" && descontoDigitado > 100) {
    erroDesconto = "O desconto não pode passar de 100%.";
  } else if (descontoTipo === "VALOR" && descontoCentavos > subtotalCentavos) {
    erroDesconto = `O desconto (R$ ${(descontoCentavos / 100).toFixed(2)}) passa do subtotal (R$ ${totalCarrinho.toFixed(2)}).`;
  }
  const descontoAplicado = erroDesconto ? 0 : descontoCentavos / 100;
  const totalComDesconto = Math.max(subtotalCentavos - (erroDesconto ? 0 : descontoCentavos), 0) / 100;
  const troco = Math.max((Number(valorRecebido) || 0) - totalComDesconto, 0);
  const totalPagamentosDivididos = pagamentosDivididos.reduce(
    (total, pagamento) => total + (Number(pagamento.valor) || 0),
    0
  );
  const restantePagamentoDividido = Math.round(
    (totalComDesconto - totalPagamentosDivididos) * 100
  ) / 100;

  function iniciarDivisaoPagamento() {
    const formaInicial = formaPagamento === "Fiado" ? "PIX" : formaPagamento;
    setPagamentosDivididos([{
      id: 0,
      formaPagamento: formaInicial,
      valor: totalComDesconto.toFixed(2),
    }]);
    setProximoPagamentoId(1);
    setDivisaoAtiva(true);
  }

  function adicionarPagamentoDividido() {
    if (pagamentosDivididos.length >= 2) return;

    setPagamentosDivididos((pagamentos) => [
      ...pagamentos,
      { id: proximoPagamentoId, formaPagamento: "Cartão de Débito", valor: "" },
    ]);
    setProximoPagamentoId((id) => id + 1);
  }

  function atualizarPagamentoDividido(id, campo, valor) {
    setPagamentosDivididos((pagamentos) =>
      pagamentos.map((pagamento) =>
        pagamento.id === id ? { ...pagamento, [campo]: valor } : pagamento
      )
    );
  }

  // --- FINALIZAR VENDA (ASYNC PARA BACKEND) ---
  async function finalizarVenda() {
    setErroVenda(null);

    if (erroDesconto) {
      setMensagem("Corrija o desconto antes de finalizar.");
      return;
    }

    if (carrinho.length === 0) {

      setMensagem("O carrinho está vazio!")

      setTimeout(
        () => setMensagem(""),
        3000
      )

      return
    }

    if (!caixaEfetivo) {
      setMensagem(
        caixasAbertos.length === 0
          ? "Não há caixa aberto. Abra um caixa para vender."
          : "Selecione o caixa em que a venda será registrada."
      );
      setTimeout(() => setMensagem(""), 4000);
      return;
    }

    if (divisaoAtiva && Math.abs(restantePagamentoDividido) > 0.009) {
      setMensagem("Distribua o valor total entre as formas de pagamento.");
      return;
    }

    if (
      !divisaoAtiva &&
      formaPagamento === "Dinheiro" &&
      valorRecebido !== "" &&
      Number(valorRecebido) + 0.009 < totalComDesconto
    ) {
      setMensagem("O valor recebido é menor que o total da venda.");
      return;
    }

    if (fiadoAtivo && !clientesFiado.some((cliente) => String(cliente.idCliente) === String(clienteSelecionado))) {
      setMensagem(
        clientesFiado.length === 0
          ? "Nenhum cliente liberado para fiado. Cadastre em Registro de Fiado."
          : "Selecione o cliente do fiado."
      );
      return;
    }

    try {

      const venda = {

        idCaixa:

          Number(caixaEfetivo),

        // Só envia o responsável quando há permissão para escolher; senão vale o usuário logado.
        ...(podeEscolherResponsavel && responsavelEfetivo
          ? { idFuncionario: Number(responsavelEfetivo) }
          : {}),

        idCliente:

          formaPagamento === "Fiado"
            ? Number(clienteSelecionado)
            : null,

        formaPagamento:

          formaPagamento,

        pago:

          formaPagamento !== "Fiado",

        itens:

          carrinho.map(item => ({

            idProduto:

              item.idProduto,

            quantidade:

              item.quantidade

          }))
      }

      // Desconto em R$ ou % (o backend recalcula e grava quem autorizou: o usuário logado).
      if (descontoAplicado > 0) {
        venda.descontoTipo = descontoTipo
        venda.descontoValor = descontoTipo === "PERCENTUAL"
          ? Number(descontoDigitado.toFixed(2))
          : Number(descontoAplicado.toFixed(2))
      }

      // Pagamento dividido, ou dinheiro com valor recebido (para registrar o troco).
      if (divisaoAtiva) {
        venda.pagamentos = pagamentosDivididos.map(pagamento => ({
          forma: CODIGO_FORMA_PAGAMENTO[pagamento.formaPagamento],
          valorRecebido: Number(pagamento.valor)
        }))
        venda.formaPagamento = venda.pagamentos[0].forma
        venda.pago = true
        venda.idCliente = null
      } else if (formaPagamento === "Dinheiro" && Number(valorRecebido) > 0) {
        venda.pagamentos = [{
          forma: "DINHEIRO",
          valorRecebido: Number(valorRecebido)
        }]
      }

      const resposta = await api.post("/eventos/venda", venda, autenticacao())
      // O total cobrado é o do back (promoção e desconto calculados lá).
      const vendaGravada = resposta.data ?? {}
      const totalCobrado = vendaGravada.total != null ? Number(vendaGravada.total) : null
      const recalculado = totalCobrado != null && Math.abs(totalCobrado - totalComDesconto) > 0.009

      setCarrinho([])
      setItensBloqueados({})
      sessionStorage.removeItem(CHAVE_CARRINHO)

      setTextoBusca("")
      setDesconto("")
      setValorRecebido("")
      setDivisaoAtiva(false)
      setPagamentosDivididos([])

      setVersaoPromocoes((v) => v + 1)
      setVersaoEstoque((v) => v + 1)
      buscaRef.current?.focus()
      setUltimaVenda(vendaGravada.idEvento ? { id: vendaGravada.idEvento, total: totalCobrado } : null)

      setMensagem(
        totalCobrado == null
          ? "Venda registrada com sucesso!"
          : `Venda${vendaGravada.idEvento ? ` #${vendaGravada.idEvento}` : ""} registrada. Total cobrado: R$ ${totalCobrado.toFixed(2)}.`
            + (recalculado ? " O sistema recalculou o valor (preço ou promoção mudou desde a tela)." : "")
      )

      setTimeout(
        () => setMensagem(""),
        recalculado ? 8000 : 4000
      )

    } catch (erro) {

      if (erro.response) {
        console.error("Erro backend:", textoDoErro(erro.response.data))
      }

      console.error(erro)

      const status = erro.response?.status
      const detalhe = mensagemDoBack(erro.response?.data)
      // Caixa fechado ou inexistente: atualiza a lista para o operador escolher outro.
      if (status === 404 || status === 409) setVersaoCaixas((v) => v + 1)
      // 400 pode ser pagamento que não soma o total promocional: atualiza as promoções exibidas.
      if (status === 400) setVersaoPromocoes((v) => v + 1)

      // Produto excluído: marca o item no carrinho (que não é limpo) e tira o produto da busca.
      const bloqueado = status === 400 ? itemBloqueado(detalhe) : null
      if (bloqueado) {
        setItensBloqueados((atuais) => ({ ...atuais, [bloqueado.idProduto]: bloqueado.aviso }))
        setProdutosBanco((lista) => lista.filter((produto) => produto.idProduto !== bloqueado.idProduto))
      }

      // Erro fica junto ao botão (não some com o tempo); o carrinho é mantido para o operador corrigir.
      setMensagem("")
      setErroVenda({
        carrinho,
        texto: bloqueado
          ? "Venda não finalizada: há item excluído do cadastro no carrinho. Veja o aviso no item."
          : detalhe && [400, 403, 404, 409].includes(status)
            ? detalhe
            : "Erro ao finalizar venda."
      })
      return
    }

    setTimeout(() => setMensagem(""), 5000);
  }

  return (
    <div className="vendas-container">
      <header className="vendas-page-header">
        <div>
          <h1>Frente de Caixa</h1>
          <p>Registre produtos e finalize vendas com facilidade.</p>
        </div>
        <span className="nova-venda-status">
          <span className="nova-venda-status-indicador" aria-hidden="true" />
          Nova venda
        </span>
      </header>

      <section className="pdv-caixa" aria-label="Caixa e responsável">
        <label className="pdv-caixa-campo">
          <span>Caixa</span>
          <select
            value={caixaEfetivo}
            onChange={(event) => escolherCaixa(event.target.value)}
            disabled={caixasAbertos.length === 0}
          >
            <option value="">
              {caixasAbertos.length === 0 ? "Nenhum caixa aberto" : "Selecione o caixa"}
            </option>
            {caixasAbertos.map((caixa) => (
              <option key={caixa.id} value={caixa.id}>
                Caixa de {caixa.responsavel} · aberto {horaDeAbertura(caixa.abertoEm)}
              </option>
            ))}
          </select>
        </label>

        <div className="pdv-caixa-campo">
          <span>Operador</span>
          <strong>{nomeLogado || "—"}</strong>
        </div>

        {podeEscolherResponsavel && (
          <label className="pdv-caixa-campo">
            <span>Responsável pela venda</span>
            <select
              value={responsavelEfetivo}
              onChange={(event) => setResponsavelSelecionado(event.target.value)}
            >
              {responsaveis.map((funcionario) => (
                <option key={funcionario.id} value={funcionario.id}>
                  {funcionario.nome}{String(funcionario.id) === idLogado ? " (você)" : ""}
                </option>
              ))}
            </select>
          </label>
        )}
      </section>

      {!carregandoCaixas && caixasAbertos.length === 0 && (
        <div className="aviso aviso-alerta pdv-caixa-aviso" role="alert">
          Nenhum caixa aberto: não é possível finalizar vendas.{" "}
          {podeAbrirCaixa
            ? <Link to="/caixas">Abrir um caixa</Link>
            : "Peça a quem tem permissão para abrir o caixa."}
        </div>
      )}

      <div className="pdv-grid">
        <section className="produtos-venda-section pdv-catalogo" aria-labelledby="pdv-produtos-titulo">
          <h2 id="pdv-produtos-titulo" className="somente-leitor">Produtos</h2>
          <input
            ref={buscaRef}
            type="search"
            className="pdv-busca-input"
            value={textoBusca}
            onChange={(event) => setTextoBusca(event.target.value)}
            onKeyDown={teclaNaBusca}
            placeholder="Buscar por nome ou código (ex.: 12)..."
            aria-label="Buscar produto por nome ou código"
            aria-describedby="pdv-busca-dica"
            autoFocus
          />

          <div className="pdv-filtros">
            <div className="pdv-chips" role="group" aria-label="Filtrar por categoria">
              <button
                type="button"
                className="pdv-chip"
                aria-pressed={categoriaFiltro === ""}
                onClick={() => setCategoriaFiltro("")}
              >
                Todos
              </button>
              {categorias.map((categoria) => (
                <button
                  key={categoria}
                  type="button"
                  className="pdv-chip"
                  aria-pressed={categoriaFiltro === categoria}
                  onClick={() => setCategoriaFiltro(categoriaFiltro === categoria ? "" : categoria)}
                >
                  {rotuloCategoria(categoria)}
                </button>
              ))}
            </div>
            <label className="pdv-ordenar">
              <span>Ordenar</span>
              <select value={ordenacao} onChange={(event) => setOrdenacao(event.target.value)}>
                {Object.entries(ORDENACOES).map(([codigo, { rotulo }]) => (
                  <option key={codigo} value={codigo}>{rotulo}</option>
                ))}
              </select>
            </label>
          </div>

          <p id="pdv-busca-dica" className="pdv-contagem" role="status">
            {resultadosBusca.length} {resultadosBusca.length === 1 ? "produto" : "produtos"}
            {resultadosBusca.length === 1 && termo ? " · Enter adiciona ao carrinho" : ""}
          </p>

          {resultadosBusca.length === 0 ? (
            <p className="busca-vazia">Nenhum produto encontrado.</p>
          ) : (
            <ul className="pdv-grade" ref={gradeRef}>
              {produtosVisiveis.map((produto) => {
                const drink = infoDrink(produto)
                const estoque = estoqueDoCartao(produto, dosesDisponiveis(produto, produtosPorId, mlAberto), drink)
                const noCarrinho = quantidadeNoCarrinho[produto.idProduto]
                return (
                  <li key={produto.idProduto}>
                    <button
                      type="button"
                      className="pdv-card"
                      onClick={() => adicionarAoCarrinho(produto)}
                      disabled={Boolean(drink?.semComposicao)}
                      title={
                        drink?.semComposicao
                          ? "Monte a composição do drink para vender"
                          : `Adicionar ${produto.nome} (cód. ${produto.idProduto})`
                      }
                    >
                      <span className="pdv-card-topo">
                        <ImagemProduto produto={produto} />
                        {estoque?.selo && (
                          <span className={`selo ${estoque.selo.classe}`}>{estoque.selo.texto}</span>
                        )}
                      </span>
                      <span className="pdv-card-nome">{produto.nome}</span>
                      <span className="pdv-card-preco">
                        <PrecoComPromocao preco={produto.preco} promocao={promocaoDe(produto.idProduto)} />
                      </span>
                      <span className="pdv-card-rodape">
                        <span>{estoque?.texto ?? rotuloCategoria(categoriaDe(produto))}</span>
                        {noCarrinho > 0 && (
                          <span className="selo selo-marca">{noCarrinho} no carrinho</span>
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}

          {produtosVisiveis.length < resultadosBusca.length && (
            <button type="button" className="btn-secundario pdv-mostrar-mais" onClick={mostrarMais}>
              Mostrar mais ({resultadosBusca.length - produtosVisiveis.length} restantes)
            </button>
          )}
        </section>

        <aside
          className={`resumo-financeiro${lateralCabe ? " resumo-financeiro-fixo" : ""}`}
          aria-label="Carrinho e pagamento"
        >
          <div className="pdv-lateral-corpo" ref={corpoLateralRef}>
            <div className="pdv-carrinho">
              <h2 className="pdv-carrinho-titulo">
                <ShoppingCart size={18} aria-hidden="true" />
                Carrinho
                <span className="pdv-carrinho-contagem">
                  {carrinho.length} {carrinho.length === 1 ? "item" : "itens"}
                </span>
              </h2>

              {carrinho.length === 0 ? (
                <p className="pdv-carrinho-vazio">Carrinho vazio. Clique em um produto ou busque e tecle Enter.</p>
              ) : (
                <ul
                  className={`pdv-carrinho-lista${carrinho.length > LINHAS_CARRINHO_VISIVEIS ? " pdv-carrinho-lista-limitada" : ""}`}
                  aria-label="Itens do carrinho"
                  tabIndex={carrinho.length > LINHAS_CARRINHO_VISIVEIS ? 0 : undefined}
                >
                  {carrinho.map((item) => (
                    <li
                      key={item.idProduto}
                      className={`pdv-carrinho-linha${itensBloqueados[item.idProduto] ? " item-bloqueado" : ""}`}
                    >
                      <span className="pdv-carrinho-nome">
                        {item.nome}
                        {promocaoDe(item.idProduto) && (
                          <small className="pdv-promo-nome">Promoção: {promocaoDe(item.idProduto).promocao}</small>
                        )}
                        {itensBloqueados[item.idProduto] && (
                          <small className="aviso-item-bloqueado" role="alert">{itensBloqueados[item.idProduto]}</small>
                        )}
                        {avisoSaldo(item) && <small className="pdv-aviso-saldo">{avisoSaldo(item)}</small>}
                      </span>
                      <span className="pdv-qtd" role="group" aria-label={`Quantidade de ${item.nome}`}>
                        <button
                          type="button"
                          className="btn-icone pdv-qtd-botao"
                          aria-label={`Diminuir ${item.nome}`}
                          onClick={() => alterarQuantidade(item.idProduto, -1)}
                        >
                          <Minus size={14} aria-hidden="true" />
                        </button>
                        <input
                          type="number"
                          min="1"
                          step="1"
                          inputMode="numeric"
                          className="pdv-qtd-valor pdv-qtd-input"
                          aria-label={`Quantidade de ${item.nome}`}
                          value={rascunhoQtd[item.idProduto] ?? String(item.quantidade)}
                          onFocus={(e) => e.target.select()}
                          onChange={(e) => digitarQuantidade(item.idProduto, e.target.value)}
                          onBlur={() => descartarRascunho(item.idProduto)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault()
                              descartarRascunho(item.idProduto)
                            }
                          }}
                        />
                        <button
                          type="button"
                          className="btn-icone pdv-qtd-botao"
                          aria-label={`Aumentar ${item.nome}`}
                          onClick={() => alterarQuantidade(item.idProduto, 1)}
                        >
                          <Plus size={14} aria-hidden="true" />
                        </button>
                      </span>
                      <span className="pdv-carrinho-subtotal">
                        <PrecoComPromocao
                          preco={Number(item.preco) * item.quantidade}
                          promocao={promocaoDe(item.idProduto)}
                          quantidade={item.quantidade}
                        />
                      </span>
                      <button
                        type="button"
                        className="btn-icone btn-icone-perigo pdv-qtd-botao"
                        aria-label={`Remover ${item.nome}`}
                        onClick={() => removerDoCarrinho(item.idProduto)}
                      >
                        <Trash2 size={15} aria-hidden="true" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="resumo-conteudo">
              <h3 className="pdv-lateral-titulo">Resumo</h3>
              <div className="financeiro-linha">
                <span>Subtotal</span>
                <strong>R$ {totalCarrinho.toFixed(2)}</strong>
              </div>
              {economiaPromocoes > 0 && (
                <div className="financeiro-linha pdv-economia">
                  <span>Promoções (já no subtotal)</span>
                  <span>− R$ {economiaPromocoes.toFixed(2)}</span>
                </div>
              )}

              {podeDarDesconto && (
                <div className="bloco-desconto">
                  <div className="campo-desconto">
                    <label htmlFor="valor-desconto">Desconto</label>
                    <div className="desconto-controles">
                      <div className="desconto-tipo" role="group" aria-label="Tipo de desconto">
                        <button
                          type="button"
                          className={descontoTipo === "VALOR" ? "ativo" : ""}
                          aria-pressed={descontoTipo === "VALOR"}
                          onClick={() => setDescontoTipo("VALOR")}
                        >
                          R$
                        </button>
                        <button
                          type="button"
                          className={descontoTipo === "PERCENTUAL" ? "ativo" : ""}
                          aria-pressed={descontoTipo === "PERCENTUAL"}
                          onClick={() => setDescontoTipo("PERCENTUAL")}
                        >
                          %
                        </button>
                      </div>
                      <input
                        id="valor-desconto"
                        type="number"
                        min="0"
                        max={descontoTipo === "PERCENTUAL" ? 100 : undefined}
                        step="0.01"
                        value={desconto}
                        onChange={(event) => setDesconto(event.target.value)}
                        placeholder={descontoTipo === "PERCENTUAL" ? "0" : "0,00"}
                        aria-invalid={Boolean(erroDesconto)}
                        aria-describedby={erroDesconto ? "erro-desconto" : undefined}
                      />
                    </div>
                  </div>
                  {erroDesconto ? (
                    <p id="erro-desconto" className="erro-desconto" role="alert">{erroDesconto}</p>
                  ) : descontoTipo === "PERCENTUAL" && descontoAplicado > 0 && (
                    <p className="desconto-equivalente">− R$ {descontoAplicado.toFixed(2)}</p>
                  )}
                </div>
              )}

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
                        <label className="cliente-fiado-label" htmlFor="cliente-fiado">
                          <User size={16} aria-hidden="true" />
                          Cliente
                        </label>
                        {clientesFiado.length === 0 ? (
                          <p className="aviso aviso-alerta" role="status">
                            Nenhum cliente liberado para fiado. Cadastre em Registro de Fiado.
                          </p>
                        ) : (
                          <select
                            id="cliente-fiado"
                            className="select-pagamento"
                            value={clientesFiado.some((cliente) => String(cliente.idCliente) === String(clienteSelecionado)) ? clienteSelecionado : ""}
                            onChange={(e) => setClienteSelecionado(e.target.value)}
                          >
                            <option value="">Selecione</option>
                            {clientesFiado.map((cliente) => (
                              <option key={cliente.idCliente} value={cliente.idCliente}>
                                {cliente.nome}
                              </option>
                            ))}
                          </select>
                        )}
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
                                event.target.value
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
                                event.target.value
                              )
                            }
                            placeholder="0,00"
                          />
                        </label>

                        <button
                          type="button"
                          className="btn-remover-pagamento"
                          aria-label={`Remover forma ${index + 1}`}
                          disabled={pagamentosDivididos.length === 1}
                          onClick={() =>
                            setPagamentosDivididos((pagamentos) =>
                              pagamentos.filter((item) => item.id !== pagamento.id)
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

                    <div className="financeiro-linha divisao-restante">
                      <span>{restantePagamentoDividido > 0 ? "Falta" : "Excedente"}</span>
                      <strong>
                        R$ {Math.abs(restantePagamentoDividido).toFixed(2)}
                      </strong>
                    </div>
                  </div>
                )}
              </div>

            </div>

          </div>

          {/* Rodapé: total e Finalizar sempre visíveis (sticky na borda de baixo da janela) */}
          <div className="resumo-rodape" ref={rodapeLateralRef}>
            <div className="financeiro-linha total-final">
              <span>Total</span>
              <strong>{erroDesconto ? "—" : `R$ ${totalComDesconto.toFixed(2)}`}</strong>
            </div>
            <button type="button" className="btn-finalizar" onClick={finalizarVenda} disabled={!caixaEfetivo || Boolean(erroDesconto) || fiadoSemCliente}>
              <img src={iconMoney} alt="" />
              Finalizar venda
            </button>
            {erroVenda && erroVenda.carrinho === carrinho && (
              <p className="aviso aviso-perigo pdv-erro-venda" role="alert">{erroVenda.texto}</p>
            )}
            {mensagem && <div className="mensagem-pdv" role="status">{mensagem}</div>}
            {ultimaVenda && podeVerComprovante && (
              <button type="button" className="pdv-ver-comprovante" onClick={() => setComprovanteAberto(true)}>
                Ver comprovante da venda #{ultimaVenda.id}
              </button>
            )}
          </div>
        </aside>
      </div>

      {comprovanteAberto && ultimaVenda && (
        <DetalheVenda idVenda={ultimaVenda.id} onFechar={() => setComprovanteAberto(false)} />
      )}
    </div>
  );
}

// Imagem do produto no cartão; sem imagem, o ícone da categoria.
function ImagemProduto({ produto }) {
  if (produto.imagem) return <MiniaturaProduto key={produto.imagem} url={produto.imagem} tamanho={44} />
  const Icone = ICONE_CATEGORIA[categoriaDe(produto)] ?? Package
  return (
    <span className="pdv-card-icone" aria-hidden="true">
      <Icone size={22} />
    </span>
  )
}

// Preço cheio riscado + promocional (só exibição). Com quantidade, mostra os totais da linha.
function PrecoComPromocao({ preco, promocao, quantidade = 1 }) {
  if (!promocao) return <>R$ {Number(preco).toFixed(2)}</>
  const cheio = Math.round(Number(promocao.precoCheio) * 100) * quantidade / 100
  const promocional = Math.round(Number(promocao.precoPromocional) * 100) * quantidade / 100
  return (
    <span className="pdv-preco-promo" title={promocao.promocao ? `Promoção: ${promocao.promocao}` : undefined}>
      <s>R$ {cheio.toFixed(2)}</s>
      <strong>R$ {promocional.toFixed(2)}</strong>
    </span>
  )
}

export default VendasPage;