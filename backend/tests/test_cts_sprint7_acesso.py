"""Sprint 7 · CTs "A executar" das fichas SCRUM-27 (RBN01.07), SCRUM-28 (RBN01.08) e SCRUM-71 (RBN09.13).

Cada teste cita o CT e o CA da ficha (HU v2.5) que confere. Os CTs de tela são conferidos aqui só pela API: o teste
confere o que a API garante para a tela funcionar, e a parte visual fica registrada na ficha como "só pela API".
Quando o CT é só de tela (mensagem que a própria tela monta, ou um link entre páginas), o teste confere o código da
tela; se o frontend não estiver junto (backend rodando sozinho), esse teste é pulado.
"""

import re
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.main import app
from app.models import LogAuditoria, NotificacaoEmail, Usuario
from app.services import email
from tests.conftest import ALUNO, COORD, DOCENTE, SENHA, ativar
from tests.test_documentos_defesa import _confirmar, PARECER, realizada  # noqa: F401  (fixture)
from tests.test_avaliacao import defesa, depois_da_defesa  # noqa: F401  (fixtures usadas por realizada)
from tests.test_defesas_banca import banca  # noqa: F401  (fixture usada por defesa)
from tests.test_tcc import cenario  # noqa: F401  (fixture usada por banca)

LOGIN = "/api/v1/auth/login"
ESQUECI = "/api/v1/auth/esqueci-senha"
REDEFINIR = "/api/v1/auth/redefinir-senha"
VALIDAR = "/api/v1/auth/validar-token"
NOVA = "Outra#Senha9"
RAIZ = Path(__file__).resolve().parents[2]  # raiz do repositório (o frontend fica ao lado de backend/)


def _tela(caminho: str) -> str:
    arquivo = RAIZ / caminho
    if not arquivo.exists():
        pytest.skip(f"frontend não está junto do backend ({caminho})")
    return arquivo.read_text(encoding="utf-8")


def _usuario(db, endereco: str) -> Usuario:
    db.expire_all()
    return db.scalar(select(Usuario).where(Usuario.email == endereco))


def _link(anonimo, caixa, endereco: str = COORD) -> str:
    """Pede o link de recuperação e devolve o código que veio no e-mail."""
    assert anonimo.post(ESQUECI, json={"email": endereco}).status_code == 202
    return next(m["token"] for m in reversed(caixa) if m["para"] == endereco)


def _logado(endereco: str = COORD, senha: str = SENHA) -> TestClient:
    cliente = TestClient(app)
    assert cliente.post(LOGIN, json={"email": endereco, "senha": senha}).status_code == 200
    return cliente


def _ana(coord, caixa) -> tuple[dict, TestClient]:
    criada = coord.post("/api/v1/alunos", json=ALUNO).json()
    return criada, ativar(caixa, ALUNO["email"])


# ---------------------------------------------------------------- SCRUM-27 · RBN01.07 · redefinir senha


def test_ct_01_07_07_conta_inativada_recebe_a_mesma_resposta_sem_email(coord, caixa, anonimo, db):
    """CT-01.07-07 (CA-02, DS-FL10-B): conta inativada pede o link; a resposta é a mesma (202), nenhum e-mail
    sai e nada vai para o log."""
    docente = coord.post("/api/v1/docentes", json=DOCENTE).json()
    ativar(caixa, DOCENTE["email"])
    coord.patch(f"/api/v1/usuarios/{docente['id']}/inativar")
    padrao = anonimo.post(ESQUECI, json={"email": "ninguem@uea.edu.br"})
    antes = len(caixa)
    r = anonimo.post(ESQUECI, json={"email": DOCENTE["email"]})
    assert r.status_code == 202 and r.json() == padrao.json()
    assert caixa[antes:] == []
    db.expire_all()  # DS-FL10-B, passo 9: o pedido só vai para o log com a conta ativa
    assert db.scalar(select(LogAuditoria).where(LogAuditoria.acao == "pedir_recuperacao")) is None


