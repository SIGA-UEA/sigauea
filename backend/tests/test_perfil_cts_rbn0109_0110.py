"""Casos de teste das fichas SCRUM-29 (RBN01.09) e SCRUM-30 (RBN01.10) que estavam "A executar" (Sprint 7).

Documento de Histórias v2.5: CT-01.09-06 a 20 e CT-01.10-06 a 20. Aqui ficam os que dá para conferir pela API;
o ID do CT está no nome de cada teste e na docstring. Os textos que só aparecem na tela ("Alterações salvas.",
"Foto atualizada.") e o que a tela impede antes de enviar ("nada é enviado") ficam com o roteiro de tela.
"""

from sqlalchemy import select

from app.models import LogAuditoria
from tests.conftest import ALUNO, DOCENTE, SENHA, ativar
from tests.test_defesas_banca import banca  # noqa: F401  (fixture: cenário com aluna, Olga, Otto e a área)
from tests.test_perfil import JPG, PNG, WEBP, _aluno
from tests.test_tcc import cenario  # noqa: F401  (fixture usada por banca)

FOTO = "/api/v1/usuarios/me/foto"
ME = "/api/v1/usuarios/me"
INVALIDA = "Escolha uma imagem JPG, PNG ou WebP."
SEM_AREAS = "Seu perfil não escolhe áreas de interesse."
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


# ---------------------------------------------------------------- RBN01.10 · docentes e membro da banca


def _docente(coord, caixa, **extra):
    """Ricardo (orientador de EC, do conftest) com a conta ativada; `extra` muda o cadastro."""
    coord.post("/api/v1/docentes", json={**DOCENTE, **extra})
    return ativar(caixa, extra.get("email", DOCENTE["email"]))


def _area(coord, nome: str) -> int:
    return next(a["id"] for a in coord.get("/api/v1/areas").json() if a["nome"] == nome)


def test_ct_01_10_06_area_marcada_no_proprio_perfil_leva_a_proposta_por_area(banca):
    """CT-01.10-06 (CA-02, RN25): o Otto marca a área em "Meu perfil" e passa a ver a proposta direcionada a ela.
    O teste das ideias (CT-02.01-04) parte de um vínculo já cadastrado; aqui o vínculo nasce no perfil."""
    corpo = {"titulo": "Detecção de fake news com grafos", "descricao": "Usar redes de propagação para detectar.",
             "area_id": banca["area"]["id"], "destino": "AREA", "professores_ids": []}
    pid = banca["aluno"].post("/api/v1/ideias", json=corpo).json()["id"]
    assert pid not in [p["id"] for p in banca["otto"].get("/api/v1/ideias").json()]

    r = banca["otto"].put(ME, json={"areas": [banca["area"]["id"]]})
    assert r.status_code == 200 and [a["id"] for a in r.json()["areas"]] == [banca["area"]["id"]]
    assert pid in [p["id"] for p in banca["otto"].get("/api/v1/ideias").json()]
    assert banca["otto"].get(f"/api/v1/ideias/{pid}").status_code == 200


def test_ct_01_10_07_coordenador_sem_outro_perfil_nao_tem_curso_nem_areas(coord, caixa):
    """CT-01.10-07 (CA-06): o coordenador só com esse perfil não tem curso (a tela mostra "Todos os cursos do
    núcleo"), não troca o curso e não escolhe áreas; o telefone ele altera. (O coordenador do conftest também é
    professor da disciplina, por isso o teste cadastra outro.)"""
    carla = _docente(coord, caixa, nome="Carla Coordenadora", email="carla@uea.edu.br", cargo="coordenador",
                     curso_id=None, perfis=["coordenador"])
    eu = carla.get(ME).json()
    assert eu["perfis"] == ["coordenador"] and eu["curso"] is None
    r = carla.put(ME, json={"curso_id": 1})
    assert r.status_code == 403 and r.json()["detail"] == "Para o coordenador o curso não se aplica."
    r = carla.put(ME, json={"areas": [_area(coord, "IA")]})
    assert r.status_code == 403 and r.json()["detail"] == SEM_AREAS
    assert carla.put(ME, json={"telefone": "92999990000"}).status_code == 200


