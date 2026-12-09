import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { ArrowLeftRight, FileText, History, Layers, Pencil, Plus, RotateCcw, Trash2, Upload, X } from "lucide-react";
import Buscar from "../componentes/Buscar";
import iconCaixaEstoque from "../assets/iconCaixaEstoque.png";
import "../paginas/Produtos.css";
import iconCaixa from "../assets/iconCaixa.png";
import Estado from "../componentes/Estado";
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
// Drink não tem saldo próprio (a venda baixa os ingredientes): sem alerta, fora dos filtros de estoque e da reposição.
const semSaldoProprio = (produto) => categoriaDe(produto) === "DRINK";
// Combo e drink têm composição (botão "Composição" na tabela).
const temComposicao = (produto) => ["COMBO", "DRINK"].includes(categoriaDe(produto));

function situacaoEstoque(produto) {
  if (semSaldoProprio(produto)) return "ok";
  if (saldoDe(produto) <= 0) return "zerado";
  const minimo = minimoDe(produto);
  if (minimo != null && saldoDe(produto) <= minimo) return "baixo";
  return "ok";
}

// Preço de custo (opcional): vazio = null; senão >= 0 com até 2 casas. Vai no corpo como custoUnitario.
function lerCusto(valor) {
  const texto = String(valor ?? "").trim().replace(",", ".");
  if (!texto) return { valor: null };
  if (!/^\d+(\.\d{1,2})?$/.test(texto)) {
    return { erro: "Preço de custo deve ser maior ou igual a zero, com até 2 casas decimais." };
  }
  return { valor: Number(texto) };
}

// Formulário de produto (cadastro e edição). Tudo texto, como vem dos inputs.
const FORM_PRODUTO_VAZIO = {
  nome: "",
  preco: "",
  custoUnitario: "",
  embalagem: "",
  volumeMl: "",
  qtdMinima: "",
  qtdUnidade: "",
  categoria: "",
  imagem: "",
  // Só para dose (BEBIDA_FRACIONADA): garrafa de origem, de onde a venda baixa o ml.
  idProdutoPai: "",
};

// Dose (BEBIDA_FRACIONADA) não tem estoque próprio: a venda baixa ml da garrafa de origem (produtoPai, BEBIDA_UNIDADE).
const ehDose = (form) => form.categoria === "BEBIDA_FRACIONADA";
// Drink também não tem estoque próprio: a venda baixa os ingredientes da composição (ml de garrafa ou unidades).
const ehDrink = (form) => form.categoria === "DRINK";
// Combo também não tem estoque próprio (a venda baixa os componentes) nem custo próprio (calculado pelos componentes).
const ehCombo = (form) => form.categoria === "COMBO";
const idPaiDe = (produto) => produto?.produtoPai?.idProduto ?? produto?.idProdutoPai ?? null;

// Garrafas que podem ser origem de dose: BEBIDA_UNIDADE ativas com volume. Na edição, a garrafa já gravada entra
// mesmo que tenha sido excluída depois, para não sumir do select.
function garrafasDeOrigem(produtos, form) {
  const lista = produtos.filter((p) =>
    categoriaDe(p) === "BEBIDA_UNIDADE" && !inativo(p) && Number(p.volumeMl) > 0 && p.idProduto !== form.idProduto
  );
  const atual = form.paiOriginal;
  if (atual && String(atual.idProduto) === String(form.idProdutoPai) && !lista.some((p) => p.idProduto === atual.idProduto)) {
    lista.push(atual);
  }
  return lista.sort((a, b) => String(a.nome).localeCompare(String(b.nome), "pt-BR"));
}

// Enum Embalagem do back: ND, GARRAFA, LATA. ND ("não definida") não é oferecido: a embalagem é obrigatória.
const EMBALAGENS = { GARRAFA: "Garrafa", LATA: "Lata" };

const PRECO_MAXIMO = 99999.99; // ProdutoRequestDTO.preco: @Digits(integer = 5, fraction = 2)
const TAMANHO_MAX_NOME = 255;

const texto = (valor) => String(valor ?? "").trim();

function erroDinheiro(valor, rotulo, maximo) {
  const limpo = texto(valor).replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(limpo)) return `${rotulo} deve ser maior ou igual a zero, com até 2 casas decimais.`;
  if (maximo != null && Number(limpo) > maximo) {
    return `${rotulo} deve ser no máximo R$ ${maximo.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}.`;
  }
  return null;
}

function erroInteiro(valor, rotulo, { permiteNegativo = false } = {}) {
  const limpo = texto(valor);
  if (!limpo) return `Informe ${rotulo}.`;
  if (!(permiteNegativo ? /^-?\d+$/ : /^\d+$/).test(limpo)) {
    return permiteNegativo ? "Use um número inteiro." : "Use um número inteiro maior ou igual a zero.";
  }
  return null;
}

