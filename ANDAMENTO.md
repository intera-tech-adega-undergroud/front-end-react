# ANDAMENTO — front-end-react

Última atualização: 07/12/2026. Contrato seguido: `back-end/ANDAMENTO.md` (back no commit 072a7d3).

## Situação

| Bloco | Estado | Commit |
|---|---|---|
| Tarefa 1, Parte A — `DetalheVenda` (itens + divisão do pagamento) | pronto | 6f37f75 |
| Tarefa 2 — resumo do fechamento, sangria, entrada, relatório | pronto | d6871a9 |
| Tarefa 3 — histórico de vendas, cancelamento, `/caixas` com qualquer das duas permissões | pronto | 3bf5996 |
| Tarefa 4.1 — caixas: lista no filtro do histórico e consulta de fechados | pronto | 3bf5996 |
| Tarefa 4.2 — devolução parcial no `DetalheVenda` | pronto | 3bf5996 |
| Tarefa 4.3 — cancelamento com fiado | pronto no back (D-F = opção 1); nada a mudar no front | — |
| Tarefa 5 — Dashboard novo (item 12) | pronto (ranking removido: sem endpoint novo) | pendente (dev) |
| Auditoria itens 8, 9, 10, 11, 14 | registrada (ver seção "Auditoria") | — |
| Tarefa 6 — 2 bugs da auditoria, notificações (item 10), desconto R$/% (item 11) | pronto | f731965 |
| Tarefa 7 — desconto no detalhe/histórico (item 11), tela de venda (item 8) | pronto | e498dc0 |
| Tarefa 8 — histórico de preços (14), exclusão lógica, garrafas (7), produtos (9) | pronto (sem imagem) | a86ce20 |
| Tarefa 9 — fracionados na tabela de Produtos (9), descontos no caixa (11, D-J) | pronto | 2c28e92 |
| Tarefa 10 — inativos (D-N), PDV com item excluído, imagem (D-O), saída em lacrada (D-M) | pronto | 9615d23 |
| Tarefa 11 — "Mais vendidos" no Dashboard (item 12, desejável) | pronto | 132e8a8 |
| Tarefa 12 — entrada com motivo (D-R), perdas de unidade (D-R), histórico de estoque (D-S), composição de combo (D-P) | pronto | e29f688 |
| Tarefa 13 — pagamento de fiado como recebimento no caixa (D-T) | pronto (extrato, estorno e caixa feitos na Tarefa 14) | c3ecbdc |
| Tarefa 14 — extrato do fiado (D-U), estorno de recebimento (D-W), fiado no caixa (D-V), copiar/compartilhar reposição (item 20) | pronto | b4d32ac |
| Tarefa 15 — ranking de vendedores no Dashboard (item 12, desejável) | pronto | 27f5404 |
| Tarefa 16 — promoções (D-Q), promoção no PDV e no detalhe, devolução de combo (item 15), cadastro de combo (D-P) | pronto | 6382f4e |
| Tarefa 17 — padrão visual (tokens + componentes base) em Produtos, Registro Fiado, Caixa e Perfil; campo de custo | pronto | pendente (dev) |
| Tarefa 18 — cadastro e edição de produto: embalagem obrigatória, sem "Pacote", validação por campo, modal limpo | pronto | pendente (dev) |
| Tarefa 19 — PDV com rolagem única, ajustes visuais e cores das demais telas nos tokens | pronto | pendente (dev) |
| Tarefa 20 — lucro bruto no Dashboard, Perfil com usuário logado, devolução proporcional e Motivo obrigatório, validação em Colaboradores | pronto (itens 4 parcial e 7 dependem do back) | pendente (dev) |
| Tarefa 21 — "Itens vendidos" líquido, PDV sem rolagem aninhada, erro do back (total zero) junto ao Finalizar | pronto ("Mais vendidos" líquido depende do back) | pendente (dev) |
| Tarefa 22 — dose com garrafa de origem no cadastro, rótulos Dose/Drink, PDV redesenhado (cartões + carrinho lateral) | pronto (gravar `idProdutoPai` depende do back) | pendente (dev) |
| Etapa 4 — drink sem estoque próprio, composição em ml ou unidades, disponibilidade do drink no PDV | pronto (não testado no navegador) | 796a66e |
| Etapa 5 — perda e amostra de drink pronto em Perdas (POST /drinks/{id}/baixas) | pronto (não testado no navegador) | 65319f9 |
| PDV — estoque negativo permitido (aviso no carrinho em vez de bloqueio) e quantidade digitável | pronto (não testado no navegador) | 6ed461b |
| Etapa 3 do valor das perdas — resumo "Prejuízo no período" em Perdas e coluna Valor (Perdas, histórico de estoque, movimentos da garrafa) | pronto (não testado no navegador) | pendente (dev) |

## Tarefa 4

### 4.1 Listagem de caixas (`GET /caixas/paginados`)

- **Histórico de vendas**: o filtro por caixa virou uma lista de escolha (`#id · responsável · data de abertura`,
  com "(aberto)" quando for o caso). Carrega 100 caixas por vez, do mais novo para o mais antigo, e o
  link "Mostrar caixas mais antigos" busca a página seguinte pelo `nextCursor`.
  - Precisa de `vendas_registrar`, `caixa_abrir_fechar` ou `caixa_movimentar`. Sem nenhuma, ou se a
    listagem falhar, o filtro volta a ser o campo numérico.
  - **Limitação:** sem `caixa_abrir_fechar` o back só lista os caixas da própria pessoa, então a lista
    não mostra os caixas de outros vendedores. O histórico em si não restringe por caixa.
- **Caixas fechados** (`Caixas.jsx`, nova seção abaixo dos abertos): `status=FECHADO`, 10 por página,
  paginação por cursor, filtro "Aberto de/até" (a data é a da **abertura**, como no contrato).
  Colunas: caixa, aberto, fechado, esperado, contado, diferença e o botão "Relatório", que abre o modal
  de relatório que já existia. Mudar o filtro recomeça sem cursor.
- **Relatório (`GET /caixas/{id}`)**: segue a regra de posse do back. Com `caixa_abrir_fechar` o botão
  aparece em qualquer caixa; sem ela, só nos caixas da própria pessoa (os outros dariam 403).

### 4.2 Devolução parcial (`POST /eventos/{id}/devolucoes`)

- O `DetalheVenda` ganhou uma barra de ações ("Devolver itens" e "Cancelar venda"; um formulário por
  vez), só com `vendas_cancelar` e em venda não cancelada.
- No formulário, para cada item da venda: quantidade a devolver (0 até a quantidade vendida), valor
  reembolsado e "volta ao estoque" (`retornaEstoque`, marcado por padrão).
  - O valor sugerido é quantidade × `precoUnitario` gravado e pode ser editado. Se a venda teve
    desconto, um aviso pede para ajustar. O front não aplica regra de rateio de desconto.
  - `valorTotal` = soma dos valores dos itens, calculada em centavos (o back exige que bata).
- Forma de reembolso: `DINHEIRO`, `PIX`, `DEBITO`, `CREDITO`, `FIADO`. Não há rota que liste as formas;
  são os mesmos códigos que o PDV envia.
- **Caixa: obrigatório sempre**, pelo contrato (`idCaixa` = caixa ABERTO onde a devolução é feita), e não só
  quando o reembolso é em dinheiro. O rótulo muda para "Caixa de onde sai o dinheiro" quando a forma é
  dinheiro.
- Os erros 400, 403, 404 e 409 mostram o `message` do back no formulário. Incluem: combo com
  `retornaEstoque` (409), quantidade já devolvida (409), total acima do da venda (409), fiado sem cliente
  ou acima do saldo (409) e caixa fechado (409; a lista de caixas é recarregada).
- No sucesso (201 `DevolucaoDTO`) aparece o resumo da devolução no detalhe. A venda continua `CONCLUIDA`.
- **Cancelamento total depois de devolução parcial**: o back devolve 409 e o front só mostra a mensagem.
- **Limitação:** o `VendaDetalheDTO` não traz as devoluções já feitas. Por isso o front não mostra
  quanto de cada item já foi devolvido; o back barra o excesso com 409.

### 4.3 Cancelamento com fiado

O back já implementou (D-F = opção 1, `SaldoDevedorService`, commit 072a7d3): o cancelamento total e o
reembolso em fiado da devolução abatem o saldo devedor do cliente se ele cobrir o valor. Senão, 409
("…Parte desse fiado já foi paga."); venda com fiado sem cliente também dá 409. O front não decide nada:
envia e mostra a resposta ou a mensagem do back. Nenhuma mudança no front foi necessária.

### Refatorações nesta tarefa

- `DetalheVenda.jsx`: a carga de caixas abertos e o seletor de caixa (`useCaixasAbertos` + `SeletorCaixa`)
  são compartilhados pelo cancelamento e pela devolução. O `CancelarVenda` não controla mais a própria
  abertura; quem controla é o `DetalheVenda`.
- `HistoricoVendas.jsx`: `DetalheVenda` com `key={idDetalhe}`, para zerar o estado ao abrir outra venda.

## Etapa 3 do valor das perdas (07/12/2026) — resumo e coluna Valor: PRONTO

- **Perdas**: card "Prejuízo no período" (`GET /estoque/perdas/resumo`, só com `estoque_historico`): total em R$,
  "Perdas R$ X · Amostras R$ Y", "N de M movimentos com custo" (amarelo quando parcial). Períodos Hoje, 7 dias, Mês
  atual (padrão) e Tudo, em datas de America/Sao_Paulo (Intl com fuso fixo; o projeto não tinha helper com fuso).
  Recarrega após perda/amostra/ajuste, baixa de drink, saída de ml em GarrafasAbertas (`onSaidaRegistrada`) e no
  "Atualizar" dos últimos registros.
- Coluna "Valor" (`custoTotal`) em Últimos registros (oculta em "Registrados agora": o 201 não traz valor), no
  histórico de estoque e nos movimentos da garrafa. null em PERDA/AMOSTRA = "—" com title "Sem custo cadastrado no
  momento do registro"; demais tipos "—". Formatador único em `src/utils/moeda.js` (só nessas telas).

## PDV (07/12/2026) — estoque negativo permitido e quantidade digitável: PRONTO

- `adicionarAoCarrinho`/`alterarQuantidade` não checam mais `produto.estoque` (campo que o back nem manda; os testes
  nunca disparavam). Continua o bloqueio do drink sem composição e do caixa fechado.
- Item do carrinho: aviso discreto "Saldo ficará negativo: X → Y" quando a quantidade passa do disponível (saldo;
  dose por `dosesDisponiveis`; drink por `drinksDisponiveis`; combo sem aviso). Não impede finalizar.
- Quantidade digitável (input entre −/+): inteiro >= 1 aplica na hora; vazio/0/inválido volta à última válida no
  blur/Enter. Só o remover e o "−" chegando a 0 tiram o item.

## Etapa 5 (07/12/2026) — perda e amostra de drink pronto: PRONTO

- **Perdas**: em PERDA/AMOSTRA a lista inclui drinks ativos ("Drink · baixa os ingredientes"); em AJUSTE não (trocar
  para AJUSTE com drink escolhido limpa a seleção). COMBO segue fora.
- Drink escolhido: "Quantidade (drinks)", prévia pela composição (`GET /combos/{id}`) com total por ingrediente e, em
  unidades, saldo atual → depois (negativo em vermelho, só aviso: o back recusa com 409). Sem composição: aviso e
  Registrar desabilitado. Sem bloqueio pelo saldo do drink.
- Envio para `POST /drinks/{id}/baixas`; sucesso mostra o resumo dos ingredientes e recarrega produtos, últimos
  registros e `GarrafasAbertas` (por `key`, sem mexer no componente). Sem `estoque_historico`, as linhas em unidades
  entram em "Registrados agora".

## Etapa 4 (07/12/2026) — drink sem estoque próprio, ingredientes em ml ou unidades, drink no PDV: PRONTO

