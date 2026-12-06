import { useState } from 'react';
import { Camera } from 'lucide-react';
import { usuarioLogado } from '../utils/sessao';
import './Perfil.css';

// Nome e cargo do usuário logado (mesma fonte do Header). Sem cargo real, o campo "Função" não aparece.
function PerfilPage({ avatarSrc }) {
  const [{ cargo }] = useState(usuarioLogado);
  const [nome, setNome] = useState(() => usuarioLogado().nome);
  const [avatar, setAvatar] = useState(avatarSrc || '');
  const [senhaAtual, setSenhaAtual] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [confirmarSenha, setConfirmarSenha] = useState('');

  const handleAvatarChange = (e) => {
    const file = e.target.files[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (ev) => setAvatar(ev.target.result);
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    alert('Perfil atualizado! (mock)');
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
          <img className="perfil-avatar-imagem" src={avatar} alt="Avatar" />
          <label className="btn-secundario btn-pequeno perfil-avatar-trocar">
            <Camera size={15} aria-hidden="true" />
            Trocar foto
            <input className="somente-leitor" type="file" accept="image/*" onChange={handleAvatarChange} />
          </label>
        </div>

        <div className="perfil-secoes">
          <fieldset className="perfil-secao">
            <legend>Dados</legend>
            <label className="campo">
              Nome
              <input type="text" value={nome} onChange={e => setNome(e.target.value)} />
            </label>
            {cargo && (
              <label className="campo">
                Função
                <input type="text" value={cargo} disabled />
              </label>
            )}
          </fieldset>

          <fieldset className="perfil-secao">
            <legend>Alterar senha</legend>
            <div className="grade-campos">
              <label className="campo">
                Senha atual
                <input type="password" placeholder="Senha atual" value={senhaAtual} onChange={e => setSenhaAtual(e.target.value)} />
              </label>
              <label className="campo">
                Nova senha
                <input type="password" placeholder="Nova senha" value={novaSenha} onChange={e => setNovaSenha(e.target.value)} />
              </label>
              <label className="campo campo-inteiro">
                Confirmar nova senha
                <input type="password" placeholder="Confirmar nova senha" value={confirmarSenha} onChange={e => setConfirmarSenha(e.target.value)} />
              </label>
            </div>
          </fieldset>

          <div className="perfil-acoes">
            <button type="submit" className="btn-primario">Salvar alterações</button>
          </div>
        </div>
      </form>
    </section>
  );
}

export default PerfilPage;