// Validação no cliente, espelhando o ProdutoRequestDTO. Devolve { campo: mensagem } só com os campos inválidos.
// qtdUnidade: no cadastro, vazio = 0 (saldo inicial); na edição é obrigatório. Negativo é aceito (o DTO só exige não nulo).
// Dose: sem embalagem/qtd mínima/qtd unidade; exige garrafa de origem e 0 < volume da dose <= volume da garrafa.
// Drink: sem embalagem/qtd mínima/qtd unidade; volume opcional (se preenchido, inteiro >= 0).
// Combo: só nome, preço, categoria e imagem (embalagem, volume, qtds e custo ficam escondidos e não bloqueiam).
function validarProduto(form, { cadastro, garrafas = [] }) {
  const erros = {};
  if (!texto(form.nome)) erros.nome = "Informe o nome do produto.";
  else if (texto(form.nome).length > TAMANHO_MAX_NOME) erros.nome = `Use no máximo ${TAMANHO_MAX_NOME} caracteres.`;

  if (!texto(form.preco)) erros.preco = "Informe o preço de venda.";
  else {
    const erro = erroDinheiro(form.preco, "Preço", PRECO_MAXIMO);
    if (erro) erros.preco = erro;
  }

  const custo = lerCusto(form.custoUnitario);
  if (custo.erro && !ehCombo(form)) erros.custoUnitario = custo.erro;

  if (ehCombo(form)) {
    // Nada a validar além dos campos comuns.
  } else if (ehDose(form)) {
    const garrafa = garrafas.find((g) => String(g.idProduto) === String(form.idProdutoPai));
    if (!texto(form.idProdutoPai)) erros.idProdutoPai = "Selecione a garrafa de origem.";
    else if (!garrafa) erros.idProdutoPai = "Garrafa de origem inválida. Escolha outra.";

    const volume = erroInteiro(form.volumeMl, "o volume da dose em ml");
    if (volume) erros.volumeMl = volume;
    else if (Number(form.volumeMl) <= 0) erros.volumeMl = "O volume da dose deve ser maior que zero.";
    else if (garrafa && Number(form.volumeMl) > Number(garrafa.volumeMl)) {
      erros.volumeMl = `A dose não pode passar do volume da garrafa (${Number(garrafa.volumeMl).toLocaleString("pt-BR")} ml).`;
    }
  } else if (ehDrink(form)) {
    if (texto(form.volumeMl)) {
      const volume = erroInteiro(form.volumeMl, "o volume do drink em ml");
      if (volume) erros.volumeMl = volume;
    }
  } else {
    if (!EMBALAGENS[form.embalagem]) erros.embalagem = "Selecione a embalagem.";

    const volume = erroInteiro(form.volumeMl, "o volume em ml");
    if (volume) erros.volumeMl = volume;
    const minimo = erroInteiro(form.qtdMinima, "a quantidade mínima");
    if (minimo) erros.qtdMinima = minimo;
    if (!(cadastro && !texto(form.qtdUnidade))) {
      const unidade = erroInteiro(form.qtdUnidade, "a quantidade em estoque", { permiteNegativo: true });
      if (unidade) erros.qtdUnidade = unidade;
    }
  }

  if (!CATEGORIAS_FORM[form.categoria]) erros.categoria = "Selecione a categoria.";

  const imagem = erroUrlImagem(form.imagem);
  if (imagem) erros.imagem = imagem;
  return erros;
}

// Aviso que não bloqueia: custo acima do preço de venda.
function custoAcimaDoPreco(form) {
  const custo = lerCusto(form.custoUnitario);
  if (custo.erro || custo.valor == null || erroDinheiro(form.preco, "Preço")) return false;
  return custo.valor > Number(texto(form.preco).replace(",", "."));
}

// Corpo do POST/PUT a partir de um formulário já validado.
// Dose: o DTO exige embalagem, qtdMinima e qtdUnidade não nulos. Vai a embalagem gravada (ou ND) e, na edição, os
// números já gravados (não zera o saldo de dose antiga que ainda controla as próprias garrafas); no cadastro, 0.
// Drink: o mesmo para embalagem/qtdMinima/qtdUnidade; volumeMl vazio vai null e idProdutoPai nunca vai (o back recusa).
// Combo: no cadastro vai embalagem ND, volume e qtds 0 e sem custoUnitario (o custo vem dos componentes). Na edição
// voltam os valores já gravados (o PUT exige todos e null em custoUnitario limparia o custo).
function corpoProduto(form, { cadastro = false } = {}) {
  const dose = ehDose(form);
  const semEstoque = dose || ehDrink(form);
  const inteiroOuZero = (valor) => (/^-?\d+$/.test(texto(valor)) ? Number(texto(valor)) : 0);
  if (ehCombo(form)) {
    const base = {
      nome: texto(form.nome),
      preco: Number(texto(form.preco).replace(",", ".")),
      categoria: form.categoria,
      imagem: texto(form.imagem),
    };
    if (cadastro) return { ...base, embalagem: "ND", volumeMl: 0, qtdMinima: 0, qtdUnidade: 0 };
    const custo = lerCusto(form.custoUnitario);
    return {
      ...base,
      embalagem: EMBALAGENS[form.embalagem] ? form.embalagem : "ND",
      volumeMl: Math.max(0, inteiroOuZero(form.volumeMl)),
      qtdMinima: Math.max(0, inteiroOuZero(form.qtdMinima)),
      qtdUnidade: inteiroOuZero(form.qtdUnidade),
      custoUnitario: custo.erro ? Number(texto(form.custoUnitario)) || null : custo.valor,
    };
  }
  return {
    nome: texto(form.nome),
    preco: Number(texto(form.preco).replace(",", ".")),
    embalagem: semEstoque ? (EMBALAGENS[form.embalagem] ? form.embalagem : "ND") : form.embalagem,
    volumeMl: ehDrink(form) && !texto(form.volumeMl) ? null : Number(form.volumeMl),
    qtdMinima: semEstoque ? Math.max(0, inteiroOuZero(form.qtdMinima)) : Number(form.qtdMinima),
    qtdUnidade: semEstoque ? inteiroOuZero(form.qtdUnidade) : Number(texto(form.qtdUnidade) || 0),
    ...(dose ? { idProdutoPai: Number(form.idProdutoPai) } : {}),
    categoria: form.categoria,
    // D-O: vazio remove a imagem.
    imagem: texto(form.imagem),
    // Vazio = null (no PUT, null limpa o custo).
    custoUnitario: lerCusto(form.custoUnitario).valor,
  };
}

// Texto de ajuda do "Preço de custo" por categoria (só texto; a regra é a mesma para todas).
function dicaCusto(categoria) {
  if (categoria === "BEBIDA_FRACIONADA") {
    return "Opcional. Vazio = calculado pela garrafa de origem (custo da garrafa × ml da dose ÷ ml da garrafa). Preencha para sobrescrever.";
  }
  if (categoria === "DRINK") {
    return "Opcional. Vazio = soma do custo dos ingredientes (ml proporcional da garrafa + unidades). Preencha para sobrescrever.";
  }
  return "Opcional. Deixe vazio se não souber.";
}