def test_ct_01_10_08_coordenador_e_orientador_tem_areas_e_nao_tem_curso(coord, caixa):
    """CT-01.10-08 (CA-02, CA-06): coordenador que também orienta escolhe áreas, mas o curso continua sem
    seletor."""
    carla = _docente(coord, caixa, nome="Carla Coordenadora", email="carla@uea.edu.br", cargo="coordenador",
                     curso_id=None, perfis=["coordenador", "orientador"])
    ia = _area(coord, "IA")
    r = carla.put(ME, json={"areas": [ia]})
    assert r.status_code == 200 and [a["id"] for a in r.json()["areas"]] == [ia]
    assert r.json()["curso"] is None
    assert carla.put(ME, json={"curso_id": 1}).status_code == 403


def test_ct_01_10_10_desmarcar_todas_as_areas(coord, caixa, db):
    """CT-01.10-10 (CA-02): o orientador desmarca todas as áreas e salva; é aceito, sem aviso, e vai para o
    log."""
    ricardo = _docente(coord, caixa)
    ricardo.put(ME, json={"areas": [_area(coord, "IA")]})
    r = ricardo.put(ME, json={"areas": []})
    assert r.status_code == 200 and r.json()["areas"] == []
    assert _log_do_perfil(db, r.json()["id"])[-1] == ("areas", "IA", None)


def test_ct_01_10_11_salvar_sem_mudar_nada(coord, caixa, db):
    """CT-01.10-11 (CA-01): salvar sem mudar nada responde 200 e não grava log."""
    ricardo = _docente(coord, caixa)
    eu = ricardo.get(ME).json()
    antes = _log_do_perfil(db, eu["id"])
    r = ricardo.put(ME, json={"curso_id": eu["curso"]["id"], "areas": []})
    assert r.status_code == 200
    assert _log_do_perfil(db, eu["id"]) == antes


def test_ct_01_10_12_apagar_o_telefone(coord, caixa, db):
    """CT-01.10-12 (CA-01): o orientador apaga o telefone e salva; é aceito e vai para o log."""
    ricardo = _docente(coord, caixa, telefone="92999990000")
    r = ricardo.put(ME, json={"telefone": ""})
    assert r.status_code == 200 and r.json()["telefone"] is None
    assert _log_do_perfil(db, r.json()["id"])[-1] == ("telefone", "92999990000", None)


def test_ct_01_10_13_telefone_com_letras_ou_curto_e_recusado(coord, caixa):
    """CT-01.10-13: como no CT-01.09-19, a ficha (v2.5) diz "aceito, sem validar o formato", mas o código recusa
    desde 25/10/2026 (96cc8e8): 400 com a mensagem no campo. Ajuste da ficha registrado nas divergências."""
    ricardo = _docente(coord, caixa)
    for telefone in ("abc", "123"):
        r = ricardo.put(ME, json={"telefone": telefone})
        assert r.status_code == 400 and r.json()["campos"] == {"telefone": TELEFONE_INVALIDO}
    assert ricardo.get(ME).json()["telefone"] is None


def test_ct_01_10_14_docente_troca_e_remove_a_foto(coord, caixa):
    """CT-01.10-14 (CA-01): as mesmas rotas e respostas do aluno (CT-01.09-11 e 12)."""
    ricardo = _docente(coord, caixa)
    primeira = ricardo.put(FOTO, files={"foto": ("a.png", PNG)}).json()
    r = ricardo.put(FOTO, files={"foto": ("b.jpg", JPG)})
    assert r.status_code == 200 and r.json()["foto_versao"] != primeira["foto_versao"]
    r = ricardo.delete(FOTO)
    assert r.status_code == 200 and r.json()["foto_versao"] is None