- **Produtos**: `ehDrink`; o formulário do drink esconde embalagem, qtd mínima e qtd unidade, e o volume fica
  opcional (vazio vai `null`). Não envia `idProdutoPai`. Depois de cadastrar, a composição abre em edição. Na tabela, o
  drink mostra "—" em Estoque/Mínimo, não entra nos filtros de estoque nem em "Repor estoque"/nota fiscal, e ganha o
  botão "Composição".
- **Decisão**: o COMBO continua como antes em Produtos (saldo, selo "Sem estoque", filtros e reposição). O pedido
  dizia "drink igual ao combo", mas o combo não tinha tratamento sem saldo; só o DRINK ganhou. Ver pendência 15.
- **ComposicaoCombo**: dono COMBO ou DRINK. No drink, cada linha escolhe "Unidades" ou "ml" (ml só garrafa
  BEBIDA_UNIDADE ativa com volume); validação local espelha o back. Combo e drink não entram como componente.
- **PDV**: `GET /combos` agrupado por `produtoPai.idProduto` (recarrega com `versaoEstoque`). Disponibilidade do drink =
  menor valor entre as linhas (ml: ml aberto + fechadas × volume ÷ ml por drink; unidades: saldo ÷ qtd, dose pelas
  doses disponíveis). Sem composição: selo "Sem composição" e cartão desabilitado. Mensagens novas de venda
  recusada (ingrediente excluído e drink sem composição) marcam a linha do carrinho.

## Tarefa 22 (06/12/2026) — dose com garrafa de origem e PDV redesenhado: PRONTO (gravação do pai pendente no back)

### A) Cadastro/edição de produto
- Rótulos (em `utils/categorias.js`, usados por todas as telas): `BEBIDA_FRACIONADA` = "Dose (fracionada)",
  `DRINK` = "Drink". O select do formulário de Produtos passou a usar os mesmos rótulos.
- Categoria "Dose (fracionada)": aparecem "Garrafa de origem" (só `BEBIDA_UNIDADE` ativas com volume > 0; na edição,
  a garrafa já gravada entra mesmo se excluída, marcada "(excluída)") e "Volume da dose (ml)". Somem embalagem,
  qtd mínima e qtd unidade (a dose não tem estoque próprio).
- Validação por campo: garrafa obrigatória, volume da dose inteiro > 0 e ≤ volume da garrafa.
- Corpo enviado para dose: `idProdutoPai`; `embalagem` = a gravada ou `ND`; `qtdMinima`/`qtdUnidade` = os já gravados
  na edição (não zera o saldo de dose antiga sem pai, que ainda controla as próprias garrafas) e 0 no cadastro.
  Outras categorias não mandam `idProdutoPai`.
- **Pendência (back):** o `ProdutoRequestDTO` (back 7bb1a44) não tem `idProdutoPai`; o Spring ignora o campo, então a
  garrafa de origem **não é gravada** até o back aceitar o campo (POST e PUT) e setar `Produto.produtoPai`. A venda já
  usa `produtoPai` (`obterProdutoControleEstoque`). O GET de produto já devolve `produtoPai` aninhado, que o front lê.

### B) PDV redesenhado (`Vendas.jsx`, `Vendas.css`)
- Esquerda: busca com foco automático (volta para ela depois de cada venda); Enter com 1 resultado adiciona e limpa a
  busca. Chips de categoria (`aria-pressed`) + "Ordenar". Grade de cartões-botão (imagem ou ícone da categoria, nome,
  preço com promoção, saldo, "N no carrinho"). Selos: "Estoque baixo" (saldo ≤ mínimo), "Sem estoque", "Estoque
  negativo"; dose: "Sem doses". Combo e drink não mostram saldo (sem saldo próprio).
- Dose: "N doses disponíveis" = ⌊(ml aberto da garrafa de origem + garrafas fechadas × volume da garrafa) ÷ volume da
  dose⌋, com `GET /unidadesBebidas/status/ABERTO` (`estoque_ver`) e o saldo da garrafa de origem (fechadas negativas
  contam 0). Sem permissão, sem garrafa de origem ou sem volumes: mostra só o saldo. Produtos e garrafas abertas são
  recarregados depois de cada venda gravada.
- Sem busca nem categoria, o catálogo mostra todos os produtos, 12 por vez, com "Mostrar mais (N restantes)" (o foco
  vai para o primeiro cartão novo). Sem rolagem interna no catálogo.
- Direita: carrinho compacto (nome, − qtd +, subtotal, remover; botões com `aria-label`), carrinho vazio numa linha
  só; depois o resumo (subtotal, promoções, desconto R$/%, forma de pagamento, dividir, fiado, troco) e o rodapé com
  total grande + "Finalizar venda", mensagens do back e comprovante. Regras e chamadas de API iguais às de antes.
- Rolagem: só a página. Exceção: acima de 8 itens a lista do carrinho ganha rolagem própria (com borda, focável).
  A coluna direita fica presa no topo quando cabe na janela (medido com `ResizeObserver`); quando não cabe, acompanha a
  página esticada na altura do catálogo e o rodapé (total + Finalizar) fica grudado na borda de baixo da janela.
  Abaixo de 900px: coluna única, rodapé grudado embaixo enquanto o painel está na tela.
- Saíram do CSS as classes da tabela de busca e do carrinho antigo (nenhuma outra tela usava). As regras globais
  `table/th/td` deste arquivo ficaram (outras telas herdam).
- Conferido no navegador (1568×811) contra o back local: Enter com 1 resultado, 11 itens no carrinho (só a lista do
  carrinho rola), Finalizar visível em toda a rolagem, "Mostrar mais" 12 → 19, doses calculadas; formulário de dose
  com rótulos, opções e erros por campo. Nenhuma venda nem produto gravado no teste.
- Obs.: o limite de estoque ao adicionar no carrinho usa `produto.estoque`, campo que o back não manda; ficou como
  estava (na prática não limita, e o back aceita saldo negativo).

## Tarefa 21 (06/12/2026) — itens líquidos, rolagem do PDV e erro de total zero: PRONTO

1. Dashboard, KPI "Itens vendidos": usa `resumo.quantidadeItensLiquida` e, se não vier (back antigo), `quantidadeItens`.
   - **Pendência:** "Mais vendidos" vem de outro endpoint (`/eventos/dashboard/mais-vendidos`, campo `quantidade`) e não
     foi alterado. Se o back ainda contar ali os itens devolvidos, o ranking diverge do KPI até o back mandar a
     quantidade líquida (ver Pendências, item 11).
2. PDV: sem rolagem aninhada. Saíram o `max-height` + `overflow` do painel "Resumo da venda" e o `overflow-y: auto` do
   `.resumo-conteudo` (era a segunda barra de rolagem), além do bloco duplicado `.resumo-financeiro { top: 76px }`.
   Lista de produtos, carrinho e painel têm altura natural; só a página rola. Duas colunas mantidas: o painel continua
   `sticky` no topo e o rodapé dele (total + "Finalizar Venda") gruda na borda de baixo da janela, então o botão fica
   sempre alcançável, mesmo com o painel mais alto que a tela. Abaixo de 900px (coluna única) só o rodapé gruda.
   O carrinho mantém só `overflow-x: auto` (tabela larga em tela estreita).
3. PDV, recusa do back na finalização (ex.: 400 por total zero): a mensagem do back (`message`, `mensagem`, `erro` ou
   texto puro) aparece junto ao botão em `.aviso.aviso-perigo` (`role="alert"`), em vez da faixa verde que sumia em 5 s.
   O carrinho é mantido, nada fica travado; o aviso some ao mexer no carrinho ou ao tentar de novo.

## Tarefa 20 (06/12/2026) — lucro bruto, perfil real, devolução e validações: PRONTO (itens 4 parcial e 7 pendentes no back)

1. **Dashboard — card "Lucro bruto estimado"** (`Dashboard.jsx`, `Dashboard.css`): lê `lucroBrutoEstimado` e
   `coberturaCusto` do `GET /eventos/dashboard/resumo` (decidido com o usuário; o back ainda não envia em
   nenhuma branch). Com valor: R$ e "cobertura de custo X%" (vermelho se negativo). `null`: "—" e
   "Cadastre o custo dos produtos vendidos (cobertura X%)". Campo ausente na resposta (back atual): o card
   não aparece. A grade de KPIs passou a `auto-fit` (3 ou 4 cards).
2. **Perfil e Header com o usuário logado**: `App.jsx` não passa mais "Junior"/"Gerente" fixos nem para o
   `SystemLayout` nem para o `PerfilPage`. Nova `usuarioLogado()` em `utils/sessao.js` (nome e cargo gravados no
   login; `"undefined"`/`"null"` viram vazio), usada pelo Header e pelo Perfil. Sem cargo, o campo "Função" do
   Perfil e a linha de cargo do Header não aparecem (antes caía em "Colaborador" no NavBar, que não chegava ao
   Header).
3. **Devolução — valor sugerido** (`DetalheVenda.jsx`): qtd × preço unitário cobrado × (total ÷ subtotal da
   venda), limitado ao total pago, 2 casas, até a pessoa editar. Conferido na venda #50 (subtotal 90, total 81):
   1 un → 40,50; 2 un → 81,00. Exemplo do pedido (subtotal 9,99, total 8,99) → 8,99.
4. **Devolução — Motivo obrigatório**: asterisco no rótulo; ao enviar vazio, "Informe o motivo da devolução."
   abaixo do campo, borda vermelha e foco no campo, sem chamar a API (o botão não fica mais desabilitado só por
   falta de motivo). **"Todos os itens desta venda já foram devolvidos": pendente no back** — o
   `VendaDetalheDTO` não informa o que já foi devolvido (ver pendência 2).
5. **Produtos — custo > preço**: já existia (Tarefa 18) no cadastro e na edição; nada mudou.
6. **Colaboradores — validação** (`Colaboradores.jsx`, `Colaboradores.css`): os erros de validação saem do
   alerta do topo e vão para junto do "Salvar usuário", listando os campos que faltam; campos vazios ficam com
   borda vermelha (`aria-invalid`) e o primeiro recebe o foco; o destaque sai quando o campo é preenchido.
   Sem permissão marcada, a coluna de permissões fica contornada. Erros do servidor continuam no alerta do topo.
7. **Dashboard — itens líquidos de devolução: pendente no back.** `quantidadeItens` do `/resumo` e
   `quantidade` do `/mais-vendidos` contam os itens de vendas concluídas sem descontar devoluções parciais
   (o back só desconta devoluções no valor). Front sem mudança (ver pendência 11).

## Tarefa 19 (06/12/2026) — PDV, ajustes visuais e tokens nas demais telas: PRONTO

Só apresentação; regras, rotas e chamadas de API iguais.

- PDV (`/vendas`): uma rolagem só, a da página. `.vendas-container` deixou de ter altura fixa com `overflow: hidden`;
  a lista de resultados (antes limitada a 48% com rolagem própria) e o carrinho crescem com o conteúdo. O painel
  "Resumo da venda" fica `sticky` abaixo do header com total e "Finalizar Venda" sempre visíveis; ele só rola por
  dentro se for maior que a tela (ex.: muitas formas divididas). Abaixo de 900px volta a ser estático.
- PDV: "Finalizar Venda" e "+ Add" na marca (`--cor-marca`, texto escuro, hover `--cor-marca-hover`, foco visível);
  remover item do carrinho em perigo suave; "Dividir pagamento" e ícone da forma de pagamento na marca.
- `color-scheme: dark` no `:root` (tokens) e em `.pagina`: barras de rolagem e controles nativos escuros (antes brancas).
- Cobrar Fiado: saiu o "Cancelar" do topo; o rodapé tem "Cancelar" (secundário) e "Confirmar pagamento". Esc e
  clique fora continuam fechando.
- Perfil: cartão e título centralizados (até 900px).
- NavBar: o avatar do item "Perfil" tem classe própria (`.nav-avatar`, sem `style={{}}`) e não é mais escurecido
  pelo `filter: brightness(0)` dos ícones no item ativo (virava uma bolinha preta sobre o lime).
