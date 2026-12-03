"""SCRUM-55 a SCRUM-58 (RBN07.01 a RBN07.04): documentos e versões do TCC (RN07, RN08, RN11, RNF03, RNF06 ·
DS-FL14 e DS-FL14-A).

Cada teste cita o caso de teste da ficha. Cenário: o TCC aprovado da Ana, orientado pela Olga, com a defesa
agendada (Otto e Paulo avaliadores, Ricardo suplente). O Paulo também é o professor da turma; o Otto só está na
banca.
"""

import hashlib
from pathlib import Path

from sqlalchemy import select

from app import config
from app.models import TAMANHO_MAXIMO_PDF, DocumentoTcc, LogAuditoria
from app.services import auditoria
from tests.test_avaliacao import defesa  # noqa: F401  (fixture)
from tests.test_defesas_banca import banca  # noqa: F401  (fixture usada por defesa)
from tests.test_documentos_defesa import _sem_vinculo
from tests.test_tcc import cenario  # noqa: F401  (fixture usada por banca)

PDF = b"%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\ntrailer << /Root 1 0 R >>\n%%EOF\n"
PDF2 = PDF + b"% versao 2\n"
PDF3 = PDF + b"% versao 3\n"


def _url(d) -> str:
    return f"/api/v1/tccs/{d['tcc']['id']}/documentos"


def _enviar(d, finalidade="PRELIMINAR", conteudo=PDF, nome="tcc.pdf", quem="aluno"):
    dados = {} if finalidade is None else {"finalidade": finalidade}
    return d[quem].post(_url(d), data=dados, files={"arquivo": (nome, conteudo, "application/pdf")})


def _listar(d, quem="aluno"):
    return d[quem].get(_url(d))


def _baixar(cliente, d, documento_id):
    return cliente.get(f"{_url(d)}/{documento_id}/arquivo")


def _versoes(db, d) -> list[DocumentoTcc]:
    db.expire_all()
    return list(db.scalars(select(DocumentoTcc).where(DocumentoTcc.tcc_id == d["tcc"]["id"])))


# =================================================================== SCRUM-55 · RBN07.01


def test_ct_07_01_01_envio_com_finalidade_mostra_nome_tamanho_autor_e_data(defesa):
    """CT-07.01-01 (CA-01): o PDF fica vinculado ao TCC com os metadados."""
    r = _enviar(defesa, nome="tcc-preliminar.pdf")
    assert r.status_code == 201, r.json()
    v = r.json()
    assert (v["versao"], v["finalidade"], v["nome_arquivo"], v["tamanho_bytes"]) == (1, "PRELIMINAR",
                                                                                     "tcc-preliminar.pdf", len(PDF))
    assert v["autor"]["nome"] == "Ana Ribeiro" and v["enviado_em"]
    assert [x["id"] for x in _listar(defesa).json()["versoes"]] == [v["id"]]


def test_ct_07_01_02_sem_finalidade_bloqueia(defesa, db):
    """CT-07.01-02 (CA-02): sem finalidade, nada é gravado."""
    r = _enviar(defesa, finalidade=None)
    assert r.status_code == 400 and r.json()["campo"] == "finalidade"
    assert _enviar(defesa, finalidade="RASCUNHO").status_code == 400
    assert _versoes(db, defesa) == []


def test_ct_07_01_03_so_a_versao_para_banca_chega_a_banca(defesa):
    """CT-07.01-03 (CA-03): com uma preliminar e uma para banca, o Otto (só banca) vê só a para banca."""
    _enviar(defesa)
    banca = _enviar(defesa, "BANCA", PDF2).json()
    corpo = _listar(defesa, "otto").json()
    assert corpo["somente_banca"] is True and corpo["pode_enviar"] is False
    assert [v["id"] for v in corpo["versoes"]] == [banca["id"]]


def test_ct_07_01_04_pdf_de_20_mb_e_aceito(defesa):
    """CT-07.01-04 (CA-04): exatamente 20 MB passa."""
    conteudo = PDF + b"0" * (TAMANHO_MAXIMO_PDF - len(PDF))
    r = _enviar(defesa, conteudo=conteudo)
    assert r.status_code == 201 and r.json()["tamanho_bytes"] == TAMANHO_MAXIMO_PDF


def test_ct_07_01_05_pdf_acima_de_20_mb_e_rejeitado(defesa, db):
    """CT-07.01-05 (CA-04): 20 MB + 1 byte é recusado com o limite na mensagem."""
    r = _enviar(defesa, conteudo=PDF + b"0" * (TAMANHO_MAXIMO_PDF - len(PDF) + 1))
    assert r.status_code == 413 and r.json()["detail"] == "O arquivo passa de 20 MB."
    assert _versoes(db, defesa) == []


