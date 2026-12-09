import { useEffect, useState } from "react";
import "../paginas/Colaboradores.css";
import api from "../services/api";
import PermissoesCheckboxes from "../componentes/PermissoesCheckboxes";
import ListaColaboradores from "../componentes/ListaColaboradores";
import { TODAS_PERMISSOES, temPermissao } from "../utils/permissoes";

function EmployeesPage() {

  const [animandoSaidaErro, setAnimandoSaidaErro] = useState(false);
  const [animandoSaidaSucesso, setAnimandoSaidaSucesso] = useState(false);

  const [mostrarSucesso, setMostrarSucesso] = useState(false);
  const [erroForm, setErroForm] = useState("");
  // Validação do formulário: mensagem junto do botão Salvar e campos destacados até serem corrigidos.
  const [erroValidacao, setErroValidacao] = useState("");
  const [camposComErro, setCamposComErro] = useState([]);

  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [senha, setSenha] = useState("");

  const [permissoes, setPermissoes] = useState([]);
  const [enviando, setEnviando] = useState(false);

  const [email, setEmail] = useState("");
  const [erroEmail, setErroEmail] = useState("");

  // Perfis são só atalhos: marcam as permissões; o acesso real é o das permissões salvas.
  const [perfis, setPerfis] = useState([]);
  const [versaoLista, setVersaoLista] = useState(0);
  const podeCadastrar = temPermissao("usuarios_criar");

  useEffect(() => {
    let ativo = true;
    if (!podeCadastrar || !temPermissao("usuarios_ver")) return undefined;
    api
      .get("/funcionarios/perfis", {
        headers: { Authorization: `Bearer ${localStorage.getItem("tokenAdega")}` },
      })
      .then((resposta) => {
        if (ativo) setPerfis(resposta.data);
      })
      .catch(() => {
        // Sem os atalhos o cadastro continua funcionando com a seleção manual.
      });
    return () => {
      ativo = false;
    };
  }, [podeCadastrar]);

  const selecionarTudo = () => {
    const concediveis = TODAS_PERMISSOES.filter((codigo) => temPermissao(codigo));
    if (permissoes.length === concediveis.length) setPermissoes([]);
    else setPermissoes(concediveis);
  };

  const handlePerfil = (e) => {
    const perfil = perfis.find((p) => p.codigo === e.target.value);
    if (!perfil) return setPermissoes([]);
    // Só marca o que quem cadastra pode conceder.
    setPermissoes(perfil.permissoes.filter((codigo) => temPermissao(codigo)));
  };

  const handleCpf = (e) => {
    let v = e.target.value.replace(/\D/g, '').slice(0, 11);
    v = v.replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d)/, '$1.$2')
      .replace(/(\d{3})(\d{1,2})$/, '$1-$2');
    e.target.value = v;
  };

  const handleEmail = (e) => {
    const valor = e.target.value;
    setEmail(valor);
    const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    setErroEmail(!regex.test(valor) ? "E-mail inválido" : "");
  };

  const handleTel = (e) => {
    let nums = e.target.value.replace(/\D/g, '').slice(0, 11);
    let v = '';

    if (nums.length <= 2) v = nums;
    else if (nums.length <= 6) v = `(${nums.slice(0, 2)}) ${nums.slice(2)}`;
    else if (nums.length <= 10) v = `(${nums.slice(0, 2)}) ${nums.slice(2, 6)}-${nums.slice(6)}`;
    else v = `(${nums.slice(0, 2)}) ${nums.slice(2, 7)}-${nums.slice(7)}`;

    e.target.value = v;
  };

  const handleSenha = (e) => setSenha(e.target.value);

  const requisitosSenha = {
    tamanho: senha.length >= 8,
    maiuscula: /[A-Z]/.test(senha),
    numero: /\d/.test(senha),
    especial: /[!@#$%^&*(),.?":{}|<>]/.test(senha)
  };

  const ROTULOS_CAMPOS = {
    nome: "Nome",
    sobrenome: "Sobrenome",
    cpf: "CPF",
    email: "E-mail",
    celular: "Telefone",
    senha: "Senha",
  };

  const comErro = (campo) => camposComErro.includes(campo);
  const propsErro = (campo) => ({
    "aria-invalid": comErro(campo) ? "true" : undefined,
    "aria-describedby": comErro(campo) ? "colab-erro-validacao" : undefined,
  });

  // Ao corrigir um campo, ele sai do destaque; sem campos pendentes, a mensagem some.
  const corrigido = (campo) => (e) => {
    if (!comErro(campo) || !String(e.target.value).trim()) return;
    const restantes = camposComErro.filter((c) => c !== campo);
    setCamposComErro(restantes);
    if (restantes.length === 0) setErroValidacao("");
  };

  const invalidar = (campos, mensagem) => {
    setCamposComErro(campos);
    setErroValidacao(mensagem);
    requestAnimationFrame(() => document.querySelector('.card [aria-invalid="true"]')?.focus());
  };

  const mostrarErro = (mensagem) => {
    setErroForm(mensagem);

    setTimeout(() => {
      setAnimandoSaidaErro(true);

      setTimeout(() => {
        setErroForm("");
        setAnimandoSaidaErro(false);
      }, 1000);
    }, 3000);
  }

  const handleSubmit = async (e) => {
    e.preventDefault();

    setErroForm("");
    setErroValidacao("");
    setCamposComErro([]);

    const form = e.target;
    const dados = new FormData(form);
    const nome = dados.get("nome").trim();
    const sobrenome = dados.get("sobrenome").trim();
    const cpf = dados.get("cpf");
    const telefone = dados.get("celular");

    const valores = { nome, sobrenome, cpf, email: email.trim(), celular: telefone, senha };
    const faltando = Object.keys(ROTULOS_CAMPOS).filter((campo) => !String(valores[campo] ?? "").trim());
    if (faltando.length > 0) {
      invalidar(faltando, `Preencha todos os campos obrigatórios: ${faltando.map((c) => ROTULOS_CAMPOS[c]).join(", ")}.`);
      return;
    }

    if (erroEmail) {
      invalidar(["email"], "Corrija o e-mail antes de continuar.");
      return;
    }

    const senhaValida =
      requisitosSenha.tamanho &&
      requisitosSenha.maiuscula &&
      requisitosSenha.numero &&
      requisitosSenha.especial;

    if (!senhaValida) {
      invalidar(["senha"], "A senha não atende aos requisitos.");
      return;
    }

    if (permissoes.length === 0) {
      invalidar(["permissoes"], "Selecione pelo menos uma permissão.");
      return;
    }

    setEnviando(true);

    try {
      await api.post(
        "/funcionarios",
        {
          nome,
          sobrenome,
          cpf,
          email: email.trim(),
          celular: telefone,
          senha,
          permissoes,
        },
        {
          headers: {
            Authorization: `Bearer ${localStorage.getItem("tokenAdega")}`,
          },
        }
      );
    } catch (erro) {
      const resposta = erro.response;

      if (!resposta) {
        mostrarErro("Erro de conexão com o servidor");
        return;
      }

      let mensagem = "Não foi possível cadastrar o usuário";
      if (resposta.status === 401) mensagem = "Sessão expirada, faça login novamente";
      else if (resposta.status === 403 && !String(resposta.headers["content-type"] ?? "").includes("json")) {
        mensagem = "Você não tem permissão para cadastrar usuários";
      } else {
        const corpo = resposta.data;
        if (corpo?.message) mensagem = corpo.message;
      }
      mostrarErro(mensagem);
      return;
    } finally {
      setEnviando(false);
    }

    form.reset();
    setEmail("");
    setSenha("");
    setPermissoes([]);
    setVersaoLista((n) => n + 1);

    setMostrarSucesso(true);

    setTimeout(() => {
      setAnimandoSaidaSucesso(true);

      setTimeout(() => {
        setMostrarSucesso(false);
        setAnimandoSaidaSucesso(false);
      }, 1000);
    }, 3000);

    setErroForm("");
  };

  return (
    <section className="wrap">

      <div className="head">
        <div className="title">
          <h1>{podeCadastrar ? "Cadastrar Novo Usuário" : "Colaboradores"}</h1>
          <p>{podeCadastrar ? "Crie o acesso de seu colaborador" : "Consulte a equipe e seus acessos"}</p>
        </div>
      </div>

      {erroForm && (
        <div className={`alert-erro ${animandoSaidaErro ? "fade-out" : ""}`}>
          {erroForm}
        </div>
      )}

      {mostrarSucesso && (
        <div className={`alert-sucesso ${animandoSaidaSucesso ? "fade-out" : ""}`}>
          ✔ Usuário cadastrado com sucesso!
        </div>
      )}


      {podeCadastrar && (
      <form className="card" onSubmit={handleSubmit}>
        <div className="grid">


          {/* COLUNA 1 */}
          <div className="col">
            <p className="section-title">Dados do Usuário</p>

            <div className="row">
              <div>
                <label htmlFor="colab-nome">Nome</label>
                <input id="colab-nome" name="nome" placeholder="Ex: João" onChange={corrigido("nome")} {...propsErro("nome")} />
              </div>
              <div>
                <label htmlFor="colab-sobrenome">Sobrenome</label>
                <input id="colab-sobrenome" name="sobrenome" placeholder="Ex: Souza" onChange={corrigido("sobrenome")} {...propsErro("sobrenome")} />
              </div>
            </div>

            <div className="row">
              <div>
                <label htmlFor="colab-cpf">CPF</label>
                <input id="colab-cpf" name="cpf" placeholder="000.000.000-00" onChange={(e) => { handleCpf(e); corrigido("cpf")(e); }} {...propsErro("cpf")} />
                <div className="hint">Somente Números</div>
              </div>

              <div>
                <label htmlFor="colab-email">E-mail</label>
                <input id="colab-email" value={email} onChange={(e) => { handleEmail(e); corrigido("email")(e); }} {...propsErro("email")} />
                {erroEmail && <div className="hint erro-email">{erroEmail}</div>}
              </div>
            </div>

            <div className="row">
              <div>
                <label htmlFor="colab-celular">Telefone</label>
                <input id="colab-celular" name="celular" onChange={(e) => { handleTel(e); corrigido("celular")(e); }} {...propsErro("celular")} />
                <div className="hint">Somente Números</div>
              </div>

              <div className="pwd">
                <label htmlFor="colab-senha">Senha</label>

                <div className="input-wrapper">
                  <input
                    id="colab-senha"
                    type={mostrarSenha ? "text" : "password"}
                    value={senha}
                    onChange={(e) => { handleSenha(e); corrigido("senha")(e); }}
                    {...propsErro("senha")}
                  />

                  <button
                    type="button"
                    className="toggle-senha"
                    onClick={() => setMostrarSenha(!mostrarSenha)}
                  >
                    {mostrarSenha ? "Ocultar" : "Mostrar"}
                  </button>
                </div>

                {senha && (
                  <ul className="requisitos">
                    <li className={requisitosSenha.tamanho ? "ok" : "erro"}>✔ Mínimo de 8 caracteres</li>
                    <li className={requisitosSenha.maiuscula ? "ok" : "erro"}>✔ Letra maiúscula</li>
                    <li className={requisitosSenha.numero ? "ok" : "erro"}>✔ Um número</li>
                    <li className={requisitosSenha.especial ? "ok" : "erro"}>✔ Caractere especial</li>
                  </ul>
                )}
              </div>
            </div>

            <div className="row one">
              <div>
                <label>Turno</label>
                <select>
                  <option>Selecione</option>
                  <option>Manhã</option>
                  <option>Tarde</option>
                  <option>Noite</option>
                </select>
              </div>
            </div>
          </div>

          {/* COLUNA 2 */}
          <div className={`col${comErro("permissoes") ? " col-com-erro" : ""}`}>
            <p className="section-title">Permissões de Ações</p>

            <div className="perm-top">
              <div className="pill">
                <label>Perfil Rápido</label>
                <select className="quick" onChange={handlePerfil}>
                  <option value="">Selecione</option>
                  {perfis.map((perfil) => (
                    <option key={perfil.codigo} value={perfil.codigo}>{perfil.nome}</option>
                  ))}
                </select>
              </div>

              <button type="button" className="btn-link" onClick={selecionarTudo}>
                {permissoes.length === TODAS_PERMISSOES.filter((codigo) => temPermissao(codigo)).length ? "Desmarcar Tudo" : "Selecionar Tudo"}
              </button>
            </div>

            <PermissoesCheckboxes
              selecionadas={permissoes}
              onAlterar={(novas) => {
                setPermissoes(novas);
                if (novas.length > 0 && comErro("permissoes")) {
                  setCamposComErro([]);
                  setErroValidacao("");
                }
              }}
            />
          </div>

        </div>

        <div className="foot">
          <div className="hint">Dados sensíveis protegidos</div>

          <div className="actions">
            {erroValidacao && (
              <p id="colab-erro-validacao" className="erro-validacao" role="alert">{erroValidacao}</p>
            )}
            <button type="button" className="btn">Cancelar</button>
            <button type="submit" className="btn primary" disabled={enviando}>Salvar usuário</button>
          </div>
        </div>

      </form>
      )}

      {temPermissao("usuarios_ver") && <ListaColaboradores versao={versaoLista} />}
    </section>
  );
}

export default EmployeesPage;