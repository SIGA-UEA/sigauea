"""SCRUM-31 (RBN01.11, RN27): revogar o acesso do aluno 7 dias após a conclusão do TCC2 (DS-FL10-H).

Cada teste cita o caso de teste da ficha. A rotina diária é a mesma das contas externas (POST
/tarefas/expirar-acessos). O TCC da Ana é posto como TCC2 concluído direto no banco, com a data de conclusão que
cada caso pede.
"""

from datetime import timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app import config
from app.database import agora
from app.main import app
from app.models import LogAuditoria, Tcc, Usuario
from tests.conftest import ALUNO, SENHA
from tests.test_tcc import _rascunho, cenario  # noqa: F401  (fixture)

CHAVE = {"X-Chave-Tarefas": "segredo-certo"}
LOGIN = "/api/v1/auth/login"


@pytest.fixture(autouse=True)
def chave(monkeypatch):
    monkeypatch.setattr(config, "TAREFAS_CHAVE", "segredo-certo")


def _concluir(db, tcc_id: int, ha: timedelta, etapa: str = "TCC2") -> None:
    tcc = db.get(Tcc, tcc_id)
    tcc.etapa, tcc.situacao, tcc.concluido_em = etapa, "CONCLUIDO", agora() - ha
    db.commit()


def _rotina():
    r = TestClient(app).post("/api/v1/tarefas/expirar-acessos", headers=CHAVE)
    assert r.status_code == 200, r.json()
    return r.json()


def _login():
    return TestClient(app).post(LOGIN, json={"email": ALUNO["email"], "senha": SENHA})


def _ativo(db, email: str) -> bool:
    db.expire_all()
    return db.scalar(select(Usuario.ativo).where(Usuario.email == email))


def test_ct_01_11_01_e_01_11_05_tcc2_concluido_ha_7_dias_revoga_e_nega_o_login(cenario, db):  # noqa: F811
    """CT-01.11-01 e CT-01.11-05 (CA-01): o acesso é revogado, a sessão aberta cai e o login é negado."""
    tcc = _rascunho(cenario).json()
    _concluir(db, tcc["id"], timedelta(days=7, minutes=1))
    assert _rotina()["alunos_revogados"] == 1
    assert _ativo(db, ALUNO["email"]) is False
    assert cenario["aluno"].get("/api/v1/auth/me").status_code == 401
    r = _login()
    assert r.status_code == 401 and r.json()["detail"] == "E-mail ou senha inválidos."
    assert _rotina()["alunos_revogados"] == 0  # rodar de novo não repete nada


def test_ct_01_11_02_concluido_ha_menos_de_7_dias_mantem_o_acesso(cenario, db):  # noqa: F811
    """CT-01.11-02 (CA-02): 6 dias e 23 horas ainda estão dentro do prazo."""
    tcc = _rascunho(cenario).json()
    _concluir(db, tcc["id"], timedelta(days=6, hours=23))
    assert _rotina()["alunos_revogados"] == 0
    assert _ativo(db, ALUNO["email"]) is True and _login().status_code == 200


def test_ct_01_11_03_tcc1_nao_entra_na_revogacao(cenario, db):  # noqa: F811
    """CT-01.11-03 (CA-03): só o TCC2 concluído revoga; o TCC1 concluído há mais de 7 dias, não."""
    tcc = _rascunho(cenario).json()
    _concluir(db, tcc["id"], timedelta(days=30), etapa="TCC1")
    assert _rotina()["alunos_revogados"] == 0
    assert _ativo(db, ALUNO["email"]) is True


def test_ct_01_11_04_dados_e_historico_continuam_integros(cenario, coord, db):  # noqa: F811
    """CT-01.11-04 (CA-04): a coordenação abre o TCC do aluno revogado com os dados intactos."""
    tcc = _rascunho(cenario).json()
    _concluir(db, tcc["id"], timedelta(days=8))
    _rotina()
    r = coord.get(f"/api/v1/tccs/{tcc['id']}")
    assert r.status_code == 200
    assert (r.json()["titulo"], r.json()["situacao"]) == (tcc["titulo"], "CONCLUIDO")


def test_ct_01_11_06_revogacao_fica_no_log_com_o_motivo(cenario, db):  # noqa: F811
    """CT-01.11-06 (CA-05, RNF03): data e hora, aluno afetado e motivo RN27; o responsável é a rotina."""
    tcc = _rascunho(cenario).json()
    _concluir(db, tcc["id"], timedelta(days=7, minutes=1))
    _rotina()
    log = db.scalar(select(LogAuditoria).where(LogAuditoria.acao == "revogar_acesso_aluno"))
    aluno = db.scalar(select(Usuario).where(Usuario.email == ALUNO["email"]))
    assert log.entidade_id == aluno.id and log.usuario_id is None and log.criado_em is not None
    assert "RN27" in log.valor_novo