// Mesmos rótulos das demais telas (utils/categorias).
const CATEGORIAS_FORM = Object.fromEntries(
  ["BEBIDA_UNIDADE", "BEBIDA_FRACIONADA", "DIVERSOS", "DRINK", "COMBO"].map((codigo) => [codigo, rotuloCategoria(codigo)])
);

// Campos do produto, iguais no cadastro e na edição. "erros" já vem filtrado (só o que deve aparecer).
function CamposProduto({ form, setForm, erros, cadastro, precoBloqueado, garrafas }) {
  const dose = ehDose(form);
  const drink = ehDrink(form);
  const combo = ehCombo(form);
  // Dose, drink e combo não têm embalagem, qtd mínima nem qtd unidade no formulário.
  const semEstoque = dose || drink || combo;
  // Aviso de combo/drink: sem estoque próprio, a composição é montada depois de salvar (ou no botão Composição).
  const avisoComposicao = combo
    ? cadastro
      ? "Combo não tem estoque próprio. No próximo passo você escolhe os itens e as quantidades; a venda baixa o estoque de cada item."
      : "Combo não tem estoque próprio. Os itens e as quantidades ficam na Composição (botão na tabela); a venda baixa o estoque de cada item."
    : drink
      ? cadastro
        ? "Drink não tem estoque próprio. No próximo passo você escolhe os ingredientes (em ml ou unidades); a venda baixa o estoque deles."
        : "Drink não tem estoque próprio. Os ingredientes (em ml ou unidades) ficam na Composição (botão na tabela); a venda baixa o estoque deles."
      : null;
  const alterar = (campo) => (e) => setForm({ ...form, [campo]: e.target.value });
  const invalido = (campo) => (erros[campo] ? "true" : undefined);
  const id = (campo) => `${cadastro ? "novo" : "editar"}-${campo}`;
  const erroDe = (campo) =>
    erros[campo] ? <small id={`${id(campo)}-erro`} className="campo-erro">{erros[campo]}</small> : null;
  const descrito = (campo, comDica) =>
    erros[campo] ? `${id(campo)}-erro` : comDica ? `${id(campo)}-dica` : undefined;
  const obrigatorio = <span className="campo-obrigatorio" aria-hidden="true">*</span>;

  return (
    <div className="grade-campos">
      <label className="campo campo-inteiro">
        <span>Nome {obrigatorio}</span>
        <input
          value={form.nome}
          maxLength={TAMANHO_MAX_NOME}
          required
          aria-invalid={invalido("nome")}
          aria-describedby={descrito("nome")}
          onChange={alterar("nome")}
        />
        {erroDe("nome")}
      </label>

      <label className="campo">
        <span>Preço de venda (R$) {obrigatorio}</span>
        <input
          type="number"
          min="0"
          step="0.01"
          inputMode="decimal"
          value={form.preco}
          required
          disabled={precoBloqueado}
          title={precoBloqueado ? "Você não tem permissão para alterar preços" : undefined}
          aria-invalid={invalido("preco")}
          aria-describedby={descrito("preco")}
          onChange={alterar("preco")}
        />
        {erroDe("preco")}
      </label>

      {!combo && (
        <label className="campo">
          Preço de custo (R$)
          <input
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            placeholder="Opcional"
            value={form.custoUnitario}
            aria-invalid={invalido("custoUnitario")}
            aria-describedby={descrito("custoUnitario", true)}
            onChange={alterar("custoUnitario")}
          />
          {erroDe("custoUnitario") || (
            custoAcimaDoPreco(form) ? (
              <small id={`${id("custoUnitario")}-dica`} className="campo-aviso" role="status">
                Custo acima do preço de venda: a venda dará prejuízo
              </small>
            ) : (
              <small id={`${id("custoUnitario")}-dica`} className="campo-dica">{dicaCusto(form.categoria)}</small>
            )
          )}
        </label>
      )}

      {!semEstoque && (
        <label className="campo">
          <span>Embalagem {obrigatorio}</span>
          <select
            value={form.embalagem}
            required
            aria-invalid={invalido("embalagem")}
            aria-describedby={descrito("embalagem")}
            onChange={alterar("embalagem")}
          >
            <option value="">Selecione uma embalagem</option>
            {Object.entries(EMBALAGENS).map(([codigo, rotulo]) => (
              <option key={codigo} value={codigo}>{rotulo}</option>
            ))}
          </select>
          {erroDe("embalagem")}
        </label>
      )}

      <label className="campo">
        <span>Categoria {obrigatorio}</span>
        <select
          value={form.categoria}
          required
          aria-invalid={invalido("categoria")}
          aria-describedby={erros.categoria ? `${id("categoria")}-erro` : avisoComposicao ? `${id("composicao")}-aviso` : undefined}
          onChange={alterar("categoria")}
        >
          <option value="">Selecione uma categoria</option>
          {Object.entries(CATEGORIAS_FORM).map(([codigo, rotulo]) => (
            <option key={codigo} value={codigo}>{rotulo}</option>
          ))}
        </select>
        {erroDe("categoria")}
      </label>

      {dose && (
        <label className="campo">
          <span>Garrafa de origem {obrigatorio}</span>
          <select
            value={form.idProdutoPai}
            required
            aria-invalid={invalido("idProdutoPai")}
            aria-describedby={descrito("idProdutoPai", true)}
            onChange={alterar("idProdutoPai")}
          >
            <option value="">Selecione a garrafa</option>
            {garrafas.map((g) => (
              <option key={g.idProduto} value={g.idProduto}>
                {g.nome} · {Number(g.volumeMl).toLocaleString("pt-BR")} ml{inativo(g) ? " (excluída)" : ""}
              </option>
            ))}
          </select>
          {erroDe("idProdutoPai") || (
            <small id={`${id("idProdutoPai")}-dica`} className="campo-dica">
              {garrafas.length === 0
                ? "Nenhuma garrafa (Bebida unidade ativa com volume) cadastrada."
                : "A dose não tem estoque próprio: a venda baixa o ml desta garrafa."}
            </small>
          )}
        </label>
      )}

      {avisoComposicao && (
        <p id={`${id("composicao")}-aviso`} className="aviso aviso-alerta campo-inteiro" role="status">
          {avisoComposicao}
        </p>
      )}

      {!combo && (
        <label className="campo">
          <span>
            {dose ? "Volume da dose (ml)" : drink ? "Volume do drink (ml)" : "Volume (ml)"} {!drink && obrigatorio}
          </span>
          <input
            type="number"
            min={dose ? "1" : "0"}
            step="1"
            inputMode="numeric"
            placeholder={drink ? "Opcional" : undefined}
            value={form.volumeMl}
            required={!drink}
            aria-invalid={invalido("volumeMl")}
            aria-describedby={descrito("volumeMl")}
            onChange={alterar("volumeMl")}
          />
          {erroDe("volumeMl")}
        </label>
      )}

      {!semEstoque && (
        <>
          <label className="campo">
            <span>Qtd mínima {obrigatorio}</span>
            <input
              type="number"
              min="0"
              step="1"
              inputMode="numeric"
              value={form.qtdMinima}
              required
              aria-invalid={invalido("qtdMinima")}
              aria-describedby={descrito("qtdMinima")}
              onChange={alterar("qtdMinima")}
            />
            {erroDe("qtdMinima")}
          </label>

          <label className="campo">
            <span>Qtd unidade {!cadastro && obrigatorio}</span>
            <input
              type="number"
              step="1"
              inputMode="numeric"
              placeholder={cadastro ? "0" : undefined}
              value={form.qtdUnidade}
              required={!cadastro}
              aria-invalid={invalido("qtdUnidade")}
              aria-describedby={descrito("qtdUnidade", cadastro)}
              onChange={alterar("qtdUnidade")}
            />
            {erroDe("qtdUnidade") ||
              (cadastro && <small id={`${id("qtdUnidade")}-dica`} className="campo-dica">Saldo inicial. Vazio = 0.</small>)}
          </label>
        </>
      )}

      <label className="campo campo-inteiro">
        Imagem (URL)
        <input
          type="url"
          inputMode="url"
          maxLength={TAMANHO_MAX_IMAGEM}
          placeholder="https://... (opcional)"
          value={form.imagem ?? ""}
          aria-invalid={invalido("imagem")}
          aria-describedby={descrito("imagem", true)}
          onChange={alterar("imagem")}
        />
        {erroDe("imagem") || (
          <small id={`${id("imagem")}-dica`} className="campo-dica">Deixe vazio para ficar sem imagem.</small>
        )}
      </label>
    </div>
  );
}