def test_ct_01_07_08_conta_sem_ativacao_recebe_a_mesma_resposta_sem_email(coord, caixa, anonimo, db):
    """CT-01.07-08 (CA-02, DS-FL10-B): conta que ainda não foi ativada pede o link; a resposta é a mesma, nenhum
    e-mail sai e nada vai para o log."""
    coord.post("/api/v1/docentes", json=DOCENTE)
    padrao = anonimo.post(ESQUECI, json={"email": "ninguem@uea.edu.br"})
    antes = len(caixa)
    r = anonimo.post(ESQUECI, json={"email": DOCENTE["email"]})
    assert r.status_code == 202 and r.json() == padrao.json()
    assert caixa[antes:] == []
    db.expire_all()  # DS-FL10-B, passo 9: o pedido só vai para o log com a conta ativa
    assert db.scalar(select(LogAuditoria).where(LogAuditoria.acao == "pedir_recuperacao")) is None


def test_ct_01_07_09_codigo_alterado_ou_ausente_e_invalido(anonimo, caixa):
    """CT-01.07-09 (CA-04): o link com o código alterado é "Este link não é válido."; sem código, nada é
    aceito."""
    token = _link(anonimo, caixa)
    alterado = token[:-1] + ("A" if token[-1] != "A" else "B")
    v = anonimo.post(VALIDAR, json={"token": alterado, "tipo": "recuperacao"}).json()
    assert v == {"valido": False, "motivo": "invalido"}
    r = anonimo.post(REDEFINIR, json={"token": alterado, "senha": NOVA})
    assert (r.status_code, r.json()["motivo"], r.json()["detail"]) == (400, "invalido", "Este link não é válido.")
    assert anonimo.post(REDEFINIR, json={"senha": NOVA}).status_code == 400  # /redefinir-senha sem código
    assert anonimo.post(REDEFINIR, json={"token": "", "senha": NOVA}).status_code == 400


def test_ct_01_07_11_pedir_outro_link_vence_o_primeiro(anonimo, caixa):
    """CT-01.07-11 (CA-04): dois links pedidos em seguida; o primeiro expira e só o segundo abre "Nova senha"."""
    primeiro = _link(anonimo, caixa)
    segundo = _link(anonimo, caixa)
    assert anonimo.post(VALIDAR, json={"token": primeiro, "tipo": "recuperacao"}).json()["motivo"] == "expirado"
    r = anonimo.post(REDEFINIR, json={"token": primeiro, "senha": NOVA})
    assert (r.status_code, r.json()["detail"]) == (400, "Este link expirou.")
    valido = anonimo.post(VALIDAR, json={"token": segundo, "tipo": "recuperacao"}).json()
    assert valido == {"valido": True, "motivo": None}
    assert anonimo.post(REDEFINIR, json={"token": segundo, "senha": NOVA}).status_code == 200


def test_ct_01_07_12_confirmacao_diferente_e_barrada_na_tela():
    """CT-01.07-12 (CA-06), no código da tela: a API recebe só a senha; quem compara com a confirmação é a tela
    (components/definir-senha.tsx), antes de chamar a API, com a mensagem da ficha."""
    codigo = _tela("components/definir-senha.tsx")
    comparacao = codigo.index("senha !== confirmacao")
    assert "A confirmação é diferente da senha." in codigo[comparacao:comparacao + 200]
    assert comparacao < codigo.index("await api(textos.rota")  # barra antes de enviar


def test_ct_01_07_13_senha_fraca_nao_gasta_o_link(anonimo, caixa):
    """CT-01.07-13 (CA-05): "abc" é barrada com os critérios que faltam, e o mesmo link ainda funciona depois."""
    token = _link(anonimo, caixa)
    fraca = anonimo.post(REDEFINIR, json={"token": token, "senha": "abc"})
    assert fraca.status_code == 422 and fraca.json()["criterios"]
    assert anonimo.post(VALIDAR, json={"token": token, "tipo": "recuperacao"}).json()["valido"] is True
    assert anonimo.post(REDEFINIR, json={"token": token, "senha": NOVA}).status_code == 200


def test_ct_01_07_14_senha_antiga_recusada_e_nova_entra(anonimo, caixa):
    """CT-01.07-14 (CA-03): depois da troca, a senha antiga é recusada (401) e a nova entra (200)."""
    token = _link(anonimo, caixa)
    assert anonimo.post(REDEFINIR, json={"token": token, "senha": NOVA}).status_code == 200
    assert anonimo.post(LOGIN, json={"email": COORD, "senha": SENHA}).status_code == 401
    assert anonimo.post(LOGIN, json={"email": COORD, "senha": NOVA}).status_code == 200


