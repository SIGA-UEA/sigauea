"""Casos de teste das fichas SCRUM-29 (RBN01.09) e SCRUM-30 (RBN01.10) que estavam "A executar" (Sprint 7).

Documento de Histórias v2.5: CT-01.09-06 a 20 e CT-01.10-06 a 20. Aqui ficam os que dá para conferir pela API;
o ID do CT está no nome de cada teste e na docstring. Os textos que só aparecem na tela ("Alterações salvas.",
"Foto atualizada.") e o que a tela impede antes de enviar ("nada é enviado") ficam com o roteiro de tela.
"""

from sqlalchemy import select

from app.models import LogAuditoria
from tests.conftest import ALUNO, SENHA
from tests.test_perfil import JPG, PNG, WEBP, _aluno

FOTO = "/api/v1/usuarios/me/foto"
ME = "/api/v1/usuarios/me"
INVALIDA = "Escolha uma imagem JPG, PNG ou WebP."
TELEFONE_INVALIDO = "Informe o telefone com DDD, só com números (ex.: (92) 99123-4567)."


def _log_do_perfil(db, usuario_id: int) -> list[tuple[str | None, str | None, str | None]]:
    """As alterações do próprio perfil que ficaram no log (RNF03), em ordem."""
    linhas = db.scalars(
        select(LogAuditoria)
        .where(LogAuditoria.acao == "editar_meu_perfil", LogAuditoria.entidade_id == usuario_id)
        .order_by(LogAuditoria.id)
    )
    return [(x.campo, x.valor_anterior, x.valor_novo) for x in linhas]


# ---------------------------------------------------------------- RBN01.09 · foto (CA-01 e CA-03)


def test_ct_01_09_07_texto_renomeado_para_jpg_e_recusado(coord, caixa):
    """CT-01.09-07: um arquivo de texto com extensão .jpg recebe 415 e a mensagem da ficha; o formato é conferido
    pelo conteúdo, não pela extensão."""
    aluno = _aluno(coord, caixa)
    r = aluno.put(FOTO, files={"foto": ("foto.jpg", b"Isto nao e uma imagem.\n", "image/jpeg")})
    assert r.status_code == 415
    assert r.json()["detail"] == INVALIDA and r.json()["campo"] == "foto"
    assert aluno.get(ME).json()["foto_versao"] is None


def test_ct_01_09_08_arquivo_vazio_e_recusado(coord, caixa):
    """CT-01.09-08: arquivo vazio com extensão .jpg recebe 400 e "O arquivo está vazio."."""
    aluno = _aluno(coord, caixa)
    r = aluno.put(FOTO, files={"foto": ("foto.jpg", b"", "image/jpeg")})
    assert r.status_code == 400
    assert r.json()["detail"] == "O arquivo está vazio." and r.json()["campo"] == "foto"


def test_ct_01_09_09_imagem_acima_de_5_mb_e_recusada_e_mantem_a_anterior(coord, caixa):
    """CT-01.09-09 (parte da API): imagem acima de 5 MB recebe 413 com a mensagem da ficha e a foto anterior fica.
    Que a tela nem envia o arquivo é conferido no roteiro de tela."""
    aluno = _aluno(coord, caixa)
    versao = aluno.put(FOTO, files={"foto": ("f.png", PNG)}).json()["foto_versao"]
    grande = JPG + b"\x00" * (5 * 1024 * 1024)
    r = aluno.put(FOTO, files={"foto": ("grande.jpg", grande, "image/jpeg")})
    assert r.status_code == 413
    assert r.json()["detail"] == "A imagem passa de 5 MB. Escolha uma menor."
    assert aluno.get(ME).json()["foto_versao"] == versao


def test_ct_01_09_10_gif_e_recusado(coord, caixa):
    """CT-01.09-10 (parte da API): GIF não é aceito, mesmo sendo imagem: 415 e a mensagem da ficha."""
    aluno = _aluno(coord, caixa)
    gif = b"GIF89a" + b"\x00" * 32
    r = aluno.put(FOTO, files={"foto": ("animacao.gif", gif, "image/gif")})
    assert r.status_code == 415 and r.json()["detail"] == INVALIDA


def test_ct_01_09_11_trocar_foto(coord, caixa):
    """CT-01.09-11: com foto, trocar por outra imagem responde 200 e a foto servida passa a ser a nova."""
    aluno = _aluno(coord, caixa)
    primeira = aluno.put(FOTO, files={"foto": ("a.png", PNG)}).json()
    r = aluno.put(FOTO, files={"foto": ("b.webp", WEBP)})
    assert r.status_code == 200
    assert r.json()["foto_versao"] and r.json()["foto_versao"] != primeira["foto_versao"]
    servida = coord.get(f"/api/v1/usuarios/{primeira['id']}/foto")
    assert servida.headers["content-type"] == "image/webp" and servida.content == WEBP