// Antes da primeira tentativa de salvar, só aparecem os erros de campos opcionais já preenchidos (imagem, custo).
function errosVisiveis(erros, form, tentou) {
  if (tentou) return erros;
  const visiveis = {};
  for (const campo of ["imagem", "custoUnitario"]) {
    if (erros[campo] && texto(form[campo])) visiveis[campo] = erros[campo];
  }
  return visiveis;
}

// Leva o foco ao primeiro campo inválido do modal aberto.
function focarPrimeiroErro() {
  requestAnimationFrame(() => document.querySelector('.modal [aria-invalid="true"]')?.focus());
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

// Selo "Sem composição": GET /combos devolve uma linha por componente de cada combo/drink; agrupa pelo dono
// (produtoPai). Falha (ou resposta fora do formato) devolve null: a lista segue normal, só sem o selo.
async function carregarComposicoes() {
  try {
    const token = localStorage.getItem("tokenAdega");
    const resposta = await api.get("/combos", { headers: { Authorization: `Bearer ${token}` } });
    if (!Array.isArray(resposta.data)) return null;
    const ids = new Set();
    for (const linha of resposta.data) {
      const id = linha?.produtoPai?.idProduto;
      if (id != null) ids.add(id);
    }
    return ids;
  } catch (error) {
    console.error("Não foi possível carregar as composições.", error);
    return null;
  }
}

// Atualiza o selo depois de salvar uma composição no modal (sem recarregar a lista).
function marcarComposicao(ids, idProduto, temItens) {
  if (!ids) return ids;
  const novo = new Set(ids);
  if (temItens) novo.add(idProduto);
  else novo.delete(idProduto);
  return novo;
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
  // Set com os ids de combo/drink que têm ao menos um componente (GET /combos). null = não carregou: sem selo.
  const [comComposicao, setComComposicao] = useState(null);

  const podeCriar = temPermissao("produtos_criar");
  const podeExcluir = temPermissao("produtos_excluir");
  const podeVerPrecos = temPermissao("produtos_preco");
  const podeDarEntrada = temPermissao("estoque_entrada");
  const podeVerMovimentos = temPermissao("estoque_historico");
  const navigate = useNavigate();

  // Repor estoque e nota fiscal só oferecem ativos, mesmo com "Mostrar inativos" ligado (e nunca drink: sem saldo próprio).
  const produtosAtivos = produtos.filter((p) => !inativo(p) && !semSaldoProprio(p));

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

  const [formEditar, setFormEditar] = useState({ ...FORM_PRODUTO_VAZIO, idProduto: "" });
  const [formAdicionar, setFormAdicionar] = useState(FORM_PRODUTO_VAZIO);
  // Erros de campo aparecem depois da primeira tentativa de salvar (e somem ao reabrir o modal).
  const [tentouEditar, setTentouEditar] = useState(false);
  const [tentouAdicionar, setTentouAdicionar] = useState(false);
  const [enviandoProduto, setEnviandoProduto] = useState(false);

  const [formAdicionarEstoque, setFormAdicionarEstoque] = useState({
    idProduto: "",
    quantidade: "",
    motivo: "",
  });

  async function carregarProdutos(incluirInativos) {
    const token = localStorage.getItem("tokenAdega");
    carregarVolumesAbertos().then(setVolumesAbertos);
    carregarComposicoes().then(setComComposicao);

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
      console.error("Não foi possível carregar os produtos.", error.response ? textoDoErro(error.response.data) : error);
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
          custoUnitario: produto.custoUnitario ?? null,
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
      // "??" e não "||": preço, volume e saldo podem ser 0. Embalagem ND (não definida) volta vazia: tem que escolher.
      setFormEditar({
        nome: produto.nome ?? "",
        preco: produto.preco != null ? String(produto.preco) : "",
        embalagem: EMBALAGENS[produto.embalagem] ? produto.embalagem : "",
        volumeMl: produto.volumeMl != null ? String(produto.volumeMl) : "",
        qtdMinima: produto.qtdMinimo != null ? String(produto.qtdMinimo) : "",
        qtdUnidade: produto.qtdUnidade != null ? String(produto.qtdUnidade) : "",
        categoria: categoriaDe(produto) || "",
        imagem: produto.imagem ?? "",
        custoUnitario: produto.custoUnitario != null ? String(produto.custoUnitario) : "",
        idProdutoPai: idPaiDe(produto) != null ? String(idPaiDe(produto)) : "",
        paiOriginal: produto.produtoPai ?? null,
        idProduto: idProduto,
      });
      setTentouEditar(false);
      setModalEditar(true);
    }
  }

  function fecharEditar() {
    setModalEditar(false);
    setFormEditar({ ...FORM_PRODUTO_VAZIO, idProduto: "" });
    setTentouEditar(false);
  }

  function abrirCadastro() {
    setFormAdicionar(FORM_PRODUTO_VAZIO);
    setTentouAdicionar(false);
    setModalAdicionar(true);
  }

  function fecharCadastro() {
    setModalAdicionar(false);
    setFormAdicionar(FORM_PRODUTO_VAZIO);
    setTentouAdicionar(false);
  }

  async function salvar() {
    if (enviandoProduto) return;
    const token = localStorage.getItem("tokenAdega");
    const erros = validarProduto(formEditar, { cadastro: false, garrafas: garrafasDeOrigem(produtos, formEditar) });
    if (Object.keys(erros).length > 0) {
      setTentouEditar(true);
      focarPrimeiroErro();
      return;
    }

    setEnviandoProduto(true);
    try {
      await api.put(`/produtos/${formEditar.idProduto}`, corpoProduto(formEditar), {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      fecharEditar();
      avisar("Produto atualizado.");
      carregarProdutos(mostrarInativos);
    } catch (error) {
      console.error(error);
      avisar(mensagemDoErro(error, "Não foi possível salvar o produto."), "erro");
    } finally {
      setEnviandoProduto(false);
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
    if (enviandoProduto) return;
    const token = localStorage.getItem("tokenAdega");

    if (!token) {
      avisar("Sua sessão expirou. Entre novamente.", "erro");
      return;
    }

    const erros = validarProduto(formAdicionar, { cadastro: true, garrafas: garrafasDeOrigem(produtos, formAdicionar) });
    if (Object.keys(erros).length > 0) {
      setTentouAdicionar(true);
      focarPrimeiroErro();
      return;
    }

    const produto = corpoProduto(formAdicionar, { cadastro: true });
    setEnviandoProduto(true);
    try {
      const resposta = await api.post("/produtos", produto, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      // Combo ou drink novo (D-P): abre a composição em seguida, já em edição (sem ela o combo não baixa nada e o
      // drink nem pode ser vendido).
      const novoCombo = produto.categoria === "COMBO" && resposta.data?.idProduto != null;
      const novoDrink = produto.categoria === "DRINK" && resposta.data?.idProduto != null;
      avisar(
        novoCombo
          ? "Combo cadastrado. Monte a composição para a venda baixar os componentes do estoque."
          : novoDrink
            ? "Drink cadastrado. Monte a composição para a venda baixar os ingredientes do estoque."
            : produto.qtdUnidade > 0
            ? "Produto cadastrado. O saldo inicial foi registrado no histórico de estoque."
            : "Produto cadastrado."
      );
      fecharCadastro();
      carregarProdutos(mostrarInativos);
      if (novoCombo || novoDrink) setComposicaoDe({ ...resposta.data, iniciarEdicao: true });
    } catch (error) {
      console.error(error);
      avisar(mensagemDoErro(error, "Não foi possível cadastrar o produto."), "erro");
    } finally {
      setEnviandoProduto(false);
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
    if (filtroEstoque && semSaldoProprio(produto)) return false;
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

  const temAlteracaoNF = Boolean(textoNotaFiscal || itensNotaFiscal.length > 0);

  function fecharNotaFiscal() {
    if (temAlteracaoNF) {
      setConfirmarSaidaNF(true);
    } else {
      setModalNotaFiscal(false);
      setArquivoNotaFiscal(null);
      setTextoNotaFiscal("");
      setItensNotaFiscal([]);
    }
  }

  const textoSituacao = { zerado: "Sem estoque", baixo: "No mínimo ou abaixo" };
  const seloSituacao = { zerado: "selo selo-perigo", baixo: "selo selo-alerta" };

  return (
    <section className="pagina produtos">
      <header className="cabecalho-pagina">
        <div>
          <h1>Produtos</h1>
          <p>Gerencie os produtos, estoques da sua adega.</p>
        </div>

        <div className="cabecalho-pagina-acoes produtos-acoes-topo">
          <Buscar placeholder="Buscar por nome ou código..." onSearch={mudarFiltro(setTextoBusca)} />

          {podeDarEntrada && (
            <button type="button" className="btn-secundario" onClick={() => setModalNotaFiscal(true)}>
              <FileText size={16} aria-hidden="true" />
              Ler nota fiscal
            </button>
          )}

          {podeDarEntrada && (
            <button type="button" className="btn-secundario" onClick={() => setModalAdicionarEstoque(true)}>
              <img className="produtos-icone-estoque" src={iconCaixaEstoque} alt="" />
              Repor estoque
            </button>
          )}

          {podeCriar && (
            <button type="button" className="btn-primario" onClick={abrirCadastro}>
              <Plus size={16} aria-hidden="true" />
              Cadastrar produto
            </button>
          )}
        </div>
      </header>

      <div className="filtros-linha">
        <label className="campo">
          Categoria
          <select value={filtroCategoria} onChange={(e) => mudarFiltro(setFiltroCategoria)(e.target.value)}>
            <option value="">Todas as categorias</option>
            {categoriasPresentes.map((codigo) => (
              <option key={codigo} value={codigo}>{rotuloCategoria(codigo)}</option>
            ))}
          </select>
        </label>
        <label className="campo">
          Estoque
          <select value={filtroEstoque} onChange={(e) => mudarFiltro(setFiltroEstoque)(e.target.value)}>
            {Object.entries(FILTROS_ESTOQUE).map(([codigo, rotulo]) => (
              <option key={codigo} value={codigo}>{rotulo}</option>
            ))}
          </select>
        </label>
        <label className="check">
          <input
            type="checkbox"
            checked={mostrarInativos}
            onChange={(e) => alternarInativos(e.target.checked)}
          />
          Mostrar inativos
        </label>
        <span className="filtros-linha-contagem" role="status">
          {produtosFiltrados.length} {produtosFiltrados.length === 1 ? "produto" : "produtos"}
        </span>
      </div>

      <div className="tabela-wrap">
        <table className="tabela produtos-tabela">
          <thead>
            <tr>
              <th>Produto</th>
              <th>Categoria</th>
              <th className="num">Estoque</th>
              <th className="num">Mínimo</th>
              <th className="num">Preço de custo</th>
              <th className="num">Preço de venda</th>
              <th className="acoes">Ações</th>
            </tr>
          </thead>

          <tbody>
            {erroCarregar ? (
              <tr>
                <td colSpan="7">
                  <Estado tipo="erro" icone={<img src={iconCaixa} alt="" />} titulo="Erro ao carregar produtos">
                    Não foi possível carregar os produtos agora. Tente novamente em instantes.
                  </Estado>
                </td>
              </tr>
            ) : produtosFiltrados.length === 0 ? (
              <tr>
                <td colSpan="7">
                  <Estado
                    icone={<img src={iconCaixa} alt="" />}
                    titulo={filtrosAtivos ? "Nenhum produto encontrado com esses filtros." : "Nenhum produto cadastrado."}
                  />
                </td>
              </tr>
            ) : (
              produtosPaginados.map((item) => {
                const situacao = situacaoEstoque(item);
                const aberto = volumesAbertos?.[item.idProduto];
                return (
                  <tr key={item.idProduto} className={inativo(item) ? "linha-esmaecida" : undefined}>
                    <td>
                      <div className="produto-nome">
                        <MiniaturaProduto key={item.imagem || "sem-imagem"} url={item.imagem} />
                        <span>{item.nome}</span>
                        {inativo(item) && <span className="selo">Inativo</span>}
                        {temComposicao(item) && comComposicao && !comComposicao.has(item.idProduto) && (
                          <span
                            className="selo selo-alerta"
                            title={categoriaDe(item) === "DRINK"
                              ? "Sem ingredientes: o drink não pode ser vendido. Use o botão Composição."
                              : "Sem componentes: a venda não baixa nada do estoque. Use o botão Composição."}
                          >
                            Sem composição
                          </span>
                        )}
                      </div>
                    </td>
                    <td><span className="selo">{rotuloCategoria(categoriaDe(item))}</span></td>
                    <td className="num">
                      {semSaldoProprio(item) ? (
                        <span className="texto-suave" title="Sem estoque próprio: a venda baixa os ingredientes">—</span>
                      ) : (
                        <span
                          className={seloSituacao[situacao] || "produtos-saldo"}
                          title={textoSituacao[situacao]}
                        >
                          {saldoDe(item)}
                        </span>
                      )}
                      {textoSituacao[situacao] && <span className="somente-leitor"> ({textoSituacao[situacao]})</span>}
                      {categoriaDe(item) === "BEBIDA_FRACIONADA" && volumesAbertos && (
                        <span className="produtos-fracionado">
                          {saldoDe(item) === 1 ? "garrafa fechada" : "garrafas fechadas"}
                          <br />
                          {aberto
                            ? `+ ${formatarMl(aberto.ml)} aberto${aberto.garrafas > 1 ? ` (${aberto.garrafas} garrafas)` : ""}`
                            : "nenhuma aberta"}
                        </span>
                      )}
                    </td>
                    <td className="num">{semSaldoProprio(item) ? "—" : minimoDe(item) ?? "—"}</td>
                    <td className="num">
                      {item.custoUnitario == null ? (
                        <span className="texto-suave" title="Preço de custo não informado">—</span>
                      ) : (
                        `R$ ${Number(item.custoUnitario).toFixed(2)}`
                      )}
                    </td>
                    <td className="num">R$ {Number(item.preco || 0).toFixed(2)}</td>
                    <td className="acoes">
                      <div className="grupo-acoes produtos-acoes">
                        {podeCriar && (
                          <button
                            type="button"
                            className="btn-icone btn-icone-marca"
                            title="Editar"
                            aria-label={`Editar ${item.nome}`}
                            onClick={() => abrirModalEditar(item.idProduto)}
                          >
                            <Pencil size={16} aria-hidden="true" />
                          </button>
                        )}
                        {podeVerPrecos && (
                          <button
                            type="button"
                            className="btn-icone"
                            title="Histórico de preços"
                            aria-label={`Histórico de preços de ${item.nome}`}
                            onClick={() => setHistoricoDe(item)}
                          >
                            <History size={16} aria-hidden="true" />
                          </button>
                        )}
                        {podeVerMovimentos && (
                          <button
                            type="button"
                            className="btn-icone"
                            title="Movimentações"
                            aria-label={`Movimentações de ${item.nome}`}
                            onClick={() => navigate(`/historico-estoque?idProduto=${item.idProduto}`)}
                          >
                            <ArrowLeftRight size={16} aria-hidden="true" />
                          </button>
                        )}
                        {temComposicao(item) && (
                          <button
                            type="button"
                            className="btn-icone"
                            title="Composição"
                            aria-label={`Composição de ${item.nome}`}
                            onClick={() => setComposicaoDe(item)}
                          >
                            <Layers size={16} aria-hidden="true" />
                          </button>
                        )}
                        {podeCriar && inativo(item) && (
                          <button
                            type="button"
                            className="btn-icone btn-icone-marca"
                            title="Reativar"
                            aria-label={`Reativar ${item.nome}`}
                            onClick={() => reativar(item)}
                          >
                            <RotateCcw size={16} aria-hidden="true" />
                          </button>
                        )}
                        {podeExcluir && !inativo(item) && (
                          <button
                            type="button"
                            className="btn-icone btn-icone-perigo"
                            title="Excluir"
                            aria-label={`Excluir ${item.nome}`}
                            onClick={() => abrirModalExcluir(item)}
                          >
                            <Trash2 size={16} aria-hidden="true" />
                          </button>
                        )}
                        {!podeCriar && !podeVerPrecos && !podeExcluir && !podeVerMovimentos && !temComposicao(item) && (
                          <span className="texto-suave">—</span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {totalPaginas > 1 && (
        <nav className="paginacao" aria-label="Paginação dos produtos">
          <button
            type="button"
            disabled={paginaVisivel === 1}
            onClick={() => setPaginaAtual(paginaVisivel - 1)}
          >
            Anterior
          </button>

          {Array.from({ length: totalPaginas }, (_, index) => (
            <button
              type="button"
              key={index + 1}
              aria-current={paginaVisivel === index + 1 ? "page" : undefined}
              onClick={() => setPaginaAtual(index + 1)}
            >
              {index + 1}
            </button>
          ))}

          <button
            type="button"
            disabled={paginaVisivel === totalPaginas}
            onClick={() => setPaginaAtual(paginaVisivel + 1)}
          >
            Próxima
          </button>
        </nav>
      )}

      {mensagem && (
        <div className={`toast toast-${tipoMensagem}`} role={tipoMensagem === "erro" ? "alert" : "status"}>
          <span>{mensagem}</span>
          <button type="button" className="toast-fechar" aria-label="Fechar mensagem" onClick={() => setMensagem("")}>
            ×
          </button>
        </div>
      )}

      {composicaoDe && (
        <ComposicaoCombo
          combo={composicaoDe}
          produtos={produtos}
          podeEditar={podeCriar}
          iniciarEdicao={Boolean(composicaoDe.iniciarEdicao)}
          onFechar={() => setComposicaoDe(null)}
          onSalvo={(dados) =>
            setComComposicao((ids) =>
              marcarComposicao(ids, composicaoDe.idProduto, (dados?.componentes ?? []).length > 0)
            )
          }
        />
      )}
      {historicoDe && (
        <HistoricoPrecoProduto produto={historicoDe} onFechar={() => setHistoricoDe(null)} />
      )}

      {/* MODAL LER NOTA FISCAL */}
      {modalNotaFiscal &&
        createPortal(
          <div className="modal-camada" onClick={fecharNotaFiscal}>
            <div
              className="modal modal-largo"
              role="dialog"
              aria-modal="true"
              aria-labelledby="nf-titulo"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="nota-fiscal-cabecalho">
                <div className="nota-fiscal-cabecalho-icone">
                  <FileText size={26} aria-hidden="true" />
                </div>
                <div>
                  <h2 id="nf-titulo" className="modal-titulo">Ler Nota Fiscal</h2>
                  <p className="modal-subtitulo">Selecione ou arraste o arquivo da nota fiscal para leitura e cadastro dos produtos.</p>
                </div>
                <button
                  type="button"
                  className="btn-icone"
                  aria-label="Fechar leitura da nota fiscal"
                  onClick={fecharNotaFiscal}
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

              <p className="campo-dica">Formatos aceitos: PDF, JPG, PNG e outras imagens</p>

              {textoNotaFiscal && (
                <label className="campo">
                  Texto extraído:
                  <textarea value={textoNotaFiscal} readOnly rows={10} />
                </label>
              )}

              {textoNotaFiscal && itensNotaFiscal.length > 0 && (
                <div className="campo">
                  Produtos encontrados:
                  <div className="tabela-wrap">
                    <table className="tabela">
                      <thead>
                        <tr>
                          <th>Produto</th>
                          <th className="num">Qtd NF</th>
                          <th className="num">Estoque atual</th>
                          <th className="num">Novo estoque</th>
                        </tr>
                      </thead>

                      <tbody>
                        {itensNotaFiscal.map((item) => (
                          <tr key={item.idProduto}>
                            <td>{item.nome}</td>
                            <td className="num">{item.quantidade}</td>
                            <td className="num">{item.estoqueAtual}</td>
                            <td className="num">{item.novoEstoque}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              <div className="modal-acoes">
                <button type="button" className="btn-secundario" onClick={fecharNotaFiscal}>
                  Fechar
                </button>

                <button
                  type="button"
                  className={itensNotaFiscal.length > 0 ? "btn-secundario" : "btn-primario"}
                  onClick={lerNotaFiscal}
                  disabled={carregandoNotaFiscal}
                >
                  <FileText size={16} aria-hidden="true" />
                  {carregandoNotaFiscal ? "Lendo..." : "Ler NF"}
                </button>

                {itensNotaFiscal.length > 0 && (
                  <button type="button" className="btn-primario" onClick={confirmarEntradaNotaFiscal}>
                    Confirmar entrada no estoque
                  </button>
                )}
              </div>

              {confirmarSaidaNF && (
                <div className="modal-camada produtos-confirmacao">
                  <div
                    className="modal produtos-confirmacao-caixa"
                    role="alertdialog"
                    aria-modal="true"
                    aria-labelledby="nf-sair-titulo"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <h3 id="nf-sair-titulo" className="modal-titulo">Tem certeza que deseja sair sem finalizar?</h3>

                    <div className="modal-acoes">
                      <button type="button" className="btn-secundario" onClick={() => setConfirmarSaidaNF(false)}>
                        Não
                      </button>
                      <button
                        type="button"
                        className="btn-perigo"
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
            className="modal-camada"
            onClick={() => {
              setModalProdutoOrigem("editar");
              setConfirmarSaidaProduto(true);
            }}
          >
            <form
              className="modal modal-largo"
              role="dialog"
              aria-modal="true"
              aria-labelledby="produto-editar-titulo"
              noValidate
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                salvar();
              }}
            >
              <h3 id="produto-editar-titulo" className="modal-titulo">
                <Pencil size={20} aria-hidden="true" />
                Editar Produto
              </h3>

              <CamposProduto
                form={formEditar}
                setForm={setFormEditar}
                erros={errosVisiveis(
                  validarProduto(formEditar, { cadastro: false, garrafas: garrafasDeOrigem(produtos, formEditar) }),
                  formEditar,
                  tentouEditar
                )}
                garrafas={garrafasDeOrigem(produtos, formEditar)}
                cadastro={false}
                precoBloqueado={!temPermissao("produtos_preco")}
              />

              <div className="modal-acoes">
                <button type="button" className="btn-secundario" onClick={fecharEditar}>Cancelar</button>
                <button type="submit" className="btn-primario" disabled={enviandoProduto}>
                  {enviandoProduto ? "Salvando..." : "Salvar"}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* MODAL ADICIONAR NOVO PRODUTO */}
      {modalAdicionar &&
        createPortal(
          <div
            className="modal-camada"
            onClick={() => {
              setModalProdutoOrigem("adicionar");
              setConfirmarSaidaProduto(true);
            }}
          >
            <form
              className="modal modal-largo"
              role="dialog"
              aria-modal="true"
              aria-labelledby="produto-novo-titulo"
              noValidate
              onClick={(e) => e.stopPropagation()}
              onSubmit={(e) => {
                e.preventDefault();
                adicionar();
              }}
            >
              <div>
                <h3 id="produto-novo-titulo" className="modal-titulo">
                  <img className="produtos-icone-modal" src={iconCaixa} alt="" />
                  Novo Produto
                </h3>
                <p className="modal-subtitulo">Preencha as informações para cadastrar um novo produto no seu estoque</p>
              </div>

              <CamposProduto
                form={formAdicionar}
                setForm={setFormAdicionar}
                erros={errosVisiveis(
                  validarProduto(formAdicionar, { cadastro: true, garrafas: garrafasDeOrigem(produtos, formAdicionar) }),
                  formAdicionar,
                  tentouAdicionar
                )}
                garrafas={garrafasDeOrigem(produtos, formAdicionar)}
                cadastro
                precoBloqueado={false}
              />

              <div className="modal-acoes">
                <button type="button" className="btn-secundario" onClick={fecharCadastro}>
                  Cancelar
                </button>
                <button type="submit" className="btn-primario" disabled={enviandoProduto}>
                  {enviandoProduto
                    ? "Salvando..."
                    : ehCombo(formAdicionar) || ehDrink(formAdicionar)
                      ? "Cadastrar e montar composição"
                      : "Adicionar"}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}

      {/* MODAL ADICIONAR AO ESTOQUE */}
      {modalAdicionarEstoque &&
        createPortal(
          <div className="modal-camada">
            <div className="modal" role="dialog" aria-modal="true" aria-labelledby="produto-estoque-titulo">
              <div>
                <h3 id="produto-estoque-titulo" className="modal-titulo">
                  <img className="produtos-icone-modal" src={iconCaixa} alt="" />
                  Adicionar ao Estoque
                </h3>
                <p className="modal-subtitulo">Selecione o produto e informe a quantidade</p>
              </div>

              <label className="campo">
                <span>Nome <span className="campo-obrigatorio">*</span></span>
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
              </label>

              <label className="campo">
                <span>Quantidade <span className="campo-obrigatorio">*</span></span>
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
              </label>

              <label className="campo">
                Motivo (opcional)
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
              </label>

              <div className="modal-acoes">
                <button
                  type="button"
                  className="btn-secundario"
                  onClick={() => {
                    setModalAdicionarEstoque(false);
                    setFormAdicionarEstoque({ idProduto: "", quantidade: "", motivo: "" });
                  }}
                >
                  Cancelar
                </button>
                <button type="button" className="btn-primario" onClick={salvarAdicaoEstoque}>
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
          <div className="modal-camada">
            <div className="modal" role="alertdialog" aria-modal="true" aria-labelledby="produto-excluir-titulo">
              <h3 id="produto-excluir-titulo" className="modal-titulo">Excluir produto</h3>
              <p className="produtos-texto-modal">
                Excluir o produto{" "}
                <strong>{produtoParaExcluir?.nome}</strong>?
              </p>
              <p className="aviso aviso-alerta">
                Ele sai da lista de produtos e do PDV. Vendas antigas, histórico de preços e movimentos de
                estoque são mantidos. Dá para reativar depois em "Mostrar inativos".
              </p>

              <div className="modal-acoes">
                <button
                  type="button"
                  className="btn-secundario"
                  onClick={() => {
                    setModalExcluir(false);
                    setProdutoParaExcluir(null);
                  }}
                >
                  Cancelar
                </button>
                <button type="button" className="btn-perigo" onClick={excluir}>
                  Excluir produto
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {confirmarSaidaProduto &&
        createPortal(
          <div className="modal-camada produtos-confirmacao">
            <div
              className="modal produtos-confirmacao-caixa"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="produto-sair-titulo"
            >
              <h3 id="produto-sair-titulo" className="modal-titulo">Tem certeza que deseja sair sem finalizar?</h3>

              <div className="modal-acoes">
                <button
                  type="button"
                  className="btn-secundario"
                  onClick={() => {
                    setConfirmarSaidaProduto(false);
                    setModalProdutoOrigem(null);
                  }}
                >
                  Não
                </button>

                <button
                  type="button"
                  className="btn-perigo"
                  onClick={() => {
                    if (modalProdutoOrigem === "editar") {
                      fecharEditar();
                    }

                    if (modalProdutoOrigem === "adicionar") {
                      fecharCadastro();
                    }

                    setConfirmarSaidaProduto(false);
                    setModalProdutoOrigem(null);
                  }}
                >
                  Sim
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </section>
  );
}

export default ProductsPage;
