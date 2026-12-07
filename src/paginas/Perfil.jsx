import { useState } from 'react';
import api, { textoDoErro } from '../services/api';
import { usuarioLogado } from '../utils/sessao';
import './Perfil.css';

// Nome do usuário logado (mesma fonte do Header), só leitura: nome e foto não são gravados.
// Não há campo "Função": o banco não tem cargo. O que é gravado aqui é só a troca de senha.
function mensagemDoErro(erro) {
  const data = erro?.response?.data;
  if (data && typeof data === 'object') {
    return data.message ?? data.mensagem ?? data.erro ?? textoDoErro(data);
  }
  return textoDoErro(data);
}

function PerfilPage({ avatarSrc }) {
  const [nome] = useState(() => usuarioLogado().nome);
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState('');
  const [sucesso, setSucesso] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (salvando) return;
    setErro('');
    setSucesso('');

    if (!senhaAtual || !novaSenha || !confirmarSenha) {
      setErro('Preencha a senha atual, a nova senha e a confirmação.');
      return;
    }
    if (novaSenha !== confirmarSenha) {
      setErro('A nova senha e a confirmação não conferem.');
      return;
    }
    if (novaSenha === senhaAtual) {
      setErro('A nova senha deve ser diferente da atual.');
      return;
    }

    try {
      setSalvando(true);
      const token = localStorage.getItem('tokenAdega');
      await api.patch('/funcionarios/me/senha', { senhaAtual, novaSenha }, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setSenhaAtual('');
      setNovaSenha('');
      setConfirmarSenha('');
      setSucesso('Senha alterada com sucesso.');
    } catch (falha) {
      // Sem logar o erro inteiro: a configuração da requisição contém as senhas.
      const status = falha?.response?.status;
      const detalhe = mensagemDoErro(falha);
      setErro(
        status === 400 && detalhe
          ? detalhe
          : status === 403
            ? detalhe || 'Você não tem permissão para alterar a senha.'
            : 'Não foi possível alterar a senha. Tente novamente.'
      );
    } finally {
      setSalvando(false);
    }
  };

  return (
    <section className="pagina perfil-pagina">
      <header className="cabecalho-pagina">
        <div>
          <h1>Meu Perfil</h1>
        </div>
      </header>

      <form className="cartao perfil" onSubmit={handleSubmit}>
        <div className="perfil-avatar">
          <img className="perfil-avatar-imagem" src={avatarSrc || ''} alt="Avatar" />
        </div>

        <div className="perfil-secoes">
          <fieldset className="perfil-secao">
            <legend>Dados</legend>
            <label className="campo">
              Nome
              <input type="text" value={nome} readOnly />
            </label>
          </fieldset>

          <fieldset className="perfil-secao">
            <legend>Alterar senha</legend>
            <div className="grade-campos">
              <label className="campo">
                Senha atual
                <input type="password" autoComplete="current-password" placeholder="Senha atual" value={senhaAtual} onChange={e => setSenhaAtual(e.target.value)} />
              </label>
              <label className="campo">
                Nova senha
                <input type="password" autoComplete="new-password" placeholder="Nova senha" value={novaSenha} onChange={e => setNovaSenha(e.target.value)} />
              </label>
              <label className="campo campo-inteiro">
                Confirmar nova senha
                <input type="password" autoComplete="new-password" placeholder="Confirmar nova senha" value={confirmarSenha} onChange={e => setConfirmarSenha(e.target.value)} />
              </label>
            </div>
          </fieldset>

          {erro && <p className="aviso aviso-perigo" role="alert">{erro}</p>}
          {sucesso && <p className="aviso aviso-sucesso" role="status">{sucesso}</p>}

          <div className="perfil-acoes">
            <button type="submit" className="btn-primario" disabled={salvando}>
              {salvando ? 'Salvando...' : 'Alterar senha'}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}

export default PerfilPage;