def test_ct_01_09_12_remover_foto_volta_as_iniciais(coord, caixa):
    """CT-01.09-12: remover responde 200 sem pedir confirmação; o perfil fica sem foto (a tela volta às
    iniciais) e a foto deixa de ser servida."""
    aluno = _aluno(coord, caixa)
    eu = aluno.put(FOTO, files={"foto": ("a.jpg", JPG)}).json()
    r = aluno.delete(FOTO)
    assert r.status_code == 200 and r.json()["foto_versao"] is None
    assert coord.get(f"/api/v1/usuarios/{eu['id']}/foto").status_code == 404


def test_ct_01_09_16_coordenacao_ve_a_foto_na_lista_de_alunos(coord, caixa):
    """CT-01.09-16 (CA-06): a lista de alunos da coordenação traz a versão da foto do aluno, que a tela usa para
    mostrar a foto na linha."""
    aluno = _aluno(coord, caixa)
    versao = aluno.put(FOTO, files={"foto": ("a.png", PNG)}).json()["foto_versao"]
    linha = next(a for a in coord.get("/api/v1/alunos").json() if a["email"] == ALUNO["email"])
    assert linha["foto_versao"] == versao
    assert coord.get(f"/api/v1/usuarios/{linha['id']}/foto").status_code == 200


# ---------------------------------------------------------------- RBN01.09 · telefone (CA-01)


def test_ct_01_09_13_apagar_o_telefone(coord, caixa, db):
    """CT-01.09-13: apagar o telefone e salvar é aceito; o telefone fica vazio e a mudança vai para o log."""
    aluno = _aluno(coord, caixa)
    aluno.put(ME, json={"telefone": "92999990000"})
    r = aluno.put(ME, json={"telefone": ""})
    assert r.status_code == 200 and r.json()["telefone"] is None
    assert _log_do_perfil(db, r.json()["id"])[-1] == ("telefone", "92999990000", None)


def test_ct_01_09_18_salvar_sem_mudar_nada(coord, caixa, db):
    """CT-01.09-18: salvar sem mudar nada responde 200 (a tela mostra "Alterações salvas.") e não grava log."""
    aluno = _aluno(coord, caixa)
    aluno.put(ME, json={"telefone": "92999990000"})
    eu = aluno.get(ME).json()
    antes = _log_do_perfil(db, eu["id"])
    r = aluno.put(ME, json={"telefone": "92999990000"})
    assert r.status_code == 200 and r.json()["telefone"] == "92999990000"
    assert _log_do_perfil(db, eu["id"]) == antes


def test_ct_01_09_19_telefone_com_letras_ou_curto_e_recusado(coord, caixa):
    """CT-01.09-19: a ficha (v2.5) ainda diz "aceita, sem validar o formato (aviso ao grupo)", mas o aviso foi
    atendido em 25/10/2026 (fix(RBN01.09), 96cc8e8): letras ou número curto recebem 400 com a mensagem no campo e
    o telefone anterior fica. Com DDD, em qualquer formatação, é aceito. Ajuste da ficha registrado nas
    divergências."""
    aluno = _aluno(coord, caixa)
    aluno.put(ME, json={"telefone": "92999990000"})
    for telefone in ("abc", "123"):
        r = aluno.put(ME, json={"telefone": telefone})
        assert r.status_code == 400
        assert r.json()["campos"] == {"telefone": TELEFONE_INVALIDO}
    assert aluno.get(ME).json()["telefone"] == "92999990000"
    assert aluno.put(ME, json={"telefone": "(92) 99123-4567"}).status_code == 200


# ---------------------------------------------------------------- RBN01.09 · acesso e senha


def test_ct_01_09_17_sem_login_o_perfil_nao_abre(anonimo):
    """CT-01.09-17 (parte da API, RN07): sem login, o perfil responde 401 e nada pode ser alterado. O
    redirecionamento de /perfil para /entrar é conferido no roteiro de tela."""
    assert anonimo.get(ME).status_code == 401
    assert anonimo.put(ME, json={"telefone": "92999990000"}).status_code == 401
    assert anonimo.put(FOTO, files={"foto": ("a.png", PNG)}).status_code == 401


def test_ct_01_09_20_senha_atual_errada(coord, caixa, anonimo, db):
    """CT-01.09-20 (RBN01.04): senha atual errada recebe 400 com "Senha atual incorreta." no campo; a senha não
    muda e a tentativa fica no log."""
    aluno = _aluno(coord, caixa)
    eu = aluno.get(ME).json()
    r = aluno.post(f"{ME}/senha", json={"senha_atual": "Errada@2026", "nova_senha": "Nova@Senha9"})
    assert r.status_code == 400
    assert r.json()["campos"] == {"senha_atual": "Senha atual incorreta."}
    assert anonimo.post("/api/v1/auth/login", json={"email": ALUNO["email"], "senha": SENHA}).status_code == 200
    falhas = db.scalars(select(LogAuditoria).where(LogAuditoria.acao == "trocar_senha_falha",
                                                   LogAuditoria.entidade_id == eu["id"])).all()
    assert len(falhas) == 1
