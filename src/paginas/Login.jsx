import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Mail, Lock, Eye, EyeOff } from "lucide-react";
import logo from "../assets/logo.png";
import "./Login.css";
import api from "../services/api";
import { tokenValido } from "../utils/sessao";

function LoginPage({ onLogin }) {
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [erroMensagem, setErroMensagem] = useState("");


  async function handleLogin(event) {
    event.preventDefault();
    setErroMensagem("");

    try {
      const { data: dados } = await api.post(
        "/funcionarios/login",
        {
          email: email.trim(),
          senhaCripto: senha,
        }
      );

      const respostaValida =
        typeof dados?.token === "string" &&
        tokenValido(dados.token) &&
        Number.isInteger(dados.id) &&
        dados.id > 0 &&
        typeof dados.nome === "string" &&
        Array.isArray(dados.permissoes) &&
        dados.permissoes.every(
          (permissao) => typeof permissao === "string"
        );

      if (!respostaValida) {
        throw new Error(
          "O servidor retornou dados de acesso incompletos."
        );
      }

      localStorage.setItem("tokenAdega", dados.token);
      localStorage.setItem(
        "idFuncionario",
        String(dados.id)
      );
      localStorage.setItem("nomeUsuario", dados.nome);
      localStorage.setItem(
        "cargoUsuario",
        dados.cargo || "Colaborador"
      );
      localStorage.setItem(
        "permissoesUsuario",
        JSON.stringify(dados.permissoes)
      );

      onLogin();
      navigate("/dashboard", { replace: true });
    } catch (erro) {
      if (erro.response?.status === 401) {
        setErroMensagem("E-mail ou senha incorretos.");
      } else if (erro.response?.status === 403) {
        setErroMensagem(
          "O servidor recusou o acesso. Consulte o responsável pelo sistema."
        );
      } else if (erro.response) {
        setErroMensagem(
          "O servidor não conseguiu concluir o login."
        );
      } else if (erro.request) {
        setErroMensagem(
          "Não foi possível obter resposta do servidor. Verifique o endereço do backend e se ele está disponível."
        );
      } else {
        setErroMensagem(
          erro.message || "Não foi possível entrar."
        );
      }
    }
  }

  return (
    <div className="login-container">
      <div className="bg-glow" />

      <div className="login-card">
        <img
          src={logo}
          alt="Adega Underground"
          className="card-logo"
        />

        <div className="branding-section">
          <h1>
            Adega <span>Underground</span>
          </h1>

          <p>
            Controle total da sua adega, simples e eficiente.
          </p>
        </div>

        <div className="form-section">
          <div className="top-line-glow" />

          <h2>Entrar</h2>

          <form onSubmit={handleLogin}>
            <div className="input-group">
              <label htmlFor="login-email">
                E-mail
              </label>

              <div className="relative-input">
                <Mail
                  className="input-icon"
                  size={20}
                  aria-hidden="true"
                />

                <input
                  id="login-email"
                  type="email"
                  placeholder="seu@email.com"
                  autoComplete="username"
                  required
                  value={email}
                  onChange={(event) =>
                    setEmail(event.target.value)
                  }
                />
              </div>
            </div>

            <div className="input-group">
              <label htmlFor="login-senha">
                Senha
              </label>

              <div className="relative-input">
                <Lock
                  className="input-icon"
                  size={20}
                  aria-hidden="true"
                />

                <input
                  id="login-senha"
                  type={mostrarSenha ? "text" : "password"}
                  placeholder="*******"
                  autoComplete="current-password"
                  required
                  value={senha}
                  onChange={(event) =>
                    setSenha(event.target.value)
                  }
                />

                <button
                  type="button"
                  className="eye-button"
                  aria-label={
                    mostrarSenha
                      ? "Ocultar senha"
                      : "Mostrar senha"
                  }
                  aria-pressed={mostrarSenha}
                  onClick={() =>
                    setMostrarSenha((visivel) => !visivel)
                  }
                >
                  {mostrarSenha ? (
                    <EyeOff size={20} />
                  ) : (
                    <Eye size={20} />
                  )}
                </button>
              </div>
            </div>

            {erroMensagem && (
              <p
                role="alert"
                style={{
                  color: "#f87171",
                  fontWeight: "bold",
                  fontSize: "14px",
                  marginTop: "10px",
                }}
              >
                {erroMensagem}
              </p>
            )}

            <button
              type="submit"
              className="btn-submit"
            >
              Entrar
            </button>
                    </form>
        </div>
      </div>
    </div>
  );
}

export default LoginPage;