def test_ct_07_01_06_sem_vinculo_recebe_403(defesa, caixa, coord):
    """CT-07.01-06 (CA-05): outro aluno não envia nem consulta; o Otto (banca) consulta mas não envia."""
    outro = _sem_vinculo(caixa, coord)
    r = outro.post(_url(defesa), data={"finalidade": "PRELIMINAR"}, files={"arquivo": ("x.pdf", PDF, "application/pdf")})
    assert r.status_code == 403
    assert outro.get(_url(defesa)).status_code == 403
    assert _enviar(defesa, "BANCA", quem="otto").status_code == 403


def test_ct_07_01_07_sha256_confere_no_envio_e_na_leitura(defesa):
    """CT-07.01-07 (RNF06): o SHA-256 gravado é o do arquivo, e o download devolve os mesmos bytes."""
    v = _enviar(defesa).json()
    assert v["sha256"] == hashlib.sha256(PDF).hexdigest()
    r = _baixar(defesa["aluno"], defesa, v["id"])
    assert r.status_code == 200 and r.headers["content-type"] == "application/pdf"
    assert hashlib.sha256(r.content).hexdigest() == v["sha256"]


def test_rbn0701_orientador_envia_e_coordenacao_consulta(defesa, coord):
    """A orientadora também envia (RBN07.01); a coordenação do núcleo vê todas as versões (RN07)."""
    assert _enviar(defesa, "BANCA", quem="olga").status_code == 201
    corpo = coord.get(_url(defesa)).json()
    assert corpo["somente_banca"] is False and corpo["pode_enviar"] is False and len(corpo["versoes"]) == 1


def test_rbn0701_versao_final_segue_o_fluxo_das_correcoes(defesa, db):
    """A finalidade final passa pela regra da versão final (RBN11.02): sem resultado confirmado, é recusada."""
    assert _enviar(defesa, "FINAL").status_code == 409
    assert _versoes(db, defesa) == []


# =================================================================== SCRUM-56 · RBN07.02


def test_ct_07_02_01_extensao_diferente_de_pdf_e_rejeitada(defesa):
    """CT-07.02-01 (CA-01): .docx é recusado com mensagem clara."""
    r = _enviar(defesa, nome="tcc.docx")
    assert r.status_code == 415 and r.json()["detail"] == "Envie apenas arquivos PDF."


def test_ct_07_02_02_executavel_renomeado_para_pdf_e_rejeitado(defesa):
    """CT-07.02-02 (CA-02): o conteúdo é conferido, não só a extensão."""
    r = _enviar(defesa, conteudo=b"MZ\x90\x00\x03\x00\x00\x00programa", nome="tcc.pdf")
    assert r.status_code == 415 and r.json()["detail"] == "O arquivo não é um PDF válido."


def test_ct_07_02_03_arquivo_vazio_e_rejeitado(defesa):
    """CT-07.02-03 (CA-03)."""
    r = _enviar(defesa, conteudo=b"")
    assert r.status_code == 400 and r.json()["detail"] == "O arquivo está vazio."


def test_ct_07_02_04_e_07_02_05_envio_invalido_nao_muda_a_versao_vigente(defesa, db):
    """CT-07.02-04 (CA-04) e CT-07.02-05 (CA-05): direto na API, o inválido é recusado e a v1 continua."""
    v1 = _enviar(defesa).json()
    assert _enviar(defesa, conteudo=b"nao sou pdf").status_code == 415
    assert [d.id for d in _versoes(db, defesa)] == [v1["id"]]
    assert _baixar(defesa["aluno"], defesa, v1["id"]).content == PDF


def test_ct_07_02_06_pdf_valido_e_aceito(defesa):
    """CT-07.02-06 (CA-01)."""
    assert _enviar(defesa).status_code == 201


# =================================================================== SCRUM-57 · RBN07.03


def test_ct_07_03_01_e_07_03_06_cada_envio_e_uma_versao_nova(defesa):
    """CT-07.03-01 (CA-01) e CT-07.03-06: v1, v2 e v3 com autor, data e finalidade; a mais recente primeiro."""
    _enviar(defesa)
    _enviar(defesa, "BANCA", PDF2)
    _enviar(defesa, "PRELIMINAR", PDF3, quem="olga")
    versoes = _listar(defesa).json()["versoes"]
    assert [(v["versao"], v["finalidade"], v["autor"]["nome"]) for v in versoes] == [
        (3, "PRELIMINAR", "Olga Orientadora"), (2, "BANCA", "Ana Ribeiro"), (1, "PRELIMINAR", "Ana Ribeiro")]
    assert all(v["enviado_em"] for v in versoes)


def test_ct_07_03_02_falha_no_meio_nao_deixa_versao_nem_arquivo(defesa, db, monkeypatch):
    """CT-07.03-02 (CA-02): se a gravação falha depois do arquivo, a versão não aparece e o arquivo sai."""
    v1 = _enviar(defesa).json()

    def falhar(*a, **k):
        raise RuntimeError("queda no meio do envio")

    monkeypatch.setattr(auditoria, "registrar", falhar)
    try:
        defesa["aluno"].post(_url(defesa), data={"finalidade": "BANCA"},
                             files={"arquivo": ("tcc.pdf", PDF2, "application/pdf")})
    except RuntimeError:
        pass
    assert [d.versao for d in _versoes(db, defesa)] == [v1["versao"]]
    assert not (Path(config.ARQUIVOS_DIR) / f"tccs/{defesa['tcc']['id']}/v2-banca.pdf").exists()


