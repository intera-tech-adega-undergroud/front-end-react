import { useEffect, useState } from "react";
import { User, UserPlus } from "lucide-react";
import "./RegistroFiado.css";
import LinhaFiado from "../componentes/LinhaFiado";
import ModalCobrarFiado from "../componentes/ModalCobrarFiado";
import ModalExtratoFiado from "../componentes/ModalExtratoFiado";
import iconMoney from "../assets/iconMoney.svg";
import api from "../services/api";

function CreditRecordPage() {
  const [status, setStatus] = useState("Todos");
  const [mostrarModalCliente, setMostrarModalCliente] = useState(false);
  const [salvandoCliente, setSalvandoCliente] = useState(false);

  const [novoCliente, setNovoCliente] = useState({
    nome: "",
    telefone: "",
    email: "",
    compraFiado: true,
    saldoDevedor: 0,
  });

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

  const salvarCliente = async () => {
    if (salvandoCliente) return;

    if (!novoCliente.nome.trim()) {
      setMensagem("Informe o nome do cliente.");
      return;
    }

    try {
      setSalvandoCliente(true);

      // Mantido sem Authorization, como no código original
      await api.post("/clientes", novoCliente);

      setNovoCliente({
        nome: "",
        telefone: "",
        email: "",
        compraFiado: true,
        saldoDevedor: 0,
      });

      setMostrarModalCliente(false);
      await buscarFiados();

    } catch (erro) {
      console.error("ERRO AO CADASTRAR CLIENTE:", erro);
      setMensagem("Erro ao cadastrar cliente.");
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

  return (
    <>
      <main className="conteudo">
        <h1 className="titulo">Registro Fiado</h1>
        <p className="descricao-registro-fiado">
          Registre e acompanhe as vendas fiadas da sua adega, mantendo o controle dos valores pendentes e dos pagamentos realizados.
        </p>

        {mensagem && mensagem !== "Erro ao carregar registros de fiado." && (
          <p className="erro-pagamento">{mensagem}</p>
        )}

        <div className="filtros">
          <div className="cadastroCliente">
            <button
              className="btn-cadastrar-cliente"
              onClick={() => setMostrarModalCliente(true)}
            >
              <UserPlus size={18} strokeWidth={2.5} aria-hidden="true" />
              Cadastrar Cliente Fiado
            </button>
          </div>

          <div className="statusFiado">
            {["Todos", "Em Aberto", "Pagos"].map((item) => (
              <button
                key={item}
                className={status === item ? "active" : ""}
                onClick={() => {
                  setStatus(item);
                  setPaginaAtual(1);
                }}
              >
                {item}
              </button>
            ))}
          </div>

          <div className="valorAberto">
            <p className="totalAberto">Total em Aberto</p>
            <div className="valor">
              <span>R$</span>
              <p>{formatarValor(totalAberto)}</p>
            </div>
          </div>
        </div>

        {mostrarModalCliente && (
          <div
            className="modal-overlay"
            onClick={() => setMostrarModalCliente(false)}
          >
            <div className="modal-box" onClick={(e) => e.stopPropagation()}>
              <h2 className="modal-cliente-titulo">
                <User size={22} color="#B7FE56" aria-hidden="true" />
                Cadastrar Cliente Fiado
              </h2>

              <div className="modal-input-group">
                <label>Nome cliente</label>
                <input
                  type="text"
                  value={novoCliente.nome}
                  onChange={(e) =>
                    setNovoCliente({ ...novoCliente, nome: e.target.value })
                  }
                  placeholder="Nome do cliente"
                />
              </div>

              <div className="modal-input-group">
                <label>Telefone</label>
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
              </div>

              <div className="modal-input-group">
                <label>Email</label>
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
              </div>

              <div className="modal-input-group">
                <label>Permite compra fiado?</label>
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
              </div>

              <div className="modal-input-group">
                <label>Saldo devedor inicial</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={novoCliente.saldoDevedor}
                  onChange={(e) =>
                    setNovoCliente({
                      ...novoCliente,
                      saldoDevedor: Number(e.target.value),
                    })
                  }
                  placeholder="0.00"
                />
              </div>

              <div className="modal-actions">
                <button
                  className="btn-cancelar"
                  onClick={() => setMostrarModalCliente(false)}
                  disabled={salvandoCliente}
                >
                  Cancelar
                </button>

                <button
                  className="btn-salvar"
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

        <div className="tabela-container">
          <table>
            <thead>
              <tr>
                <th>Cliente</th>
                <th>Valor Total</th>
                <th>Data Venda</th>
                <th>Status</th>
                <th>Ações</th>
              </tr>
            </thead>

            <tbody>
              {carregando ? (
                <tr>
                  <td colSpan="5">Carregando fiados...</td>
                </tr>
              ) : mensagem === "Erro ao carregar registros de fiado." ? (
                <tr>
                  <td colSpan="5">
                    <section className="estado-erro-fiado" role="alert">
                      <div className="estado-erro-fiado-icone">
                        <img src={iconMoney} alt="" />
                      </div>
                      <h2>Erro ao carregar registros de fiado</h2>
                      <p>Não foi possível carregar os registros agora. Tente novamente em instantes.</p>
                    </section>
                  </td>
                </tr>
              ) : dadosFiltrados.length === 0 ? (
                <tr>
                  <td colSpan="5">Nenhum registro encontrado.</td>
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

          {totalPaginas > 1 && (
            <div className="paginacao-fiados">              
            <button
              disabled={paginaAtual === 1}
              onClick={() => setPaginaAtual(paginaAtual - 1)}
            >
              Anterior
            </button>

              {Array.from({ length: totalPaginas }, (_, index) => (
                <button
                  key={index + 1}
                  className={paginaAtual === index + 1 ? "pagina-ativa" : ""}
                  onClick={() => setPaginaAtual(index + 1)}
                >
                  {index + 1}
                </button>
              ))}

              <button
                disabled={paginaAtual === totalPaginas}
                onClick={() => setPaginaAtual(paginaAtual + 1)}
              >
                Próxima
              </button>
            </div>
          )}
        </div>
      </main>
    </>
  );
}

export default CreditRecordPage;