def test_ct_01_07_15_troca_de_senha_derruba_a_sessao_do_outro_navegador(anonimo, caixa):
    """CT-01.07-15 (CA-03), só pela API: a sessão aberta em outro navegador cai e a próxima página restrita responde
    401. O redirecionamento para /entrar com "Sua sessão expirou" é da tela."""
    outro_navegador = _logado()
    assert outro_navegador.get("/api/v1/auth/me").status_code == 200
    token = _link(anonimo, caixa)
    assert anonimo.post(REDEFINIR, json={"token": token, "senha": NOVA}).status_code == 200
    r = outro_navegador.get("/api/v1/auth/me")
    assert r.status_code == 401


def test_ct_01_07_16_conta_bloqueada_e_desbloqueada_pela_troca(anonimo, caixa, db):
    """CT-01.07-16 (CA-03): conta bloqueada por 3 senhas erradas; a troca pelo link desbloqueia e o login entra."""
    for _ in range(3):
        anonimo.post(LOGIN, json={"email": COORD, "senha": "Errada@123"})
    assert _usuario(db, COORD).bloqueado_ate is not None
    assert anonimo.post(LOGIN, json={"email": COORD, "senha": SENHA}).status_code != 200  # bloqueada
    token = _link(anonimo, caixa)
    assert anonimo.post(REDEFINIR, json={"token": token, "senha": NOVA}).status_code == 200
    assert anonimo.post(LOGIN, json={"email": COORD, "senha": NOVA}).status_code == 200
    conta = _usuario(db, COORD)
    assert conta.bloqueado_ate is None and conta.tentativas_falhas == 0


def test_ct_01_07_17_links_das_telas_de_recuperacao():
    """CT-01.07-17 (CA-07), no código das telas: "Voltar para o login" e "Ir para o login" vão a /entrar, e
    "Pedir novo link" vai a /esqueci-senha."""
    esqueci = _tela("app/(publico)/esqueci-senha/page.tsx")
    definir = _tela("components/definir-senha.tsx")

    def destino(codigo: str, rotulo: str) -> str:
        m = re.search(r'<Link href="([^"]+)"[^>]*>\s*' + re.escape(rotulo) + r"\s*</Link>", codigo)
        assert m, rotulo
        return m.group(1)

    assert destino(esqueci, "Voltar para o login") == "/entrar"
    assert destino(definir, "Ir para o login") == "/entrar"
    assert destino(definir, "Pedir novo link") == "/esqueci-senha"


def test_ct_01_07_18_email_em_branco_ou_sem_arroba_nao_envia_nada(anonimo, caixa):
    """CT-01.07-18 (FL10-B): em branco, a API recusa (400); sem "@", não envia nada. O aviso do navegador vem do
    campo de e-mail obrigatório da tela (type="email", required)."""
    assert anonimo.post(ESQUECI, json={"email": ""}).status_code == 400
    r = anonimo.post(ESQUECI, json={"email": "coord.uea.edu.br"})
    assert r.status_code == 202 and caixa == []
    tela = _tela("app/(publico)/esqueci-senha/page.tsx")
    assert re.search(r'type="email"[^/]*required', tela, re.S)


def test_ct_01_07_19_email_fora_do_ar_responde_igual_e_registra_a_falha(anonimo, db, monkeypatch):
    """CT-01.07-19 (CA-01): com o serviço de e-mail fora do ar, a resposta é a mesma faixa verde (202) e o envio fica
    registrado como falha."""
    def fora_do_ar(*_, **__):
        raise ConnectionError("serviço de e-mail fora do ar")

    monkeypatch.setattr(email, "entregar", fora_do_ar)
    padrao = anonimo.post(ESQUECI, json={"email": "ninguem@uea.edu.br"})
    r = anonimo.post(ESQUECI, json={"email": COORD})
    assert r.status_code == 202 and r.json() == padrao.json()
    db.expire_all()
    envio = db.scalar(select(NotificacaoEmail).order_by(NotificacaoEmail.id.desc()))
    assert envio is not None and envio.status == "falha"


# ---------------------------------------------------------------- SCRUM-28 · RBN01.08 · editar e inativar