def test_ct_07_03_03_download_confere_o_sha256(defesa):
    """CT-07.03-03 (CA-03)."""
    v = _enviar(defesa, "BANCA").json()
    assert hashlib.sha256(_baixar(defesa["otto"], defesa, v["id"]).content).hexdigest() == v["sha256"]


def test_ct_07_03_04_clique_duplo_nao_cria_versao_repetida(defesa, db):
    """CT-07.03-04 (CA-04): o mesmo arquivo para a mesma finalidade devolve a versão existente (200)."""
    primeira = _enviar(defesa)
    segunda = _enviar(defesa)
    assert primeira.status_code == 201 and segunda.status_code == 200
    assert segunda.json()["id"] == primeira.json()["id"] and len(_versoes(db, defesa)) == 1
    assert _enviar(defesa, "BANCA").status_code == 201  # o mesmo arquivo para outra finalidade é outra versão


def test_ct_07_03_05_envio_fica_no_log(defesa, db):
    """CT-07.03-05 (CA-05, RNF03): usuário, data/hora e a versão criada."""
    v = _enviar(defesa).json()
    log = db.scalar(select(LogAuditoria).where(LogAuditoria.acao == "enviar_documento"))
    assert log.entidade_id == v["id"] and log.usuario_id == v["autor"]["id"]
    assert log.valor_novo.startswith("v1 PRELIMINAR; sha256 ") and log.criado_em is not None


# =================================================================== SCRUM-58 · RBN07.04


def test_ct_07_04_01_aluno_e_orientador_veem_e_baixam_todas(defesa):
    """CT-07.04-01 (CA-01)."""
    ids = [_enviar(defesa).json()["id"], _enviar(defesa, "BANCA", PDF2).json()["id"]]
    for quem in ("aluno", "olga", "paulo"):
        corpo = _listar(defesa, quem).json()
        assert sorted(v["id"] for v in corpo["versoes"]) == sorted(ids) and corpo["somente_banca"] is False
        assert all(_baixar(defesa[quem], defesa, i).status_code == 200 for i in ids)


def test_ct_07_04_02_banca_so_baixa_a_versao_para_banca(defesa):
    """CT-07.04-02 (CA-02, RN08): a preliminar é recusada ao Otto também pelo endereço direto."""
    preliminar = _enviar(defesa).json()
    banca = _enviar(defesa, "BANCA", PDF2).json()
    nova_banca = _enviar(defesa, "BANCA", PDF3).json()
    assert [v["id"] for v in _listar(defesa, "otto").json()["versoes"]] == [nova_banca["id"]]
    assert _baixar(defesa["otto"], defesa, preliminar["id"]).status_code == 403
    assert _baixar(defesa["otto"], defesa, banca["id"]).status_code == 403  # a substituída também não
    assert _baixar(defesa["otto"], defesa, nova_banca["id"]).status_code == 200


def test_ct_07_04_03_sem_versao_para_banca_a_lista_vem_vazia(defesa):
    """CT-07.04-03 (CA-03): a tela mostra a mensagem a partir da lista vazia."""
    _enviar(defesa)
    corpo = _listar(defesa, "otto").json()
    assert corpo["somente_banca"] is True and corpo["versoes"] == []


def test_ct_07_04_04_sem_vinculo_nao_baixa_pelo_endereco_direto(defesa, caixa, coord):
    """CT-07.04-04 (CA-04)."""
    v = _enviar(defesa, "BANCA").json()
    assert _baixar(_sem_vinculo(caixa, coord), defesa, v["id"]).status_code == 403


def test_ct_07_04_05_arquivo_adulterado_nao_e_entregue(defesa, db):
    """CT-07.04-05 (CA-05, RNF06): o SHA-256 é conferido ao baixar."""
    v = _enviar(defesa).json()
    doc = db.get(DocumentoTcc, v["id"])
    (Path(config.ARQUIVOS_DIR) / doc.caminho).write_bytes(PDF + b"alterado")
    r = _baixar(defesa["aluno"], defesa, v["id"])
    assert r.status_code == 409 and "não confere" in r.json()["detail"]


def test_rbn0704_nome_com_acento_e_baixado(defesa):
    """Revisão do #28: o nome do aluno com acento vai no cabeçalho sem quebrar o download (RFC 6266)."""
    v = _enviar(defesa, nome="Monografia_João_versão.pdf").json()
    r = _baixar(defesa["aluno"], defesa, v["id"])
    assert r.status_code == 200 and r.content == PDF
    cabecalho = r.headers["content-disposition"]
    assert 'filename="Monografia_Joao_versao.pdf"' in cabecalho
    assert "filename*=UTF-8''Monografia_Jo%C3%A3o_vers%C3%A3o.pdf" in cabecalho