- `Produtos.css`: sem `#4ade80`/`#B7FE56` (inclusive no bloco GLOBAL LEGADO, com os mesmos valores via token).
- Cores fixas trocadas por tokens (por propriedade: fundo, borda, texto) em Dashboard, Perdas, Promoções, Histórico
  de vendas, Histórico de estoque, Colaboradores e nos componentes dessas telas (`ListaColaboradores`,
  `GarrafasAbertas`, `ComposicaoCombo`, `DetalheVenda`, `HistoricoPrecoProduto`, `AcoesReposicao`,
  `BotaoDashboard`, `CursorPagination`). Botões e links de ação passaram para a marca; status e valores positivos
  ficaram em `--cor-sucesso`. Saíram `#0ac523`, `#11e23e`, `#4fd16b`, `#4fd576`, `#1f7a4c`, `#24945d`, `#00d572`
  e os `rgba` do verde antigo.
- Colaboradores: o `:root` próprio (`--bg`, `--panel`, `--green: #0ac523`…) saiu; usa os tokens. A regra global
  `select { background-color: rgba(112, 244, 121, .67) }` (selects verdes) passou para `--cor-superficie-2`.
- Conferido no navegador (1280px) contra o back local: PDV com busca longa e carrinho (nenhum contêiner com
  rolagem própria), Dashboard, Perdas, Promoções, Históricos, Colaboradores, Perfil, NavBar e Cobrar Fiado.

**Ficou de fora:** cinzas neutros de hover (`#303740`, `#3a3e45`, `#262c33`) e cores de gráfico/categoria do
Dashboard e Promoções (`#60a5fa`, `#facc15`, `#fdba74`, `#93c5fd`, `#6b7280`), que não têm token equivalente;
Login e Header continuam com as cores próprias; o `:root` antigo da NavBar (`--bg`, `--text`) segue em uso por ela;
os blocos GLOBAL LEGADO continuam (Perdas ainda usa `.modal-fundo`/`.form-group`); sidebar sem versão mobile.

## Tarefa 18 (06/12/2026) — cadastro e edição de produto: PRONTO

Causa dos 400 no cadastro: o `<select>` de embalagem mostrava "Garrafa", mas o estado era `""` (a opção `ND` era
`disabled`); quem não tocava no campo enviava `embalagem: ""`. E a opção "Pacote" não existe no enum do back
(`ND`, `GARRAFA`, `LATA`). Só apresentação e validação; contrato da API igual.

- Embalagem e categoria começam em um placeholder de fato selecionado (valor `""`) e são obrigatórias. "Pacote" saiu;
  `ND` não é oferecido. Na edição, produto com embalagem `ND` abre com o campo vazio e exige escolher.
- Validação no cliente antes do POST/PUT, espelhando o `ProdutoRequestDTO`, com erro por campo (borda e texto
  vermelhos, `aria-invalid` + `aria-describedby`, foco no primeiro inválido) e sem chamar a API:
  nome obrigatório (≤ 255); preço obrigatório, ≥ 0, até 2 casas, ≤ 99.999,99 (`@Digits(5,2)`); custo opcional, ≥ 0,
  até 2 casas; volume e qtd mínima inteiros ≥ 0; qtd unidade inteira (negativo aceito, como no DTO; no cadastro,
  vazio = 0 como antes, na edição é obrigatória); categoria obrigatória; imagem como antes.
  Os erros aparecem depois da primeira tentativa de salvar (imagem e custo preenchidos aparecem na hora).
- Custo acima do preço de venda: aviso amarelo no campo ("Custo acima do preço de venda: a venda dará prejuízo"),
  sem bloquear, no cadastro e na edição (`.campo-aviso` em `componentes.css`).
- O formulário e os erros são limpos ao abrir e ao fechar o modal (Cancelar, "Sim" na confirmação de saída e
  depois de salvar). Botão de salvar desabilitado durante o envio; Enter envia (o modal virou `<form>`).
- Edição: os campos usam `??` em vez de `||` (preço, volume e saldo 0 não viram vazio). Campos do cadastro e da
  edição num componente só (`CamposProduto`), com as mesmas opções.
- Removidos `console.log` de depuração em `Produtos.jsx`, inclusive um que imprimia o token
  (`"TOKEN:"`), o "PRODUTO ENVIADO", o "ERRO BACKEND" e o "ENCONTRADOS" da nota fiscal; ficaram só `console.error`.
- Testado no navegador contra o back local: envio vazio e sem embalagem (erros nos campos, nenhuma requisição);
  cadastro completo com custo (201, custo 12,50); cadastro sem custo (201, custo null); edição mudando só o preço
  (PUT 200, custo mantido); reabrir "Cadastrar produto" (vazio, sem erros). Ficaram no banco local os produtos de
  teste 17 "Teste UI Cerveja 600ml" e 18 "Teste UI Lata sem custo".

## Tarefa 17 (06/12/2026) — padrão visual: tokens, componentes base e 4 telas migradas: PRONTO

Só apresentação (CSS/JSX) e o campo de custo. Regras, rotas, chamadas de API e textos de negócio iguais.

**Tokens (`src/estilos/tokens.css`, importado uma vez em `main.jsx`)**
- Cores: `--cor-fundo #0b0d10`, `--cor-superficie #111318`, `--cor-superficie-2 #191d23`, `--cor-borda #2a2d33`,
  `--cor-texto #e8eaed`, `--cor-texto-suave #a6adb7`, `--cor-marca #b7fe56` (+ `--cor-marca-hover #9fe83b`,
  texto sobre a marca `#0f1115`), `--cor-sucesso #4ade80`, `--cor-alerta #fde68a`, `--cor-perigo #f87171` e os fundos
  translúcidos de cada estado.
- Forma e espaço: `--raio` 12px (cartões), `--raio-campo` 8px, `--espaco-1..5` = 4/8/12/16/24px.
- Regra: um só verde de ação (a marca, texto escuro); `#4ade80` só em status; vermelho só em perigo.
  `#5CD26A`, `#0ac523`, `#24945d` e `#22c55e` saíram das 4 telas.

**Componentes base (`src/estilos/componentes.css`, global)**
- `.pagina` (fundo, padding, conteúdo centralizado até 1400px), `.cabecalho-pagina` (+ `-acoes`), `.cartao`.
- Botões: `.btn-primario`, `.btn-secundario`, `.btn-perigo`, `.btn-perigo-suave`, `.btn-icone` (+ `-perigo`/`-marca`),
  `.btn-pequeno`. `.btn` sozinho não estiliza nada, porque Colaboradores já usa `.btn` com outro visual.
- `.campo` (label + input/select/textarea, `.campo-dica`, `.campo-erro`, `aria-invalid`, desabilitado em
  `--cor-superficie-2`), `.check`, `.grade-campos` (2 colunas; 1 abaixo de 560px), `.filtros-linha`, `.segmentado`.
- `.tabela-wrap` + `.tabela` (cabeçalho fixo, hover na linha, `.num` à direita, `.acoes`, `.linha-esmaecida`).
- `.selo` (+ `-sucesso`/`-alerta`/`-perigo`/`-marca`), `.aviso` (+ variantes), `.toast` (+ `-sucesso`/`-erro`/`-info`),
  `.estado` (vazio/erro; componente `componentes/Estado.jsx`), `.paginacao`, `.modal-camada` + `.modal`
  (`-largo`, `-cabecalho`, `-titulo`, `-subtitulo`, `-acoes`), `.somente-leitor`, `.texto-*`.
- Foco visível com contorno `--cor-marca` em botões, campos e links; botões de ícone com `aria-label` e `title`.

**Telas migradas**
- Produtos: cabeçalho com busca e ações; filtros em uma linha; tabela com miniatura, categoria em selo, estoque em
  selo (alerta no mínimo ou abaixo, perigo sem estoque); ações em ícones com tooltip; inativos esmaecidos com selo;
  mensagens em toast; todos os modais no `.modal`. `Buscar.css` usa os tokens.
- Preço de custo: a coluna lê `custoUnitario` e mostra "—" quando é null. Campo "Preço de custo (R$)" (opcional, ≥ 0,
  até 2 casas) no cadastro e na edição, enviado como `custoUnitario` (vazio = null). Reativar reenvia o custo atual.
- Registro Fiado: "Cadastrar cliente" no cabeçalho; filtro em controle segmentado; total em aberto em cartão; saldo
  colorido (perigo devendo, sucesso zerado) e selo de status; "Cobrar" (primário) e "Extrato" (secundário) lado a
  lado; carregando/vazio/erro com `Estado`; modais de cadastro, cobrança, extrato e estorno no `.modal`.
  `BotaoCobrar.css` apagado (só tinha regras mortas e o botão, que agora é `.btn-primario`).
- Caixa (`/caixas`): caixas abertos em cartões (fundo inicial, aberto em, Relatório/Sangria/Entrada e "Fechar" em
  perigo suave); relatório em dois cartões (dinheiro na gaveta / recebimentos); diferença colorida no relatório e na
  tabela de fechados (falta = perigo, sobra = alerta, zero = sucesso). PDV (`/vendas`): aviso de caixa fechado com
  `.aviso.aviso-alerta`.
- Perfil: sem `style={{}}` e sem `Colaboradores.css`; `.pagina` + `.cartao`, avatar à esquerda, seções "Dados" e
  "Alterar senha" com `.campo`, "Salvar alterações" em `.btn-primario`; uma coluna abaixo de 700px. O envio continua
  mock (`alert`), como antes.
- NavBar: só `#b7fe56` virou `var(--cor-marca)` (mesmo visual).

**Global legado mantido** (o CSS é um só no build e outras telas dependem disso): em `Produtos.css`, `table`, `th`,
`td`, `button`, `.paragrafo`, `.top-bar`, `.mensagem*`, `.modal-fundo`, `.modal-caixa`, `.form-group`,
`.modal-botoes`, `.btn-salvar`; em `RegistroFiado.css`, `body`, `p`, `table`, `th`, `td`, `.btn-salvar`,
`.btn-cancelar`. Estão marcados como "GLOBAL LEGADO"; remover quando as demais telas migrarem.

**Fica para as demais telas:** Dashboard, Perdas, Colaboradores, Vendas (PDV, fora o aviso), Histórico de vendas,
Histórico de estoque, Promoções, Login, Header e os modais `DetalheVenda`, `HistoricoPrecoProduto`,
`ComposicaoCombo`, `GarrafasAbertas`. Depois disso: apagar os blocos legados e os `:root` antigos de NavBar,
Colaboradores e Login.

**Limitações**
- ~~Back sem `custoUnitario` no `ProdutoRequestDTO`~~: o back já recebe (`DecimalInformado`: no PUT, ausente
  mantém e null limpa); conferido na Tarefa 18. O front envia o valor ou null (campo vazio limpa o custo).
- A sidebar (NavBar) é fixa em 230px e não recolhe: em 390px sobram cerca de 130px para o conteúdo. As 4 telas foram
  conferidas em 1280px e em 390px de conteúdo (sidebar escondida só na simulação); o menu responsivo fica para a
  tarefa da NavBar.

## Tarefa 16 (05/12/2026) — promoções (D-Q), promoção no PDV e no detalhe, devolução de combo (item 15), cadastro de combo (D-P): PRONTO

Contrato: `back-end/ANDAMENTO.md`, "Promoções (D-Q = 1, item 16)", aviso "promoção na venda (D-Q = 1)", `VendaDetalheDTO`,
"Combos — composição (D-P, item 15)" e as regras de devolução parcial de combo (item 15). Back exige as migrations
018 e 019.