def test_ct_01_08_07_matricula_de_outro_aluno_e_recusada(coord, caixa):
    """CT-01.08-07 (CA-02): "Esta matrícula já está cadastrada." (409)."""
    ana = coord.post("/api/v1/alunos", json=ALUNO).json()
    coord.post("/api/v1/alunos", json={"nome": "Caio Martins", "email": "caio@uea.edu.br", "matricula": "24310001",
                                       "curso_id": 1})
    r = coord.put(f"/api/v1/usuarios/{ana['id']}", json={"matricula": "24310001"})
    assert (r.status_code, r.json()["detail"]) == (409, "Esta matrícula já está cadastrada.")
    assert coord.get(f"/api/v1/alunos/{ana['id']}").json()["matricula"] == ALUNO["matricula"]


def test_ct_01_08_08_campos_vazios_destacados_e_nada_salvo(coord, caixa, db):
    """CT-01.08-08 (CA-07): nome, e-mail e matrícula vazios dão um aviso em cada campo (400) e nada é salvo."""
    ana = coord.post("/api/v1/alunos", json=ALUNO).json()
    r = coord.put(f"/api/v1/usuarios/{ana['id']}", json={"nome": "", "email": "", "matricula": ""})
    assert r.status_code == 400 and {"nome", "email", "matricula"} <= set(r.json()["campos"])
    depois = coord.get(f"/api/v1/alunos/{ana['id']}").json()
    assert (depois["nome"], depois["email"], depois["matricula"]) == (ALUNO["nome"], ALUNO["email"],
                                                                       ALUNO["matricula"])
    assert db.scalar(select(LogAuditoria).where(LogAuditoria.acao == "editar_usuario")) is None


def test_ct_01_08_09_email_sem_arroba_e_recusado(coord, caixa):
    """CT-01.08-09 (CA-07): e-mail sem "@" é barrado no campo e-mail (400)."""
    ana = coord.post("/api/v1/alunos", json=ALUNO).json()
    r = coord.put(f"/api/v1/usuarios/{ana['id']}", json={"email": "ana.uea.edu.br"})
    assert r.status_code == 400 and "email" in r.json()["campos"]
    assert coord.get(f"/api/v1/alunos/{ana['id']}").json()["email"] == ALUNO["email"]


def test_ct_01_08_10_cancelar_nao_altera_nada(coord, caixa, db):
    """CT-01.08-10 (CA-01): na janela de edição, "Cancelar", o X e o Esc só fecham; só "Salvar alterações" envia o
    formulário, que é o único caminho até PUT /usuarios. Conferido no código da tela e, pela API, que sem a
    chamada o cadastro fica como estava e nada vai para o log."""
    form = _tela("app/(sistema)/usuarios/formulario-usuario.tsx")
    pagina = _tela("app/(sistema)/usuarios/page.tsx")
    botao = _tela("components/botao.tsx")
    assert re.search(r"onClick=\{aoFechar\}>\s*Cancelar", form)  # Cancelar só fecha
    assert re.search(r'<button\s+type="button"\s+\{\.\.\.resto\}', botao)  # e não envia o formulário
    assert "<Modal titulo={titulo} aoFechar={aoFechar}" in form  # X e Esc usam o mesmo aoFechar
    assert "<form onSubmit={salvar}" in form and 'type="submit"' in form
    assert form.index("/usuarios/${usuario.id}`") > form.index("async function salvar(")  # o PUT só sai de salvar
    assert "aoFechar={() => setFormulario(null)}" in pagina  # fechar só some com a janela
    ana = coord.post("/api/v1/alunos", json=ALUNO).json()
    depois = coord.get(f"/api/v1/alunos/{ana['id']}").json()
    campos = ("nome", "email", "matricula", "curso", "telefone", "situacao")
    assert {c: depois[c] for c in campos} == {c: ana[c] for c in campos}
    assert db.scalar(select(LogAuditoria).where(LogAuditoria.acao == "editar_usuario")) is None

def test_ct_01_08_11_salvar_sem_mudar_nada_nao_da_erro_nem_log(coord, caixa, db):
    """CT-01.08-11 (CA-01): salvar com os mesmos dados responde 200, sem erro e sem linha no log."""
    ana = coord.post("/api/v1/alunos", json=ALUNO).json()
    r = coord.put(f"/api/v1/usuarios/{ana['id']}", json={"nome": ana["nome"], "email": ana["email"],
                                                         "matricula": ana["matricula"],
                                                         "curso_id": ana["curso"]["id"]})
    assert r.status_code == 200
    assert db.scalar(select(LogAuditoria).where(LogAuditoria.acao == "editar_usuario")) is None