def test_ct_01_10_15_docente_txt_e_imagem_grande_sao_recusados(coord, caixa):
    """CT-01.10-15 (CA-01): .txt e imagem acima de 5 MB recebem as mesmas mensagens do aluno (CT-01.09-03 e
    09)."""
    ricardo = _docente(coord, caixa)
    r = ricardo.put(FOTO, files={"foto": ("notas.txt", b"texto", "text/plain")})
    assert r.status_code == 415 and r.json()["detail"] == INVALIDA
    r = ricardo.put(FOTO, files={"foto": ("grande.jpg", JPG + b"\x00" * (5 * 1024 * 1024), "image/jpeg")})
    assert r.status_code == 413 and r.json()["detail"] == "A imagem passa de 5 MB. Escolha uma menor."


def test_ct_01_10_16_nome_email_e_cargo_so_a_coordenacao_altera(coord, caixa):
    """CT-01.10-16 (CA-04): nome, e-mail e cargo não são aceitos em "Meu perfil" (400 com o campo); os dados
    ficam como a coordenação cadastrou."""
    ricardo = _docente(coord, caixa)
    for campo, valor in (("nome", "Outro Nome"), ("email", "outro@uea.edu.br"), ("cargo", "professor")):
        r = ricardo.put(ME, json={campo: valor})
        assert r.status_code == 400 and campo in r.json()["campos"], campo
    eu = ricardo.get(ME).json()
    assert (eu["nome"], eu["email"], eu["cargo"]) == (DOCENTE["nome"], DOCENTE["email"], DOCENTE["cargo"])


def test_ct_01_10_17_areas_voltam_quando_o_perfil_volta(coord, caixa):
    """CT-01.10-17 (CA-03): a coordenação tira o perfil de orientador; o docente deixa de escolher áreas (a tela
    esconde o campo), mas as áreas ficam guardadas e voltam marcadas quando o perfil volta."""
    ricardo = _docente(coord, caixa)
    eu = ricardo.get(ME).json()
    areas = sorted([_area(coord, "IA"), _area(coord, "Engenharia de Software")])
    ricardo.put(ME, json={"areas": areas})

    assert coord.put(f"/api/v1/usuarios/{eu['id']}", json={"perfis": ["membro_banca"]}).status_code == 200
    r = ricardo.put(ME, json={"areas": []})
    assert r.status_code == 403 and r.json()["detail"] == SEM_AREAS
    assert sorted(a["id"] for a in ricardo.get(ME).json()["areas"]) == areas

    assert coord.put(f"/api/v1/usuarios/{eu['id']}", json={"perfis": ["orientador"]}).status_code == 200
    assert sorted(a["id"] for a in ricardo.get(ME).json()["areas"]) == areas
    assert ricardo.put(ME, json={"areas": areas[:1]}).status_code == 200


def test_ct_01_10_18_editar_docente_traz_curso_e_areas(coord, caixa):
    """CT-01.10-18 (CA-01, CA-02): o que o docente salvou no perfil aparece no "Editar docente" da coordenação."""
    ricardo = _docente(coord, caixa)
    ia = _area(coord, "IA")
    eu = ricardo.put(ME, json={"curso_id": 2, "areas": [ia]}).json()
    visto = coord.get(f"/api/v1/docentes/{eu['id']}").json()
    assert visto["curso"]["id"] == 2 and [a["id"] for a in visto["areas"]] == [ia]


def test_ct_01_10_20_membro_da_banca_envia_areas_pela_api(coord, caixa):
    """CT-01.10-20 (CA-03): membro da banca que envia áreas pelo PUT /api/v1/usuarios/me recebe 403 com a
    mensagem do fluxo A2."""
    banca_membro = _docente(coord, caixa, perfis=["membro_banca"])
    r = banca_membro.put(ME, json={"areas": [_area(coord, "IA")]})
    assert r.status_code == 403 and r.json()["detail"] == SEM_AREAS
    assert banca_membro.get(ME).json()["areas"] == []
