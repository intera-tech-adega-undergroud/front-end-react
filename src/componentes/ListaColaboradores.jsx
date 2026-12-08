import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { GRUPOS_PERMISSOES } from "../utils/permissoes";
import "./ListaColaboradores.css";

const API_FUNCIONARIOS = "http://localhost:8080/funcionarios";

function formatarTelefone(valor) {
  const nums = String(valor || "").replace(/\D/g, "").slice(0, 11);
  if (nums.length <= 2) return nums;
  if (nums.length <= 6) return `(${nums.slice(0, 2)}) ${nums.slice(2)}`;
  if (nums.length <= 10) return `(${nums.slice(0, 2)}) ${nums.slice(2, 6)}-${nums.slice(6)}`;
  return `(${nums.slice(0, 2)}) ${nums.slice(2, 7)}-${nums.slice(7)}`;
}

function cabecalhos() {
  return {
    "Content-Type": "application/json",
    Authorization: `Bearer ${localStorage.getItem("tokenAdega")}`,
  };
}

function ListaColaboradores({ versao = 0 }) {
  const [funcionarios, setFuncionarios] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [mensagem, setMensagem] = useState("");

  const [editando, setEditando] = useState(null);
  const [salvando, setSalvando] = useState(false);
  const [erroEdicao, setErroEdicao] = useState("");

  async function carregar() {
    setCarregando(true);
    try {
      const resposta = await fetch(API_FUNCIONARIOS, { headers: cabecalhos() });
      if (!resposta.ok) throw new Error();
      setFuncionarios(await resposta.json());
      setMensagem("");
    } catch {
      setMensagem("N\u00e3o foi poss\u00edvel carregar a equipe.");
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
  }, [versao]);

  function abrirEdicao(funcionario) {
    setErroEdicao("");
    setEditando({
      id: funcionario.id,
      nome: funcionario.nome || "",
      sobrenome: funcionario.sobrenome || "",
      email: funcionario.email || "",
      celular: formatarTelefone(funcionario.celular),
      permissoes: funcionario.permissoes || [],
    });
  }

  function alternarPermissao(codigo) {
    setEditando((atual) => ({
      ...atual,
      permissoes: atual.permissoes.includes(codigo)
        ? atual.permissoes.filter((p) => p !== codigo)
        : [...atual.permissoes, codigo],
    }));
  }

  async function salvarEdicao(e) {
    e.preventDefault();
    setErroEdicao("");

    if (editando.permissoes.length === 0) {
      setErroEdicao("Selecione pelo menos uma permiss\u00e3o.");
      return;
    }

    setSalvando(true);
    try {
      const resposta = await fetch(`${API_FUNCIONARIOS}/${editando.id}`, {
        method: "PUT",
        headers: cabecalhos(),
        body: JSON.stringify({
          nome: editando.nome.trim(),
          sobrenome: editando.sobrenome.trim(),
          email: editando.email.trim(),
          celular: editando.celular.replace(/\D/g, ""),
          permissoes: editando.permissoes,
        }),
      });

      if (resposta.status === 409) throw new Error("E-mail j\u00e1 cadastrado.");
      if (resposta.status === 403) throw new Error("Voc\u00ea n\u00e3o pode conceder permiss\u00f5es que n\u00e3o possui.");
      if (!resposta.ok) throw new Error("N\u00e3o foi poss\u00edvel salvar as altera\u00e7\u00f5es.");

      setEditando(null);
      setMensagem("Colaborador atualizado com sucesso.");
      carregar();
    } catch (erro) {
      setErroEdicao(erro.message || "Erro de conex\u00e3o com o servidor.");
    } finally {
      setSalvando(false);
    }
  }

  async function alternarStatus(funcionario) {
    const novoStatus = !funcionario.ativo;
    const acao = novoStatus ? "ativar" : "desativar";
    if (!window.confirm(`Deseja ${acao} ${funcionario.nome}?`)) return;

    try {
      const resposta = await fetch(`${API_FUNCIONARIOS}/${funcionario.id}/status`, {
        method: "PATCH",
        headers: cabecalhos(),
        body: JSON.stringify({ ativo: novoStatus }),
      });

      if (resposta.status === 400) {
        setMensagem("Voc\u00ea n\u00e3o pode desativar a pr\u00f3pria conta.");
        return;
      }
      if (!resposta.ok) {
        setMensagem("N\u00e3o foi poss\u00edvel alterar o status do colaborador.");
        return;
      }

      setMensagem(`Colaborador ${novoStatus ? "ativado" : "desativado"} com sucesso.`);
      carregar();
    } catch {
      setMensagem("Erro de conex\u00e3o com o servidor.");
    }
  }

  return (
    <div className="lista-colaboradores">
      <div className="lista-colaboradores-cabecalho">
        <h2>Equipe cadastrada</h2>
        <button type="button" onClick={carregar}>Atualizar</button>
      </div>

      {mensagem && <p className="lista-colaboradores-mensagem">{mensagem}</p>}

      {carregando ? (
        <p>Carregando...</p>
      ) : (
        <table className="tabela-colaboradores">
          <thead>
            <tr>
              <th>Nome</th>
              <th>E-mail</th>
              <th>Celular</th>
              <th>Permiss\u00f5es</th>
              <th>Status</th>
              <th>A\u00e7\u00f5es</th>
            </tr>
          </thead>
          <tbody>
            {funcionarios.length === 0 && (
              <tr>
                <td colSpan="6">Nenhum colaborador cadastrado.</td>
              </tr>
            )}

            {funcionarios.map((f) => (
              <tr key={f.id}>
                <td>{`${f.nome ?? ""} ${f.sobrenome ?? ""}`.trim()}</td>
                <td>{f.email}</td>
                <td>{formatarTelefone(f.celular)}</td>
                <td>{(f.permissoes || []).length}</td>
                <td>
                  <span className={`badge-colaborador ${f.ativo ? "ativo" : "inativo"}`}>
                    {f.ativo ? "Ativo" : "Inativo"}
                  </span>
                </td>
                <td>
                  <button type="button" onClick={() => abrirEdicao(f)}>Editar</button>
                  <button type="button" onClick={() => alternarStatus(f)}>
                    {f.ativo ? "Desativar" : "Ativar"}
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {editando &&
        createPortal(
          <div className="modal-fundo-colaborador">
            <form className="modal-colaborador" onSubmit={salvarEdicao}>
              <h3>Editar colaborador</h3>

              <div className="campos-colaborador">
                <label>
                  Nome
                  <input
                    required
                    value={editando.nome}
                    onChange={(e) => setEditando({ ...editando, nome: e.target.value })}
                  />
                </label>

                <label>
                  Sobrenome
                  <input
                    required
                    value={editando.sobrenome}
                    onChange={(e) => setEditando({ ...editando, sobrenome: e.target.value })}
                  />
                </label>

                <label>
                  E-mail
                  <input
                    type="email"
                    required
                    value={editando.email}
                    onChange={(e) => setEditando({ ...editando, email: e.target.value })}
                  />
                </label>

                <label>
                  Celular
                  <input
                    required
                    value={editando.celular}
                    onChange={(e) =>
                      setEditando({ ...editando, celular: formatarTelefone(e.target.value) })
                    }
                  />
                </label>
              </div>

              <fieldset className="permissoes-colaborador">
                <legend>Permiss\u00f5es</legend>
                {GRUPOS_PERMISSOES.map((grupo) => (
                  <div key={grupo.titulo} className="grupo-permissoes-colaborador">
                    <strong>{grupo.titulo}</strong>
                    {grupo.opcoes.map((opcao) => (
                      <label key={opcao.codigo} className="check-colaborador">
                        <input
                          type="checkbox"
                          checked={editando.permissoes.includes(opcao.codigo)}
                          onChange={() => alternarPermissao(opcao.codigo)}
                        />
                        <span>{opcao.rotulo}</span>
                      </label>
                    ))}
                  </div>
                ))}
              </fieldset>

              {erroEdicao && <p className="erro-colaborador" role="alert">{erroEdicao}</p>}

              <div className="acoes-colaborador">
                <button type="button" onClick={() => setEditando(null)} disabled={salvando}>
                  Cancelar
                </button>
                <button type="submit" disabled={salvando}>
                  {salvando ? "Salvando..." : "Salvar"}
                </button>
              </div>
            </form>
          </div>,
          document.body
        )}
    </div>
  );
}

export default ListaColaboradores;