def test_ct_01_08_12_inativar_pela_janela(coord, caixa, db):
    """CT-01.08-12 (CA-03), só pela API: o "Inativar" da janela "Inativar cadastro" inativa o usuário e registra no
    log. A janela, com "Cancelar" e "Inativar", é conferida na tela."""
    _, _ = _ana(coord, caixa)
    ana = _usuario(db, ALUNO["email"])
    r = coord.patch(f"/api/v1/usuarios/{ana.id}/inativar")
    assert r.status_code == 200 and r.json()["situacao"] == "inativo"
    assert db.scalar(select(LogAuditoria).where(LogAuditoria.acao == "inativar_usuario",
                                                LogAuditoria.entidade_id == ana.id))


def test_ct_01_08_13_sem_ativacao_inativada_e_reativada_volta_a_aguardar(coord, caixa):
    """CT-01.08-13 (CA-04): a conta que nunca foi ativada volta a "Aguardando ativação" e aceita reenviar o link."""
    docente = coord.post("/api/v1/docentes", json=DOCENTE).json()
    assert docente["situacao"] == "aguardando_ativacao"
    assert coord.patch(f"/api/v1/usuarios/{docente['id']}/inativar").json()["situacao"] == "inativo"
    assert coord.patch(f"/api/v1/usuarios/{docente['id']}/reativar").json()["situacao"] == "aguardando_ativacao"
    assert coord.post(f"/api/v1/usuarios/{docente['id']}/reenviar-ativacao").status_code == 200


def test_ct_01_08_14_coordenacao_nao_inativa_a_propria_conta(coord, db):
    """CT-01.08-14 (CA-06): o botão "Inativar" some na própria linha; pela API, a própria conta não é inativada
    (409)."""
    eu = _usuario(db, COORD)
    r = coord.patch(f"/api/v1/usuarios/{eu.id}/inativar")
    assert (r.status_code, r.json()["detail"]) == (409, "Você não pode inativar a própria conta.")
    assert _usuario(db, COORD).ativo is True


def test_ct_01_08_15_coordenacao_nao_altera_os_proprios_perfis(coord, db):
    """CT-01.08-15 (CA-06): "Você não pode alterar os seus próprios perfis." (403); os perfis ficam como estavam."""
    eu = _usuario(db, COORD)
    antes = sorted(eu.perfis)
    r = coord.put(f"/api/v1/usuarios/{eu.id}", json={"perfis": ["coordenador", "orientador"]})
    assert (r.status_code, r.json()["detail"]) == (403, "Você não pode alterar os seus próprios perfis.")
    assert sorted(_usuario(db, COORD).perfis) == antes


def test_ct_01_08_16_docente_sem_coordenacao_nao_abre_usuarios(coord, caixa):
    """CT-01.08-16 (CA-05): docente sem coordenação recebe acesso negado (403) nas listas e na edição."""
    docente = coord.post("/api/v1/docentes", json=DOCENTE).json()
    cliente = ativar(caixa, DOCENTE["email"])
    assert cliente.get("/api/v1/docentes").status_code == 403
    assert cliente.get("/api/v1/alunos").status_code == 403
    assert cliente.put(f"/api/v1/usuarios/{docente['id']}", json={"nome": "Outro"}).status_code == 403


def test_ct_01_08_18_novo_email_entra_e_o_antigo_nao(coord, caixa, anonimo):
    """CT-01.08-18 (CA-01): a coordenação muda o e-mail; o novo entra (200) e o antigo é recusado (401)."""
    ana, _ = _ana(coord, caixa)
    assert coord.put(f"/api/v1/usuarios/{ana['id']}", json={"email": "ana.nova@uea.edu.br"}).status_code == 200
    assert anonimo.post(LOGIN, json={"email": "ana.nova@uea.edu.br", "senha": SENHA}).status_code == 200
    assert anonimo.post(LOGIN, json={"email": ALUNO["email"], "senha": SENHA}).status_code == 401


def test_ct_01_08_19_nome_novo_aparece_para_o_aluno(coord, caixa):
    """CT-01.08-19 (CA-01): o nome mudado pela coordenação aparece na tela do aluno."""
    ana, cliente = _ana(coord, caixa)
    assert coord.put(f"/api/v1/usuarios/{ana['id']}", json={"nome": "Ana Ribeiro Lima"}).status_code == 200
    assert cliente.get("/api/v1/auth/me").json()["nome"] == "Ana Ribeiro Lima"