**1. Tela de promoções (`paginas/Promocoes.jsx`/`.css`, `utils/promocoes.js`)**
- Rota `/promocoes` (`PermissionRoute produtos_ver`) e item de menu "Promoções" (ícone Tag), só com `produtos_ver`.
- Lista `GET /promocoes` com filtros aplicados na hora: "Só vigentes agora" (`vigentes=true`), produto
  (`idProduto`) e categoria (`idCategoria`). Os dois de alvo são excludentes no back: escolher um limpa o outro, com
  nota de que o filtro por produto não traz as promoções da categoria dele.
- Colunas: nome com selo (**Vigente** = `vigente` do back; Desativada; Agendada/Encerrada pelo relógio local, só
  rótulo), alvo (produto ou categoria; selo "Produto inativo"), desconto ("10% de desconto" / "R$ 2,00 de desconto
  por unidade"), vigência (horário do servidor, sem conversão de fuso), criador. Estados carregando/vazio/erro/403.
- Com `produtos_preco`: "Nova promoção", "Editar" e "Ativar/Desativar" (`PATCH /promocoes/{id}/ativo`).
- Formulário (modal): nome (≤ 100, contador), alvo PRODUTO/CATEGORIA (select de produtos **ativos** ou de categorias
  de `GET /categorias`, com reserva pelas categorias dos produtos), tipo PERCENTUAL/VALOR, valor (> 0, 2 casas,
  % ≤ 100), início e fim (`datetime-local` com segundos, enviados como `AAAA-MM-DDTHH:MM:SS`; fim > início).
  Validação na tela antes de enviar. Prévia "preço cheio → promocional" para alvo produto (mesma regra do back:
  % arredondado por unidade, teto no preço), marcada como prévia.
- Erros: 400 e 404 com a mensagem do back (reserva por status); **409** = produto inativo, com "Reative o produto em
  Produtos ou escolha outro produto". Em 404/409 as listas de produtos/categorias (e a de promoções, no ativar)
  são recarregadas.

**2. PDV (`paginas/Vendas.jsx`/`.css`)**
- `GET /promocoes/vigentes` (só com `produtos_ver`) ao abrir, a cada 60 s, depois de cada venda e depois de um 400.
  Falha mantém a última lista.
- Busca e carrinho mostram o preço cheio riscado (`precoCheio`) e o promocional (`precoPromocional`); no carrinho,
  "Promoção: <nome>" sob o item. Subtotal com o preço promocional (centavos por unidade × quantidade) e a linha
  "Promoções (já no subtotal) − R$ X". Desconto manual e divisão de pagamento passam a usar o subtotal promocional.
- O corpo da venda **não mudou** (sem preço, sem promoção). Depois da venda o PDV usa o `total` devolvido pelo
  `POST /eventos/venda` (entidade `Evento`: `idEvento`, `total`): "Venda #N registrada. Total cobrado: R$ X." Se
  diferir do mostrado, avisa que o sistema recalculou.
- Link "Ver comprovante da venda #N" (com `vendas_historico`) abre o `DetalheVenda` da venda recém-gravada.

**3. Detalhe da venda / comprovante (`componentes/DetalheVenda.jsx`/`.css`)**
- Por item: "Promoção: <nome>" sob o produto, preço cheio riscado acima do unitário cobrado e coluna "Promoção"
  (− `descontoPromocao`), só quando a venda tem promoção. Totais: "Promoções (já no subtotal) − R$ X". Venda antiga
  (desconto 0) fica como antes. O detalhe é também o comprovante aberto pelo PDV.

**4. Devolução parcial (`DetalheVenda.jsx`, `DevolverItens`)**
- Valor sugerido = quantidade × `precoUnitario` (o cobrado, já com promoção), como já era; a nota agora diz isso.
- 409 de combo de venda anterior à 019 (`"... composição do combo N ..."`) ou de dose sem ml por dose calculável
  (`"... ml por dose do produto N ..."`): a linha do item ganha o aviso e o botão "Devolver sem voltar ao estoque"
  (desmarca `retornaEstoque`); a mensagem geral explica o que fazer. Nada é bloqueado: com o item sem retorno a
  devolução segue normal. Outros 409 continuam com a mensagem do back.

**5. Cadastro de combo (`paginas/Produtos.jsx`, `componentes/ComposicaoCombo.jsx`)**
- A tela de composição (Tarefa 12: `GET /combos/{id}`, `PUT /combos/{id}/componentes`, `produtos_criar`, validação na
  tela de vazia, > 50, sem produto, o próprio combo, outro combo, excluído, repetido e quantidade inteira > 0) já
  atendia ao contrato. Novo: ao **cadastrar um produto COMBO**, a composição abre em seguida, já em edição
  (`iniciarEdicao`), com o aviso "Combo cadastrado. Monte a composição…". 400 sem mensagem ganhou texto de reserva.

**Finais de linha:** os arquivos tocados ficaram em LF. `App.jsx` e `NavBar.jsx` estavam com CRLF no índice e
`Caixas.css` misto (das minhas edições anteriores), então o diff deles mostra o arquivo inteiro. `Perdas.css`,
`Produtos.css` e `Vendas.css` estavam mistos só no working tree (índice LF). Continuam com CRLF no índice, sem
mudança: `ListaColaboradores.*`, `PermissoesCheckboxes.jsx`, `Colaboradores.*`, `services/api.js`,
`utils/permissoes.js`, `utils/sessao.js`. Com `core.autocrlf=true`, o checkout volta a gravar CRLF no working tree;
para fixar LF seria preciso um `.gitattributes` (`* text=auto eol=lf`), não criado aqui.

**Validação:** `npm run lint` e `npm run build` passam (só o aviso antigo de chunk > 500 kB). Não testei no
navegador com o back rodando.

## Tarefa 15 (05/12/2026) — ranking de vendedores no Dashboard (item 12, desejável): PRONTO

Contrato: `back-end/ANDAMENTO.md`, `GET /eventos/dashboard/ranking-vendedores` e "Ranking por vendedor (item 12,
desejável)".

- Bloco **"Vendedores"** (`Vendedores` em `paginas/Dashboard.jsx`, estilos `db-vd-*` em `Dashboard.css`), ao lado de
  "Mais vendidos" (os dois na mesma linha `db-linha-blocos`). **Só no escopo Loja**: ao trocar para Caixa o bloco
  some e "Mais vendidos" ocupa a linha inteira. O back recusa `escopo=CAIXA`, então o front nem chama nesse caso.
- Parâmetros: as mesmas datas do período escolhido (os `params` do resumo, que no escopo Loja não têm
  `escopo`/`idCaixa`), `limite=10` e `ordem`. Recarrega junto com o resumo (mesma `versao`, inclusive no
  "Tentar de novo" do resumo) e some junto com o erro do resumo, como "Mais vendidos".
- Alternância **Faturamento / Vendas** (`ordem=FATURAMENTO|QUANTIDADE`, padrão faturamento) em segmentos como os
  do filtro. A escolha fica no `PainelVendas`, então sobrevive à ida e volta do escopo Caixa. A ordem da lista é a
  do back (o front não reordena).
- Colunas: posição, nome (selo **"Desativado"** com `ativo=false`), vendas (`quantidadeVendas`) e faturamento
  líquido (`faturamentoLiquido`). A coluna da ordem escolhida fica em destaque, com trilho proporcional (negativo
  conta como 0). Devoluções aparecem só como linha pequena sob o nome quando > 0; líquido negativo fica em
  vermelho. Nenhum total da loja é repetido (o resumo já tem faturamento e quantidade).
- Estados: carregando, vazio ("Nenhuma venda no período."), erro com a mensagem do back e "Tentar de novo"
  (só deste bloco), e 403 com texto próprio. A permissão é a do resumo (`vendas_historico`), já exigida pelo painel.
- Não feito (sem contrato no back): promoções e composição de combo novas.

**Validação:** `npm run lint` e `npm run build` passam (só o aviso antigo de chunk > 500 kB). Não testei no
navegador com o back rodando.

## Tarefa 14 (05/12/2026) — extrato e estorno do fiado (D-U, D-W), fiado no caixa (D-V), reposição compartilhável (item 20): PRONTO

Contrato: `back-end/ANDAMENTO.md`, "Fiado — extrato do cliente (D-U = 1)", "Fiado — estorno de recebimento (D-W = 1)"
e "Aviso ao front — caixa depois da migration 016 (D-V = 2)".

**1a. Extrato do fiado (`componentes/ModalExtratoFiado.jsx`/`.css`)**
- Na tabela de Registro de Fiado, a última coluna virou "Ações": "Cobrar" (quando há dívida) e **"Extrato"** em toda
  linha com `idCliente` (`LinhaFiado.jsx`/`.css`).
- `GET /clientes/{id}/fiado` com `dataInicio`/`dataFim` (date inputs + atalhos "Tudo", "Últimos 30 dias",
  "Este mês"; padrão: tudo). Data inicial > final é barrada na tela, sem chamar o back.
- Mostra saldo devedor atual, período, e a tabela na ordem do back (mais recente primeiro): data, lançamento
  (Venda fiado / Pagamento / Devolução + `#idEvento`), detalhes (forma, caixa, funcionário, observação/motivo),
  valor com sinal (+ venda, − pagamento/devolução) e **saldo após** (saldo corrido do back, sem recalcular).
  Cancelados ficam com selo "Cancelado", valor riscado, data e motivo do cancelamento. Rodapé "Saldo antes do
  período" com `saldoInicioPeriodo`. Estados carregando, vazio e erro (403/404/400 com a mensagem do back).

**1b. Estornar recebimento (dentro do extrato)**
- Só com `vendas_cancelar`. Para cada RECEBIMENTO concluído, o front consulta `GET /caixas/abertos` e só mostra
  "Estornar" se o caixa do recebimento estiver aberto. Caixa fechado ou recebimento sem caixa: texto explicando
  por que não dá. Se a lista de caixas falhar, o botão aparece e o back decide (409).
- Modal de estorno: resumo (cliente, valor, forma, caixa, data), aviso de que o valor volta para a dívida e sai do
  caixa, **motivo obrigatório (≤ 255, contador)** e **checkbox de confirmação** (sem `window.confirm`).
  `POST /fiados/recebimentos/{id}/cancelamento { motivo }`.
- Sucesso: fecha o modal, mostra "Recebimento #N estornado. Saldo devedor: A → B." e recarrega extrato, caixas
  abertos e a lista de fiados (saldo/total em aberto).
- **409**: mensagem clara ("Não foi possível estornar: <mensagem do back>", ou texto de reserva sobre já estornado /
  caixa fechado), o modal fica aberto com o erro e extrato, caixas e lista são recarregados. 400/403/404 com
  mensagem do back e reserva por status.

**2. Caixa (`paginas/Caixas.jsx`/`.css`, `ResumoCaixa`)**
- "Dinheiro na gaveta": "+ Vendas em dinheiro" (`recebimentosDinheiro`, só vendas) e, quando > 0, "+ Fiado recebido
  em dinheiro" (`recebimentosFiadoDinheiro`). O fiado em dinheiro aparece **uma vez** na conta, como na view.
- Bloco "Recebimentos" (antes "Recebimentos por forma"): vendas em dinheiro, vendas eletrônicas e, quando houver
  fiado recebido, duas linhas separadas "Fiado recebido em dinheiro (na gaveta)" e "Fiado recebido eletrônico
  (fora da gaveta)". A tabela de formas ganhou a legenda "Vendas por forma (sem recebimentos de fiado)", porque
  `pagamentos` agora é só vendas. Linha "Fiado (a receber)" e descontos continuam como estavam.
- Esperado: o front **não recalcula**; mostra `valorEsperado` do back (caixa aberto: "no fechamento"). Conferência:
  fundo + vendas em dinheiro + fiado em dinheiro + entradas − sangrias − devoluções = `valorEsperado`. Se não bater
  (diferença ≥ R$ 0,005, ex.: back sem a 016), aparece uma nota pequena com a soma das linhas, valendo o do back.

**3. Item 20 — copiar/compartilhar a reposição (`componentes/AcoesReposicao.jsx`/`.css`, `utils/listaReposicao.js`)**
- No bloco Reposição do Dashboard (abaixo da lista) e no dropdown do sino: "Copiar lista" e "Compartilhar no
  WhatsApp". Usam a lista inteira (não só os itens visíveis).
