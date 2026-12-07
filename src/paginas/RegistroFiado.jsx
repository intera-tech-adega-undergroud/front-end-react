import { useEffect, useState } from "react";
import { User, UserPlus } from "lucide-react";
import "./RegistroFiado.css";
import LinhaFiado from "../componentes/LinhaFiado";
import ModalCobrarFiado from "../componentes/ModalCobrarFiado";
import ModalExtratoFiado from "../componentes/ModalExtratoFiado";
import Estado from "../componentes/Estado";
import iconMoney from "../assets/iconMoney.svg";
import api, { textoDoErro } from "../services/api";

function CreditRecordPage() {
  const [status, setStatus] = useState("Todos");
  const [mostrarModalCliente, setMostrarModalCliente] = useState(false);
  const [salvandoCliente, setSalvandoCliente] = useState(false);

  const [novoCliente, setNovoCliente] = useState({
    nome: "",
    telefone: "",
    email: "",
    compraFiado: true,
  });
  const [erroCliente, setErroCliente] = useState("");

  const [dados, setDados] = useState([]);
  const [mensagem, setMensagem] = useState("");
  const [carregando, setCarregando] = useState(false);

  const [registroSelecionado, setRegistroSelecionado] = useState(null);
  // Extrato (D-U) com estorno de recebimento (D-W).
  const [registroExtrato, setRegistroExtrato] = useState(null);

  const [paginaAtual, setPaginaAtual] = useState(1);
  const registrosPorPagina = 5;

  const buscarFiados = async () => {
    try {
      setCarregando(true);
      setMensagem("");

      const token = localStorage.getItem("tokenAdega");

      const resposta = await api.get("/fiados", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      const resultado = resposta.data;

      console.log("FIADOS DO BACKEND:", resultado);

      setDados(resultado);
    } catch (erro) {
      console.error("ERRO AO BUSCAR FIADOS:", erro);
      setMensagem("Erro ao carregar registros de fiado.");
    } finally {
      setCarregando(false);
    }
  };

  useEffect(() => {
    buscarFiados();
  }, []);

  // Pagamento = RECEBIMENTO no caixa (D-T): ver componentes/ModalCobrarFiado.
  const abrirModalCobrar = (item) => setRegistroSelecionado(item);
  const fecharModalCobrar = () => setRegistroSelecionado(null);
  const fecharExtrato = () => setRegistroExtrato(null);

  const abrirModalCliente = () => {
    setErroCliente("");
    setMostrarModalCliente(true);
  };

  const salvarCliente = async () => {
    if (salvandoCliente) return;

    if (!novoCliente.nome.trim()) {
      setErroCliente("Informe o nome do cliente.");
      return;
    }

    try {
      setSalvandoCliente(true);
      setErroCliente("");

      const token = localStorage.getItem("tokenAdega");

      await api.post("/clientes", novoCliente, {
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });

      setNovoCliente({
        nome: "",
        telefone: "",
        email: "",
        compraFiado: true,
      });

      setMostrarModalCliente(false);
      await buscarFiados();

    } catch (erro) {
      console.error("ERRO AO CADASTRAR CLIENTE:", erro);
      // 400 (dados inválidos), 401/403 (sem login ou sem permissão): mostra a mensagem do back no modal.
      const status = erro.response?.status;
      const data = erro.response?.data;
      const detalhe = data && typeof data === "object"
        ? data.message ?? data.mensagem ?? data.erro ?? textoDoErro(data)
        : textoDoErro(data);
      setErroCliente(
        [400, 401, 403].includes(status) && detalhe
          ? detalhe
          : status === 403
            ? "Você não tem permissão para cadastrar clientes."
            : "Erro ao cadastrar cliente."
      );
    } finally {
      setSalvandoCliente(false);
    }
  };

  const calcularTotalAberto = () => {
    return dados
      .filter((item) => item.status === "Em Aberto")
      .reduce((total, item) => total + Number(item.valor || 0), 0);
  };

  const totalAberto = calcularTotalAberto();

  const formatarValor = (valor) => {
    return Number(valor || 0).toLocaleString("pt-BR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
  };

  const normalizarStatus = (status) => {
    return String(status || "").trim().toLowerCase();
  };

  const dadosFiltrados = dados.filter((item) => {
    const statusItem = normalizarStatus(item.status);

    if (status === "Todos") return true;

    if (status === "Em Aberto") {
      return statusItem === "em aberto" || Number(item.valor) > 0;
    }

    if (status === "Pagos") {
      return (
        statusItem === "pago" ||
        statusItem === "quitado" ||
        Number(item.valor) <= 0
      );
    }

    return true;
  });

  const totalPaginas = Math.ceil(dadosFiltrados.length / registrosPorPagina);

  const indiceInicial = (paginaAtual - 1) * registrosPorPagina;
  const indiceFinal = indiceInicial + registrosPorPagina;

  const dadosPaginados = dadosFiltrados.slice(indiceInicial, indiceFinal);

  const erroAoCarregar = mensagem === "Erro ao carregar registros de fiado.";

  return (
    <section className="pagina fiado">
      <header className="cabecalho-pagina">
        <div>
          <h1>Registro Fiado</h1>
          <p>
            Registre e acompanhe as vendas fiadas da sua adega, mantendo o controle dos valores pendentes e dos pagamentos realizados.
          </p>
        </div>
        <div className="cabecalho-pagina-acoes">
          <button type="button" className="btn-primario" onClick={abrirModalCliente}>
            <UserPlus size={18} strokeWidth={2.5} aria-hidden="true" />
            Cadastrar Cliente Fiado
          </button>
        </div>
      </header>

      {mensagem && !erroAoCarregar && (
        <p className="aviso aviso-perigo" role="alert">{mensagem}</p>
      )}

      <div className="fiado-barra">
        <div className="segmentado" role="group" aria-label="Filtrar por status">
          {["Todos", "Em Aberto", "Pagos"].map((item) => (
            <button
              key={item}
              type="button"
              className={status === item ? "ativo" : ""}
              aria-pressed={status === item}
              onClick={() => {
                setStatus(item);
                setPaginaAtual(1);
              }}
            >
              {item}
            </button>
          ))}
        </div>

        <div className="cartao fiado-total">
          <span className="fiado-total-rotulo">Total em Aberto</span>
          <strong className={totalAberto > 0 ? "texto-perigo" : "texto-sucesso"}>
            R$ {formatarValor(totalAberto)}
          </strong>
        </div>
      </div>

      {mostrarModalCliente && (
        <div className="modal-camada" onClick={() => setMostrarModalCliente(false)}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="fiado-cliente-titulo"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 id="fiado-cliente-titulo" className="modal-titulo">
              <User size={22} aria-hidden="true" className="texto-marca" />
              Cadastrar Cliente Fiado
            </h2>

            <div className="grade-campos">
              <label className="campo campo-inteiro">
                Nome cliente
                <input
                  type="text"
                  value={novoCliente.nome}
                  onChange={(e) =>
                    setNovoCliente({ ...novoCliente, nome: e.target.value })
                  }
                  placeholder="Nome do cliente"
                />
              </label>

              <label className="campo">
                Telefone
                <input
                  type="text"
                  value={novoCliente.telefone}
                  onChange={(e) =>
                    setNovoCliente({
                      ...novoCliente,
                      telefone: e.target.value,
                    })
                  }
                  placeholder="(00) 00000-0000"
                />
              </label>

              <label className="campo">
                Email
                <input
                  type="email"
                  value={novoCliente.email}
                  onChange={(e) =>
                    setNovoCliente({
                      ...novoCliente,
                      email: e.target.value,
                    })
                  }
                  placeholder="cliente@email.com"
                />
              </label>

              <label className="campo">
                Permite compra fiado?
                <select
                  value={novoCliente.compraFiado}
                  onChange={(e) =>
                    setNovoCliente({
                      ...novoCliente,
                      compraFiado: e.target.value === "true",
                    })
                  }
                >
                  <option value="true">Sim</option>
                  <option value="false">Não</option>
                </select>
              </label>

            </div>

            {erroCliente && (
              <p className="aviso aviso-perigo" role="alert">{erroCliente}</p>
            )}

            <div className="modal-acoes">
              <button
                type="button"
                className="btn-secundario"
                onClick={() => setMostrarModalCliente(false)}
                disabled={salvandoCliente}
              >
                Cancelar
              </button>

              <button
                type="button"
                className="btn-primario"
                onClick={salvarCliente}
                disabled={salvandoCliente}
              >
                {salvandoCliente ? "Salvando..." : "Salvar"}
              </button>
            </div>
          </div>
        </div>
      )}

      {registroSelecionado && (
        <ModalCobrarFiado
          key={registroSelecionado.idCliente}
          registro={registroSelecionado}
          onFechar={fecharModalCobrar}
          onPago={() => buscarFiados()}
        />
      )}

      {registroExtrato && (
        <ModalExtratoFiado
          key={registroExtrato.idCliente}
          registro={registroExtrato}
          onFechar={fecharExtrato}
          onAlterado={() => buscarFiados()}
        />
      )}

      <div className="tabela-wrap fiado-tabela">
        <table className="tabela">
          <thead>
            <tr>
              <th>Cliente</th>
              <th className="num">Valor Total</th>
              <th>Data Venda</th>
              <th>Status</th>
              <th className="acoes">Ações</th>
            </tr>
          </thead>

          <tbody>
            {carregando ? (
              <tr>
                <td colSpan="5">
                  <Estado titulo="Carregando fiados..." />
                </td>
              </tr>
            ) : erroAoCarregar ? (
              <tr>
                <td colSpan="5">
                  <Estado tipo="erro" icone={<img src={iconMoney} alt="" />} titulo="Erro ao carregar registros de fiado">
                    Não foi possível carregar os registros agora. Tente novamente em instantes.
                  </Estado>
                </td>
              </tr>
            ) : dadosFiltrados.length === 0 ? (
              <tr>
                <td colSpan="5">
                  <Estado icone={<img src={iconMoney} alt="" />} titulo="Nenhum registro encontrado." />
                </td>
              </tr>
            ) : (
              dadosPaginados.map((item, index) => (
                <LinhaFiado
                  key={item.idCliente || index}
                  {...item}
                  onCobrar={() => abrirModalCobrar(item)}
                  onExtrato={item.idCliente ? () => setRegistroExtrato(item) : undefined}
                />
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPaginas > 1 && (
        <nav className="paginacao" aria-label="Paginação dos fiados">
          <button
            type="button"
            disabled={paginaAtual === 1}
            onClick={() => setPaginaAtual(paginaAtual - 1)}
          >
            Anterior
          </button>

          {Array.from({ length: totalPaginas }, (_, index) => (
            <button
              type="button"
              key={index + 1}
              aria-current={paginaAtual === index + 1 ? "page" : undefined}
              onClick={() => setPaginaAtual(index + 1)}
            >
              {index + 1}
            </button>
          ))}

          <button
            type="button"
            disabled={paginaAtual === totalPaginas}
            onClick={() => setPaginaAtual(paginaAtual + 1)}
          >
            Próxima
          </button>
        </nav>
      )}
    </section>
  );
}

export default CreditRecordPage;