def test_ct_01_08_20_inativar_derruba_a_sessao_aberta(coord, caixa):
    """CT-01.08-20 (CA-03), só pela API: a pessoa logada em outro navegador é inativada e a próxima tela responde
    401. O redirecionamento para /entrar?motivo=sessao com "Sua sessão expirou" é da tela."""
    ana, cliente = _ana(coord, caixa)
    assert cliente.get("/api/v1/auth/me").status_code == 200
    coord.patch(f"/api/v1/usuarios/{ana['id']}/inativar")
    r = cliente.get("/api/v1/auth/me")
    assert r.status_code == 401


def test_ct_01_08_21_busca_e_filtros_de_docentes_e_alunos(coord, caixa):
    """CT-01.08-21 (FL10): a busca e os filtros das abas Docentes e Alunos filtram pelos atributos."""
    coord.post("/api/v1/docentes", json=DOCENTE)
    coord.post("/api/v1/docentes", json={**DOCENTE, "nome": "Paula Professora", "email": "paula@uea.edu.br",
                                         "cargo": "professor", "curso_id": 3, "perfis": ["professor_disciplina"]})
    coord.post("/api/v1/alunos", json=ALUNO)
    coord.post("/api/v1/alunos", json={"nome": "Caio Martins", "email": "caio@uea.edu.br", "matricula": "24310001",
                                       "curso_id": 3})

    def nomes(rota):
        return {u["nome"] for u in coord.get(rota).json()}

    assert "Ricardo Alves" in nomes("/api/v1/docentes?busca=ricardo")
    assert "Paula Professora" not in nomes("/api/v1/docentes?busca=ricardo")
    assert nomes("/api/v1/docentes?cargo=professor") == {"Paula Professora"}
    assert "Ricardo Alves" not in nomes("/api/v1/docentes?curso=3")
    assert nomes("/api/v1/alunos?busca=24310001") == {"Caio Martins"}
    assert nomes("/api/v1/alunos?curso=1") == {"Ana Ribeiro"}
    assert nomes("/api/v1/alunos?busca=ninguem") == set()


def test_ct_01_08_22_docente_sem_nenhum_perfil_e_recusado(coord, caixa):
    """CT-01.08-22 (CA-01): desmarcar todos os perfis de acesso é recusado no campo perfis (400) e nada muda."""
    docente = coord.post("/api/v1/docentes", json=DOCENTE).json()
    r = coord.put(f"/api/v1/usuarios/{docente['id']}", json={"perfis": []})
    assert r.status_code == 400 and "perfis" in r.json()["campos"]
    assert coord.get(f"/api/v1/docentes/{docente['id']}").json()["perfis"] == DOCENTE["perfis"]


def test_ct_01_08_23_reenviar_ativacao_manda_novo_link(coord, caixa, anonimo):
    """CT-01.08-23 (RBN01.05): "Reenviar ativação" manda um novo link para o e-mail da pessoa; o link anterior deixa
    de valer e o novo ativa a conta."""
    docente = coord.post("/api/v1/docentes", json=DOCENTE).json()
    primeiro = caixa[-1]["token"]
    r = coord.post(f"/api/v1/usuarios/{docente['id']}/reenviar-ativacao")
    assert r.status_code == 200 and r.json()["situacao"] == "aguardando_ativacao"
    novo = caixa[-1]
    assert novo["para"] == DOCENTE["email"] and novo["token"] != primeiro
    assert anonimo.post(VALIDAR, json={"token": primeiro, "tipo": "ativacao"}).json()["valido"] is False
    assert anonimo.post("/api/v1/auth/ativar", json={"token": novo["token"], "senha": SENHA}).status_code == 200


# ---------------------------------------------------------------- SCRUM-71 · RBN09.13 · resultado confirmado


def test_ct_09_13_06_resultado_completo_para_a_tela_estreita(realizada):
    """CT-09.13-06 (RNF04), só pela API: o aluno consulta o resultado confirmado com o resultado, o parecer e a nota
    final que a tela em 360 px mostra. A ausência de rolagem horizontal é conferida na tela."""
    _confirmar(realizada, "APROVADO_COM_CORRECOES")
    r = realizada["aluno"].get(f"{realizada['url']}/resultado")
    assert r.status_code == 200
    res = r.json()["resultado"]
    assert res["resultado"] == "APROVADO_COM_CORRECOES" and res["parecer"] == PARECER
    assert res["nota_final"] is not None