- Texto: `Lista de reposição (dd/mm/aaaa)`, quantidade de produtos e uma linha por produto
  `• Nome: saldo S, mínimo M, falta F`, com F = max(0, mínimo − saldo).
- Copiar: `navigator.clipboard` em contexto seguro; fora dele (http na rede local), cai no `execCommand('copy')`.
  Feedback "Lista copiada." (2,5 s) ou mensagem de erro (5 s), com `aria-live`.
- WhatsApp: link `https://wa.me/?text=<texto codificado>` em nova aba, sem API nem dependência.

**Validação:** `npm run lint` e `npm run build` passam (só o aviso antigo de chunk > 500 kB). Não testei no
navegador com o back rodando (precisa da 016 aplicada para o resumo do caixa).

## Tarefa 13 (05/12/2026) — pagamento de fiado = recebimento no caixa (D-T): PRONTO (só o item 1)

Contrato: `back-end/ANDAMENTO.md`, "Fiado — pagamento (recebimento)" e o aviso ao front do D-T.

**1. Cobrar fiado (`componentes/ModalCobrarFiado.jsx`/`.css`, usado por `paginas/RegistroFiado.jsx`)**
- O modal "Cobrar Fiado" saiu do `RegistroFiado.jsx` para um componente. O visual é o mesmo (`modal-box`,
  `modal-input-group`, lista de compras). Lista, filtros, paginação e cadastro de cliente não mudaram.
- Corpo: `{ idCliente, valorPagamento, formaPagamento, idCaixa?, observacao? }`.
  - Forma: código `DINHEIRO|PIX|CREDITO|DEBITO`, com os mesmos rótulos de antes. **FIADO não é oferecido** e é
    barrado também na validação.
  - Valor > 0, até 2 casas, até o total da dívida.
  - Observação opcional (≤ 255, com contador); vazia não vai.
- **Caixa:** ao abrir o modal, faz `GET /caixas/abertos` e fica com os caixas em que `idResponsavel` = usuário
  logado.
  - Nenhum: aviso amarelo "Você não tem caixa aberto…", com link "Abrir caixa" (só com `caixa_abrir_fechar`;
    sem ela, "Peça a quem abre caixa…") e "Verificar de novo". Campos e botão ficam bloqueados.
  - Um: mostra em qual caixa entra e **não manda `idCaixa`** (o back usa o caixa aberto do usuário).
  - Mais de um: select com "Deixar o sistema escolher" (padrão, sem `idCaixa`) ou um caixa específico.
  - Se a consulta falhar ou faltar o id do usuário na sessão, não bloqueia: envia sem `idCaixa` e o back
    responde (409 se não houver caixa).
- Erros 400/403/404/409 mostram a `message` do back, com texto de reserva para cada status. Em 404/409 a lista de
  caixas é recarregada. Duplo clique é bloqueado enquanto envia.
- Sucesso (201 `RecebimentoFiadoDTO`): o modal vira o comprovante. Mostra recebimento nº, cliente, valor, forma
  (descrição), caixa, quem recebeu, data, observação e "saldo devedor anterior → atual", com selo "quitado" se
  zerou. A lista de fiados é recarregada por trás.

**2. Extrato e estorno — NÃO feitos aqui (feitos na Tarefa 14, depois do contrato do back)**
- No `back-end/ANDAMENTO.md` desta data, o **D-U** (extrato `GET /clientes/{id}/fiado`) e o **D-W** (estorno
  `POST /fiados/recebimentos/{id}/cancelamento`) estão **pendentes, sem implementação nem contrato**.
- Falta o back definir, para o front fazer:
  - extrato: formato da resposta (vendas fiado, recebimentos, cancelados, saldo corrido), ordem e paginação;
  - estorno: corpo (`motivo`), permissão final (`vendas_cancelar` ou `caixa_abrir_fechar`), se só o próprio
    funcionário pode estornar, a regra do caixa aberto (409) e a resposta.
- Quando estiver no ANDAMENTO do back: extrato por cliente (com cancelados marcados e saldo corrido) e ação
  "Estornar recebimento" com motivo obrigatório e confirmação.

**3. Recebimentos de fiado no caixa — NÃO feito aqui (feito na Tarefa 14)**
- A migration 016 criou `recebimentos_fiado_dinheiro`/`recebimentos_fiado_eletronicos` na view, mas o back
  **ainda não lê essas colunas** e o `CaixaDTO` não tem `recebimentosFiadoDinheiro`/`recebimentosFiadoEletronicos`.
  O resumo do caixa (`Caixas.jsx`) ficou como estava.
- Hoje o recebimento já entra em `recebimentosDinheiro`/`recebimentosEletronicos` e nos totais por forma. Quando
  o back expuser os campos (e disser se `recebimentosDinheiro` passa a ser só vendas), mostrar em linhas
  separadas em "Recebimentos", sem somar duas vezes na gaveta.

**Validação:** `npm run lint` e `npm run build` passam (só o aviso antigo de chunk > 500 kB). Não testei no
navegador com o back rodando.

## Tarefa 12 (05/12/2026) — livro de estoque (D-R, D-S) e composição de combo (D-P): PRONTO

Contrato: `back-end/ANDAMENTO.md`, avisos ao front D-R, D-S e D-P (seções "Produtos", "Estoque" e "Combos").

**1. Ajustes de comportamento (`paginas/Produtos.jsx`)**
- "Repor estoque": campo novo "Motivo (opcional)" (≤ 255, com contador). `PATCH /produtos/{id}/entrada` envia
  `{ quantidade (inteiro ≥ 1), motivo? }`; motivo vazio não vai. Sucesso: "Estoque reposto. A entrada foi
  registrada no histórico de estoque.". Erros mostram a `message` do back (o 404 agora tem corpo); um 403 sem
  mensagem vira "Você não tem permissão para dar entrada no estoque.".
- Nota fiscal: cada item vai com `motivo: "Entrada por nota fiscal"`. Se um item falhar, a mensagem diz qual,
  com a `message` do back, e quantos itens anteriores já entraram (a lista é recarregada).
- Cadastro com saldo inicial > 0: a mensagem diz que o saldo inicial foi para o histórico de estoque.
- `GET /combos`: o front não usava (conferido com busca em `src`). Nada quebrado; a tela de composição usa as
  rotas novas `GET /combos/{id}` e `PUT /combos/{id}/componentes`.

**2. Perdas de unidade (`paginas/Perdas.jsx`/`.css`) — o mock saiu**
- Seção "Perdas e ajustes de unidades", abaixo de "Garrafas abertas". Botões por permissão:
  "Registrar perda" e "Registrar amostra" (`estoque_perdas`), "Ajustar estoque" (`estoque_ajuste`). Sem nenhuma,
  um aviso. No modal, o tipo só oferece os tipos permitidos.
- Modal: produto escolhido da lista (`GET /produtos`, ativos, sem COMBO e DRINK, que não têm saldo próprio), com
  filtro por nome ou código e o saldo de cada um. Também: quantidade inteira > 0, "Tirar do estoque"/"Somar ao estoque" no
  ajuste (vira o delta com sinal) e motivo obrigatório (≤ 255, contador). Mostra saldo atual → depois.
- O front barra saída maior que o saldo antes de enviar (mesma regra do back: estoque negativo só pela venda). No
  409, mostra a `message` do back e recarrega os produtos. 403 e 404 têm mensagem própria; sem `produtos_ver`,
  o modal explica que não consegue listar os produtos.
- Lista de baixo: com `estoque_historico`, "Últimos registros" com abas Perdas/Amostras/Ajustes
  (`GET /estoque/movimentos?tipo=…&limit=10`), "Atualizar" e "Ver histórico completo" (abre o histórico já
  filtrado pelo tipo). Sem essa permissão, mostra só o que foi registrado nesta visita (respostas 201).
- A coluna "Prejuízo" do mock saiu: o livro não guarda custo.

**3. Histórico de estoque (`paginas/HistoricoEstoque.jsx`/`.css`, rota `/historico-estoque`)**
- Rota com `PermissionRoute permissao="estoque_historico"` e item de menu "Histórico de estoque" só com essa
  permissão.
- `GET /estoque/movimentos`, 20 por página, por cursor. Aplicar ou limpar filtros recomeça sem cursor.
  - Filtro de produto: lista com inativos (`incluirInativos=true`); sem `produtos_ver`, campo do código.
  - Tipo: os 8 do contrato. Período De/Até, com validação de início ≤ fim.
  - Funcionário: `/funcionarios` ou `/funcionarios/responsaveis`, como no histórico de vendas. Sem nenhuma das
    duas, o filtro some.
- Colunas: data, produto (+ código), tipo (selo), quantidade (±, colorida), saldo antes, saldo depois,
  responsável, motivo e venda. A venda é `#idEvento` e abre o `DetalheVenda` com `vendas_historico`; sem ela,
  só o número. Cancelar ou devolver no detalhe recarrega a lista.
- Abre filtrada por `?idProduto=N` (ação "Movimentações" em Produtos, só com `estoque_historico`) ou
  `?tipo=PERDA|AMOSTRA|AJUSTE` (link de Perdas). A página remonta quando a URL muda.
- `componentes/CursorPagination.jsx` e `hooks/useCursorPagination.js` estavam **vazios** no repositório; foram
  implementados (componente Anterior/Página N/Próxima e hook com a pilha de cursores). Hoje só o histórico de
  estoque usa; o histórico de vendas ficou como estava.

**4. Composição do combo (`componentes/ComposicaoCombo.jsx`/`.css`)**
- Ação "Composição" nas linhas de categoria COMBO. Modal com `GET /combos/{id}`: componente, categoria e
  quantidade por combo; selo "Excluído" em componente inativo, e aviso para trocá-lo.
- "Editar composição" (só `produtos_criar`): linhas de produto + quantidade, "Adicionar componente" (até 50) e
  remover. O PUT substitui a lista inteira.
- Validação antes de enviar, por linha: produto escolhido, nem o próprio combo nem outro COMBO, ativo, sem
  repetição, quantidade inteira > 0. Também: pelo menos 1 e no máximo 50 componentes. A lista de escolha só tem
  produtos ativos e que não são combo. Os 400/403/404 do back aparecem no modal com a `message`.

**Validação:** `npm run lint` e `npm run build` passam (só o aviso antigo de chunk > 500 kB). Não testei no
navegador com o back rodando.

## Tarefa 11 (05/12/2026) — "Mais vendidos" no Dashboard (item 12, desejável): PRONTO

Contrato: `back-end/ANDAMENTO.md`, "Dashboard (item 12)" → "Mais vendidos".

- Bloco "Mais vendidos" (`paginas/Dashboard.jsx`/`.css`), no fim do painel, abaixo da série. Usa
  `GET /eventos/dashboard/mais-vendidos` com **os mesmos parâmetros do resumo** (período, `escopo`/`idCaixa`)
  + `limite=10`. Trocar o período ou o escopo recarrega o bloco.
- Só aparece dentro do painel de vendas, que já exige `vendas_historico`. Não consulta enquanto falta escolher o
  caixa ou aplicar as datas.
- Lista ordenada (ordem do back): posição, nome, categoria (rótulo de `utils/categorias`), quantidade e valor. Tem
  uma barra fina proporcional à quantidade do 1º colocado. Dose e bebida fracionada aparecem em "doses"; o resto,
  em "un.". O subtítulo diz que o valor é antes do desconto da venda e que o combo conta como 1 item. Nenhum KPI
  do resumo é repetido.
- Estados: carregando, vazio ("Nenhum produto vendido no período."), erro com a `message` do back e
  "Tentar de novo", e 403 ("Você não tem permissão para ver os mais vendidos deste escopo.").
- Se o próprio resumo falhar, o bloco não aparece (o aviso e o "Tentar de novo" do resumo já estão na tela). O
  retry do resumo recarrega os dois.
- O ranking por vendedor continua fora (é outra coisa, sem endpoint novo).

**Validação:** `npm run lint` e `npm run build` passam (só o aviso antigo de chunk > 500 kB). Não testei no
navegador com o back rodando.

## Tarefa 10 (05/12/2026) — inativos (D-N), PDV, imagem (D-O) e garrafa lacrada (D-M): PRONTO

Contrato: `back-end/ANDAMENTO.md`, seções "Produtos" (D-N, D-O), "Venda" (aviso D-N) e "Garrafas" (D-M).

**1. D-N — inativos em Produtos (`paginas/Produtos.jsx`/`.css`)**
- Caixa "Mostrar inativos" nos filtros. Marcada, faz `GET /produtos?incluirInativos=true`. A tela usa
  `GET /produtos` (sem cursor), então trocar o filtro só recarrega e volta para a página 1. Não há cursor a zerar.
- Linha inativa: texto apagado e selo "Inativo". Ações: Editar, Histórico de preços e **Reativar**
  (`produtos_criar`). Excluir some na linha inativa.
- Reativar = `PUT /produtos/{id}` com os dados atuais + `ativo: true`. O PUT exige o corpo inteiro. O preço é o
  mesmo, então não pede `produtos_preco`. Sem `imagem` no corpo, a imagem fica como está.
- O front nunca manda `ativo=false` (a exclusão continua pelo `DELETE`). Se um 403 vier ("Você não tem
  permissão para excluir produtos"), a mensagem do back é mostrada, como nos outros erros.
- Filtro do front: a tabela deixou de filtrar `ativo === false` (o back já oculta). **Ficaram** o filtro do PDV
  (proteção) e o de "Repor estoque"/nota fiscal (`produtosAtivos`), porque com "Mostrar inativos" ligado os
  inativos estão na lista e não devem receber entrada.
- O modal e a mensagem de exclusão dizem que dá para reativar em "Mostrar inativos".

**2. PDV — venda recusada por produto excluído (`paginas/Vendas.jsx`/`.css`)**
- No 400 da finalização, o front lê o id na mensagem do back (`Produto excluído: "…" (id N)` ou
  `Produto excluído no combo "…" (id N): o componente "…" (id M)`). Ele marca a linha do carrinho em vermelho com
  o aviso ("Produto excluído do cadastro…" ou "O componente "X" deste combo foi excluído…") e tira o produto da
  busca.
- O carrinho **não é limpo** (o back não grava nada nesse 400). O aviso some ao remover o item ou ao finalizar.
- Outros 400 passaram a mostrar a `message` do back (antes só 403/404/409).

**3. D-O — imagem (`utils/imagemProduto.js`, `componentes/MiniaturaProduto.jsx`/`.css`)**
- Campo "Imagem (URL)" no cadastro e na edição (`maxLength` 255). A validação no front é a mesma regra do back:
  vazio aceito, até 255, sem espaços, `new URL` válida, `http:`/`https:` e host. O erro aparece embaixo do campo e
  bloqueia o envio. O valor vai aparado; na edição, vazio = `""` = remove a imagem.
- Miniatura de 32 px ao lado do nome na tabela de Produtos. Sem URL, ou se a imagem não carregar (`onError`), mostra
  um ícone neutro (`key` = URL, para a falha não ficar presa).
- PDV: miniatura de 24 px na busca **só quando o produto tem imagem**. Produtos sem imagem ficam como antes.

**4. D-M — saída em garrafa lacrada (`componentes/GarrafasAbertas.jsx`/`.css`, tela Perdas)**
- Botão "Saída de garrafa lacrada" (só `estoque_perdas`). O modal lista `GET /unidadesBebidas/status/FECHADO`
  (produto · #id · ml) para escolher a garrafa. Escolhida a garrafa, mostra o aviso amarelo "A garrafa será aberta e 1 unidade
  será baixada do estoque de X" e o mesmo formulário (tipo, ml até o volume, motivo). O botão vira "Abrir e
  registrar". Volume disponível = `mlAtual` (ou `mlInicial` se nulo), como no back.
- Sucesso: "Garrafa aberta e 1 unidade baixada do estoque. Amostra registrada: restam X ml." A lista de abertas é
  recarregada (a garrafa passa para ela).
- 409: mostra a `message` do back + "A lista foi atualizada." A reserva da lacrada é "a quantidade passa do
  volume, ou ela já foi aberta ou esgotada por outra operação. Nada foi baixado do estoque.". As duas listas são
  recarregadas. Se a garrafa saiu das lacradas, o aviso fica no modal.
- O formulário da garrafa aberta virou `FormSaida`, compartilhado pelos dois modais.

**Validação:** `npm run lint` e `npm run build` passam (só o aviso antigo de chunk > 500 kB). Não testei no
navegador com o back rodando.

## Tarefa 9 (05/12/2026) — fracionados em Produtos (item 9) e descontos no caixa (item 11, D-J): PRONTO

**1. Item 9 — fracionados na tabela de Produtos (`paginas/Produtos.jsx`/`.css`)**
- Em `BEBIDA_FRACIONADA`, a coluna Estoque mostra o selo do saldo e, embaixo, "garrafas fechadas" e
  "+ X ml aberto (N garrafas)" ou "nenhuma aberta".
- **Garrafas fechadas = saldo do produto (`qtdUnidade`).** O back baixa 1 unidade ao abrir uma garrafa
  (`EventoService.abrirGarrafa`) e pode abrir garrafa "virtual" sem registro `FECHADO`. Contar registros
  `FECHADO` em `/unidadesBebidas` daria um número errado. O selo, os filtros e a regra do mínimo não mudaram.
- **Volume aberto:** uma só chamada, `GET /unidadesBebidas/status/ABERTO`, agrupada por `produto.idProduto`
  (soma de `mlAtual`). Sem N+1 e sem o `GET /unidadesBebidas` completo, que traria também as esgotadas.
  Recarrega junto com os produtos.
- Sem `estoque_ver`, ou se a consulta falhar, a consulta não é feita ou o erro só vai para o console. A linha
  extra não aparece e a tabela fica como antes.

**2. Item 11 (D-J) — descontos no fechamento e no relatório do caixa (`paginas/Caixas.jsx`/`.css`)**
- `ResumoCaixa` (usado no resumo do fechamento e no modal de relatório): linha discreta "Descontos
  concedidos (N vendas) − R$ X" em "Recebimentos por forma", só quando `totalDescontos > 0`. Com 0 ou
  `null` (caixa aberto), não aparece. É informativa e não entra na conta da gaveta.
- A tabela de caixas fechados não ganhou coluna (não foi pedido).

**Não feito (de propósito):** D-N (inativos) e imagem do produto, até o back definir o contrato. Feitos na
Tarefa 10.

**Validação:** `npm run lint` e `npm run build` passam (só o aviso antigo de chunk > 500 kB). Não testei
no navegador com o back rodando.

## Tarefa 8 (05/12/2026) — histórico de preços (14), exclusão lógica, garrafas (7) e produtos (9): PRONTO

Contrato: `back-end/ANDAMENTO.md`, seções D-K (histórico de preços e exclusão lógica) e D-H/D-I (garrafas).

**1. Item 14 — histórico de preços (`componentes/HistoricoPrecoProduto.jsx`/`.css`)**
- Ação "Histórico de preços" em cada linha de Produtos, só com `produtos_preco`. Abre um modal com
  `GET /produtos/{id}/historico-preco`.
- Colunas: quando, preço anterior ("—" na linha INICIAL), preço novo, quem e origem (Preço inicial /
  Alteração no sistema / Alteração direta no banco). "Quem" só aparece em APLICACAO; INICIAL e BANCO
  mostram "—".
- Período: os campos já vêm com os últimos 90 dias (hoje e os 89 anteriores) e as duas datas são
  enviadas. O front recusa só uma data ou início depois do fim. Há um botão "Últimos 90 dias".
- Estados: carregando, vazio ("Nenhuma alteração de preço no período."), erro com a `message` do back,
  403 ("Você não tem permissão…"), 404.

**2. Exclusão lógica (`DELETE /produtos/{id}` → `ativo=false`)**
- Produtos e PDV filtram `ativo === false` (o PDV ao carregar; Produtos em `produtosAtivos`, usado
  também na lista "Repor estoque" e no casamento da nota fiscal). Provisório até a decisão D-N no back.
- O modal de exclusão diz que o produto sai da lista e do PDV e que vendas, histórico de preços e
  movimentos ficam. A mensagem de sucesso foi ajustada.

**3. Item 7 — garrafas abertas (`componentes/GarrafasAbertas.jsx`/`.css`, na tela Perdas)**
- Seção "Garrafas abertas" no topo de Perdas, só com `estoque_ver`. Usa
  `GET /unidadesBebidas/status/ABERTO`: produto, ml restante de ml inicial (barra amarela com ≤ 20%),
  aberta em. Tem busca por produto e botão Atualizar.
- "Registrar saída" (só `estoque_perdas`): tipo AMOSTRA ou PERDA, ml (inteiro > 0, até o disponível) e
  motivo obrigatório (≤ 255, com contador), enviados por `POST /unidadesBebidas/{id}/saidas`.
  - Em 409, mostra a `message` do back, que já explica (ml acima do volume, ou garrafa não aberta);
    sem ela, há um texto de reserva claro. Também recarrega a lista, porque o volume pode ter mudado
    por uma venda de dose.
- "Movimentos": `GET /unidadesBebidas/{id}/movimentos`, com quando, tipo, ml (±), antes → depois, quem
  e motivo ou "Venda nº X".
- A tela de Perdas passou a rolar (`overflow-y: auto`). **O restante de Perdas continua com dados
  fictícios (mock)**: perda de unidade lacrada depende do D-M (opção 3) no back.

**4. Item 9 — Produtos sem imagem (`paginas/Produtos.jsx`/`.css`, `utils/categorias.js`)**
- Colunas novas: Categoria e Mínimo. O saldo virou um selo amarelo (no mínimo ou abaixo) ou vermelho
  (sem estoque), nas mesmas cores da reposição.
- Filtros: busca por nome ou código, categoria e estoque (todo / no mínimo ou abaixo / sem estoque),
  com contagem e "Nenhum produto encontrado com esses filtros.". A paginação volta para a 1 ao filtrar
  e nunca fica numa página vazia. "No mínimo ou abaixo" segue a regra da reposição (saldo ≤ mínimo).
- Ações sem emoji: Editar e Histórico de preços (ícone + texto, neutros) e Excluir (vermelho).
- Permissões:
  - Editar e Cadastrar: `produtos_criar` (o PUT exige essa permissão no back).
  - Excluir: `produtos_excluir`.
  - Ler nota fiscal e Repor estoque: `estoque_entrada`.
  - Histórico: `produtos_preco`.
- Mensagens padronizadas com `avisar(texto, tipo)`: sucesso em verde, erro em vermelho, info em cinza.
  Somem em 4 s, menos a info. Os erros mostram a `message` do back quando há. O "Erro ao editar
  produto." da reposição foi corrigido.
- **Bug corrigido de passagem:** o Editar lia `qtdMinima`, mas a resposta traz `qtdMinimo`. O campo
  vinha vazio e salvar zerava o mínimo.
- `utils/categorias.js` concentra os rótulos (DRINK = "Dose", como nos formulários). O PDV passou a usar
  o mesmo util.
- Não feito: imagem (o back não mapeia a coluna). Os fracionados foram diferenciados na Tarefa 9.

**Validação:** `npm run lint` e `npm run build` passam (só o aviso antigo de chunk > 500 kB). Não testei
no navegador com o back rodando.

## Tarefa 7 (05/12/2026) — desconto no detalhe e no histórico (item 11) e tela de venda (item 8): PRONTO

**Item 11 — fechado**
- `DetalheVenda`: linha "Desconto concedido por" (`funcionarioDesconto` do `GET /eventos/{id}`), só quando
  `descontoValor > 0`.
- `HistoricoVendas`: o desconto aparece em R$, pequeno, embaixo do Total da linha (`desc. − R$ x`), só
  quando `descontoValor > 0`. Sem coluna nova.

**Item 8 — tela de venda (`paginas/Vendas.jsx`, `Vendas.css`, `utils/sessao.js`)**
- Busca por nome **ou** pelo código (`idProduto`; aceita `12` ou `#12`). Não diferencia maiúsculas nem
  acentos. O código exato vem primeiro. Nova coluna "Cód." na tabela. O PDV usa um input controlado
  no lugar do `Buscar`, para limpar a busca ao finalizar; o visual é o mesmo (`Buscar.css`).
- Categoria em `<select>` ("Todas as categorias" + valores distintos de `produto.categoria.categoria`,
  com rótulo legível, ex.: "Bebida fracionada"). Sem rolagem lateral. Escolher só a categoria já lista
  os produtos dela.
- Ordenação em `<select>`: nome A–Z, nome Z–A, menor preço, maior preço. Mostra a contagem de
  resultados e "Nenhum produto encontrado.".
- Painel de pagamento: o conteúdo (subtotal, desconto, pagamento, cliente, troco) rola e o rodapé fica
  fixo com Total, "Finalizar Venda" e a mensagem. Em tela ≤ 900 px o painel não tem altura própria, e
  o rodapé gruda no fim da janela (`position: sticky`).
- Carrinho guardado em `sessionStorage` (`pdvCarrinho`). Sobrevive à navegação e ao recarregar a aba.
  É limpo ao finalizar a venda e ao sair: `limparSessao` cobre logout, 401 e token vencido.
- Checagens de estoque do carrinho: **não mexi** (o back barra).
- O diff de `Vendas.jsx` é grande porque o painel ganhou dois wrappers e foi reindentado.
  `git diff -w` mostra a mudança real (~130 linhas).

**Validação:** `npm run lint` e `npm run build` passam (só o aviso antigo de chunk > 500 kB). Não testei
no navegador com o back rodando.

## Tarefa 6 (05/12/2026) — bugs da auditoria, notificações (item 10) e desconto (item 11): PRONTO

**Bugs corrigidos**
- `Vendas.jsx`: a coluna Estoque da busca mostra `qtdUnidade`.
- `Produtos.jsx`: a coluna "Preço de custo" mostra `custoUnitario`.
- Ainda não mexi: as checagens de estoque do carrinho (`adicionarAoCarrinho` e `alterarQuantidade`)
  continuam lendo `produto.estoque`, que vem `undefined`, então nunca bloqueiam. Não troquei por
  `qtdUnidade` porque BEBIDA_FRACIONADA e DRINK baixam ml de `UnidadeBebida`, não `qtdUnidade`
  (`EventoService`): bloquearia dose vendável. Quem barra hoje é o back. Fica para o item 8 ou 9.

**Item 10 — notificações (`componentes/Header.jsx`, `Header.css`, `utils/gravidade.js`)**
- O sino consulta `GET /eventos/dashboard/reposicao` só com `vendas_historico` ou `estoque_ver`.
  Sem permissão, o sino fica desabilitado e não faz nenhuma requisição.
- O contador mostra o total da lista inteira (inclui MEDIUM), com "99+" acima de 99. A cor segue a
  gravidade mais alta presente: crítico vermelho, alto laranja, médio amarelo.
- O dropdown mostra selo de gravidade (ícone + rótulo), nome, saldo e mínimo, e o link
  "Ir para Produtos" (só com `produtos_ver`). Fecha com clique fora ou Esc. É acessível:
  `aria-expanded`, e o rótulo do botão traz o total.
- Atualiza ao montar, ao abrir o dropdown e a cada 60 s. O timer recomeça a cada consulta.
  Atualizar não interrompe a venda: não abre nada, não mostra carregando por cima. Um erro mantém a
  última lista e aparece só dentro do dropdown.
- `GRAVIDADE` saiu do Dashboard para `src/utils/gravidade.js`, com `infoGravidade`,
  `gravidadeMaisAlta` e `PERMISSOES_REPOSICAO`. Cada tela monta a própria classe de cor pelo `tom`;
  o visual do Dashboard não mudou.

**Item 11 — desconto no PDV (`paginas/Vendas.jsx`, `Vendas.css`)**
- Escolha entre R$ e %: envia `descontoTipo` VALOR ou PERCENTUAL e `descontoValor` (valor em R$ ou
  percentual com 2 casas). Em %, mostra o equivalente em R$.
- A conta é em centavos inteiros, com meio centavo arredondado para cima, como o `HALF_UP` do back,
  para o total do front bater com o do back.
- Não limita mais em silêncio. Desconto negativo, acima de 100% ou em R$ acima do subtotal mostra
  erro visível (`role="alert"`, campo marcado como inválido), o Total aparece como "—" e "Finalizar"
  fica desabilitado (também barrado dentro de `finalizarVenda`). Se o carrinho diminuir e o desconto
  passar a exceder o subtotal, o erro aparece na hora.
- Permissão sem mudança: o campo só aparece com `vendas_desconto`, e o back confere.
- Quem concedeu no `DetalheVenda`: o back passou a expor o campo; feito na Tarefa 7.

**Validação:** `npm run lint` e `npm run build` passam (só o aviso antigo de chunk > 500 kB).
Não testei no navegador com o back rodando.

## Auditoria (04/12/2026) — itens 8, 9, 10, 11 e 14 (só leitura, nenhum código alterado)

Esforço: P = horas, só front · M = 1–2 dias ou depende de um ajuste pequeno no back · G = vários dias e/ou
depende de contrato/decisão no back.

| Item | Situação | Esforço |
|---|---|---|
| 8 — tela de venda | **pronto na Tarefa 7** (sem código de barras) | — |
| 9 — produtos/estoque | **pronto na Tarefa 8**, menos imagem (depende do back) | — |
| 10 — notificações | **pronto na Tarefa 6** | — |
| 11 — desconto | **pronto** (Tarefas 6 e 7) | — |
| 14 — histórico de preços | **pronto na Tarefa 8** | — |

**Bugs encontrados na auditoria** (corrigidos na Tarefa 6):
- `Vendas.jsx` (tabela da busca): a coluna Estoque usa `produto.estoque`, que não existe na resposta de
  `GET /produtos` (o campo é `qtdUnidade`); aparece vazia.
- `Produtos.jsx`: a coluna "Preço de custo" usa `item.custo`, mas o back serializa `custoUnitario`;
  aparece R$ 0,00 para todos.

### Item 8 — tela de venda (`src/paginas/Vendas.jsx`, `Vendas.css`, `componentes/Buscar.jsx`): PARCIAL · M

| Critério | Hoje |
|---|---|
| Busca por código e por nome | **Só nome.** O placeholder diz "nome ou código", mas `buscar()` filtra só `p.nome`. O `Produto` não tem campo de código (nem de barras); dá para buscar por `idProduto` sem back. Código de barras precisaria de coluna e contrato. |
| Categorias em seletor sem rolagem lateral | **Não existe.** O PDV só lista produtos quando há texto na busca; não há categorias. Os dados já vêm em `produto.categoria.categoria`. |
| Ordenação por nome e preço | **Não existe.** |
| Total e finalizar sempre acessíveis | **Parcial.** O painel `.resumo-financeiro` é sticky, mas tem `overflow-y: auto` e o "Finalizar Venda" é o último elemento: com divisão de pagamento, cliente e troco abertos, total e botão podem sair da área visível. Falta fixar total + finalizar no rodapé do painel. |
| Carrinho preservado ao abrir cadastros | **Não.** O carrinho é `useState` local; navegar (inclusive pelo link "Abrir um caixa") perde tudo. Não há cadastro aberto a partir do PDV. Falta guardar o carrinho (ex.: `sessionStorage`) ou abrir cadastros em modal. |

### Item 9 — produtos/estoque (`src/paginas/Produtos.jsx`, `Produtos.css`, `Perdas.jsx`): PARCIAL · G

| Critério | Hoje |
|---|---|
| Imagem | **Não.** O banco tem `tbl_produto.imagem` (migration 010), mas a entidade `Produto` do back não mapeia a coluna. Depende do back (campo + upload ou URL). |
| Categoria | **Parcial.** Existe nos formulários de cadastro e edição, mas não aparece na tabela. |
| Preço | Venda: sim. Custo: **com bug** (ver acima). |
| Saldo | Sim (`qtdUnidade`, coluna "Estoque"). |
| Mínimo | **Não aparece na tabela** (só no formulário). |
| Filtros (categoria, abaixo do mínimo, sem estoque) | **Não existem.** Só a busca por nome. Dá para fazer no front com os dados de `GET /produtos`; `/produtos/paginados` só aceita `busca`. |
| Sem ações duplicadas | **Parcial.** "Repor Estoque" e "Ler Nota Fiscal" são dois caminhos de entrada de estoque, e a paginação é local. Os botões de cadastrar, excluir e repor aparecem mesmo sem `produtos_criar`, `produtos_excluir` ou `estoque_entrada` (só o preço confere `produtos_preco`). |
| Cores e mensagens padronizadas | **Não.** Ações com emoji (✏️ 🗑 🧾); mensagens misturadas: o erro de reposição diz "Erro ao editar produto."; há erro com e sem ponto final; um `setMensagem` único com `setTimeout` em alguns casos e não em outros. |
| Fracionados (garrafas fechadas × volume aberto) | **Não.** A tabela mostra só `qtdUnidade` para todos. O back já expõe `GET /unidadesBebidas` (e `/status/{status}`, com `mlAtual`, `mlInicial`, ABERTO/FECHADO/ESGOTADA), mas nenhuma tela usa. Falta uma rota de resumo por produto, ou agregar no front. |

### Item 10 — notificações (`src/componentes/Header.jsx`, `Header.css`): NÃO INICIADO · M

- O sino do Header é só um ícone: sem `onClick`, sem contador e sem dropdown.
- **Não usa `GET /eventos/dashboard/reposicao`.** Hoje só o Dashboard chama esse endpoint.
- O endpoint atende: lista ordenada por gravidade, permissão `vendas_historico` ou `estoque_ver`, lista
  vazia quando não há nada a repor. Falta no front: buscar ao montar e a cada intervalo (ou ao abrir),
  contador (total ou só CRITICAL/HIGH), dropdown com os produtos e link para Produtos, escondido sem
  permissão. Dá para reaproveitar o `GRAVIDADE` do Dashboard (extrair para um util).
- Decisão de produto: "no limite" = toda a lista da reposição (inclui MEDIUM = no mínimo ou abaixo)?

### Item 11 — desconto (`src/paginas/Vendas.jsx`, painel "Resumo da venda"): PARCIAL · P

| Critério | Hoje |
|---|---|
| Subtotal | Sim. |
| Desconto | Sim, só em R$ (`descontoTipo: "VALOR"`). O back aceita `PERCENTUAL`; o front não oferece. |
| Total final | Sim. |
| Bloqueio de desconto acima da compra | **Parcial.** O valor aplicado é limitado em silêncio (`Math.min(desconto, subtotal)`) e o input tem `max`. Se a pessoa digita mais que o subtotal, o campo continua mostrando o número digitado enquanto o total usa o limite, sem mensagem. Falta erro visível e finalizar bloqueado. |
| Permissão | Sim: o campo só aparece com `vendas_desconto`, e o back também confere. |

### Item 14 — histórico de preços: NÃO INICIADO · M (front) + back

- Front: **não há tela nem chamada** de histórico de preços.
- Banco: tabela `historico_preco_produto` (migration 007: preço anterior e novo, quem, quando e origem) e
  triggers (008) já existem.
- Back: **não há entidade, endpoint nem contrato** para consultar o histórico. Precisa de contrato
  (ex.: histórico por produto, paginado) antes de o front começar. Lugar natural no front: aba ou modal
  no editar produto, ou consulta própria com filtro por produto e período.

## Tarefa 5 — Dashboard novo: PRONTO (04/12/2026)

Contrato: `back-end/ANDAMENTO.md`, seção "Dashboard (item 12) — D-G = opção 1 (decidida)". Conferido com
`DashboardController`, `ResumoVendasDashboardDTO`, `PontoSerieDashboardDTO`, `ReposicaoProdutoDTO` e
`SecurityConfig` (no working tree do back, ainda sem commit).

`src/paginas/Dashboard.jsx` e `Dashboard.css` foram reescritos. A tela usa só
`GET /eventos/dashboard/resumo`, `GET /eventos/dashboard/reposicao` e `GET /caixas/paginados`; nenhum dos
4 endpoints antigos é chamado.

- **Destaque:** faturamento **líquido** do período; bruto e devoluções em linhas menores abaixo.
- **Período:** Hoje (padrão; não envia datas, o back usa o dia do servidor), Semana (segunda-feira até
  hoje), Mês (dia 1 até hoje) e Personalizado (De/Até + Aplicar; datas invertidas ou só uma são barradas
  no front). "Vendas do mês" deixou de existir como card: é o período Mês.
- **Escopo:** Loja / Caixa. No escopo Caixa, a lista vem de `GET /caixas/paginados` (o mesmo hook do
  histórico, agora em `src/hooks/useOpcoesDeCaixa.js`), com "Mais antigos" para a página seguinte. Sem
  permissão para listar caixas, o botão Caixa fica desabilitado. Enquanto nenhum caixa é escolhido, a
  tela pede a escolha e não consulta o resumo.
- **Faixa "Mostrando: …"** com o escopo e o período **aplicados** (vindos da resposta), em azul no escopo
  Caixa. Caixa aberto recebe a etiqueta "aberto · parcial".
- **KPIs:** vendas (concluídas), itens vendidos e canceladas do período ("não entram no faturamento").
- **Formas de pagamento:** barras horizontais por valor, com R$ e % sobre o bruto (formas + fiado + sem
  forma = bruto). Fiado e "sem forma registrada" ficam abaixo de uma divisória; o fiado tem barra
  hachurada e o rótulo "a receber".
- **Série:** barras do líquido por hora (período de um dia) ou por dia, com tooltip (líquido, bruto,
  devoluções, vendas), linha do zero quando há balde negativo e "Ver em tabela". Período sem movimento
  mostra o estado vazio em vez de um gráfico zerado.
- **Reposição:** só com `vendas_historico` ou `estoque_ver`. Selo de gravidade com ícone e rótulo
  (Crítico / Alto / Médio), nome, mensagem do back e saldo/mínimo. Mostra 8 itens e "Ver todos"; link
  para Produtos com `produtos_ver`. Título "estoque da loja inteira, agora" no escopo Caixa. O bloco fica
  sempre montado: trocar período ou escopo não refaz a consulta.
- **Permissões:** sem `vendas_historico` não há consulta ao resumo; quem tem só `estoque_ver` vê apenas a
  reposição. Sem nenhuma das duas, a tela mostra uma mensagem.
- **Erros:** 400, 403 e 404 mostram o `message` do back (404 = caixa inexistente), com "Tentar de novo".
  O 401 é tratado pelo interceptor global (limpa a sessão e volta ao login).

**Ranking por vendedor: removido da tela** (voltou na Tarefa 15, com endpoint novo). Ele não existe nos endpoints novos; vinha só de
`/eventos/ranking-funcionarios`, que esta tela não pode mais usar. Para voltar (escopo Loja), o back
precisa incluí-lo no contrato do resumo ou num endpoint novo.

`src/componentes/BotaoDashboard.jsx` ficou sem uso (as abas antigas não existem mais); não foi apagado.

## 4.4 Dashboard (item 12) — proposta original (implementada na Tarefa 5)

Hoje a tela tem os cards "Vendas do Mês", "Faturamento do Dia" e "Ranking por Vendedor", um bloco de
filtro separado (Métrica, Período, De/Até) que só vale para o gráfico "Visão Detalhada de Vendas", e
abas "Visão Geral / Produtos / Vendas" sem conteúdo próprio. Problemas: indicadores que se repetem
(faturamento do dia e do mês, e o mesmo dado no gráfico), filtros que valem só para parte da tela e
nenhuma noção de escopo.

### Layout proposto (de cima para baixo)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ Dashboard                                                                    │
│ Escopo: [ Loja inteira ▾ ]   Período: [Hoje] [7 dias] [Mês] [De … Até …]     │
│ ▶ Mostrando: LOJA INTEIRA · hoje, 04/12/2026                                 │
├──────────────────────────────────────────────────────────────────────────────┤
│  FATURAMENTO                                    │ Vendas    │ Itens vendidos │
│  R$ 3.482,90        (destaque)                  │ 57        │ 214            │
│  hoje · 57 vendas concluídas                    │ 2 cancel. │                │
├─────────────────────────────────────────────────┴───────────┴────────────────┤
│ Distribuição por forma de pagamento            │ Reposição (loja inteira)    │
│ Dinheiro   ████████████  R$ 1.420  41%          │ 8 produtos abaixo do mínimo │
│ PIX        ██████████    R$ 1.180  34%          │ • Heineken 600ml   2 / 12   │
│ Débito     ████          R$   510  15%          │ • …                         │
│ Crédito    ██            R$   250   7%          │ [Ver em Produtos]           │
│ Fiado (a receber) ▒      R$   123   3%          │                             │
├──────────────────────────────────────────────────────────────────────────────┤
│ Faturamento ao longo do período (barras: por hora em "Hoje", por dia nos demais)│
├──────────────────────────────────────────────────────────────────────────────┤
│ Ranking por vendedor (só no escopo Loja inteira)                             │
└──────────────────────────────────────────────────────────────────────────────┘
```

Regras do layout:

1. **Um filtro só para a tela inteira**: escopo + período no topo valem para todos os blocos. Some o
   bloco de filtro do gráfico, o seletor "Métrica" e as abas sem conteúdo.
2. **Identificação do escopo sempre visível**: a faixa "Mostrando: …" repete escopo e período em texto,
   por exemplo "LOJA INTEIRA · hoje, 04/12/2026" ou "CAIXA #7 (Ana, aberto) · parcial até 14:32". No
   escopo caixa, a faixa muda de cor para não ser confundida com a loja.
3. **Faturamento em destaque**: o card grande mostra o faturamento do período escolhido, e o período
   padrão é **Hoje**, então ao abrir a tela ele é o faturamento do dia. "Vendas do Mês" deixa de ser um
   card fixo; é o mesmo card com o período "Mês". Assim nenhum indicador aparece duas vezes.
4. **Vendas e itens vendidos**: dois números menores ao lado. Vendas mostra as concluídas e, embaixo,
   quantas foram canceladas no período.
5. **Distribuição por forma de pagamento**: barras horizontais ordenadas por valor, com R$ e %. FIADO
   aparece à parte, em tom diferente, como "a receber" (não é dinheiro recebido), com a mesma lógica do
   fechamento de caixa (`geraSaldoDevedor`).
6. **Reposição**: quantidade de produtos abaixo do mínimo e os mais críticos, com link para Produtos.
   O estoque é da loja: no escopo caixa o bloco continua mostrando a loja inteira e diz isso no título.
7. **Gráfico de evolução**: por hora quando o período é um dia, por dia nos demais.
8. **Ranking por vendedor**: só no escopo loja (em um caixa há um único responsável).
9. **Escopo caixa**: a lista vem de `GET /caixas/paginados` (a mesma do histórico). Caixa aberto aparece
   com valores parciais e o rótulo "parcial". Sem `caixa_abrir_fechar`, só os próprios caixas.

### O que o front vai precisar do back (a definir pelo back; nomes não são contrato)

- Um resumo por período e escopo (loja ou `idCaixa`) com: faturamento, quantidade de vendas
  concluídas e canceladas, itens vendidos e o total por forma de pagamento (com a marcação de fiado).
- A série do gráfico por hora ou por dia, com o mesmo escopo.
- Produtos para reposição (abaixo do mínimo), com a regra de "mínimo" definida no back.
- Definir se as devoluções parciais e os cancelamentos descontam o faturamento do período.
- Permissão: hoje o dashboard usa `vendas_historico`.

**Decisões tomadas:** destaque = faturamento líquido do período, padrão Hoje; o ranking some no escopo
Caixa. Na Tarefa 5 o ranking saiu da tela inteira, porque não há endpoint novo para ele.

## Tarefa 3 — item 13 (resumo)

- `/historico-vendas` (`vendas_historico`): busca pelo nº, filtros por data, vendedor e caixa,
  paginação por cursor (toda aplicação de filtro recomeça sem cursor), canceladas destacadas.
- O vendedor vem de `GET /funcionarios` (`usuarios_ver`) ou `/funcionarios/responsaveis`
  (`vendas_registrar`); sem nenhuma das duas, o filtro não aparece.
- `DetalheVenda` abre na própria tela, com os dados do cancelamento; o cancelamento total
  (`vendas_cancelar`) exige motivo e caixa aberto quando há dinheiro.
- `/caixas` aceita `caixa_abrir_fechar` OU `caixa_movimentar` (`PermissionRoute` com `algumaDe`). Abrir
  e Fechar só aparecem com `caixa_abrir_fechar`. `GET /caixas/abertos` agora aceita `caixa_movimentar`
  no back, então a limitação registrada antes deixou de existir.

## Pendências — só com contrato no `back-end/ANDAMENTO.md`

1. ~~Ranking por vendedor no dashboard (escopo Loja)~~: feito na Tarefa 15 (`/eventos/dashboard/ranking-vendedores`).
9. ~~Promoções e composição de combo~~: feitos na Tarefa 16.
2. Devoluções já feitas no `VendaDetalheDTO` (quantidade devolvida por item e valor já devolvido), para mostrar o saldo devolvível e "Todos os itens desta venda já foram devolvidos" (Tarefa 20, item 4).
3. Rota de vendedores acessível com `vendas_historico` (opcional), para o filtro por vendedor.
4. ~~Quem concedeu o desconto no `VendaDetalheDTO`~~: feito na Tarefa 7. Total de descontos no fechamento do caixa: ver D-J no back.
5. ~~Contrato do histórico de preços~~: feito na Tarefa 8.
6. D-N (inativos): hoje o front filtra `ativo=false`; se o back passar a ocultar, o filtro vira redundante (inofensivo). Reativar produto não tem tela.
7. D-M (saída em garrafa lacrada) e perda de unidade: a parte mock de Perdas depende disso.
8. Imagem do produto (item 9): a entidade não mapeia `tbl_produto.imagem`.
10. ~~`custoUnitario` no `ProdutoRequestDTO`~~: o back já grava (conferido na Tarefa 18).
11. Dashboard: `quantidade` (`/mais-vendidos`) líquida de devoluções; quando vier, "Mais vendidos" passa a descontar devolvidos (Tarefa 20, item 7). "Itens vendidos" já usa `quantidadeItensLiquida` do `/resumo` quando o back manda (Tarefa 21).
14. `idProdutoPai` no `ProdutoRequestDTO` (POST/PUT) para gravar a garrafa de origem da dose (Tarefa 22). Hoje é ignorado.
12. `lucroBrutoEstimado` e `coberturaCusto` no `/eventos/dashboard/resumo`: o card da Tarefa 20 só aparece quando vierem.
15. (Decisão do front, Etapa 4) COMBO em Produtos ainda mostra saldo/selo "Sem estoque" e aparece em "Repor estoque" e na nota fiscal; o DRINK já não. Confirmar se o combo deve seguir o mesmo tratamento sem saldo.

## Validação

- `npm run lint`: sem erros.
- `npm run build`: ok, só com o aviso de chunk > 500 kB que já existia.
- As migrations 011 a 014 já estão aplicadas no banco do desenvolvedor.
- Tarefa 17: as 4 telas conferidas no navegador contra o back local em 1280px e 390px (conteúdo).
