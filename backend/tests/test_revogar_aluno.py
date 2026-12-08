"""SCRUM-31 (RBN01.11, RN27): revogar o acesso do aluno 7 dias após a conclusão do TCC2 (DS-FL10-H).

Cada teste cita o caso de teste da ficha. A rotina diária é a mesma das contas externas (POST
/tarefas/expirar-acessos). O TCC da Ana é posto como TCC2 concluído direto no banco. O prazo conta em dias de Manaus
(DoD da ficha: "cálculo do prazo no fuso America/Manaus"), então o relógio da rotina é fixado: concluído em 01/11
às 15h de Manaus, a rotina de 07/11 ainda não revoga e a de 08/11 (00:43, horário do agendador) revoga.
"""

from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select

from app import config
from app.main import app
from app.models import LogAuditoria, Tcc, Usuario
from app.services import acessos
from tests.conftest import ALUNO, SENHA
from tests.test_tcc import _rascunho, cenario  # noqa: F401  (fixture)

CHAVE = {"X-Chave-Tarefas": "segredo-certo"}
LOGIN = "/api/v1/auth/login"
MANAUS = timedelta(hours=4)  # UTC = horário de Manaus + 4 h
CONCLUIDO = datetime(2026, 11, 1, 15, 0) + MANAUS  # 01/11 às 15h de Manaus, em UTC como no banco
ROTINA_07 = datetime(2026, 11, 7, 23, 59) + MANAUS  # último minuto do 6º dia
ROTINA_08 = datetime(2026, 11, 8, 0, 43) + MANAUS  # rotina do 7º dia


@pytest.fixture(autouse=True)
def chave(monkeypatch):
    monkeypatch.setattr(config, "TAREFAS_CHAVE", "segredo-certo")


def _concluir(db, tcc_id: int, quando: datetime = CONCLUIDO, etapa: str = "TCC2") -> None:
    tcc = db.get(Tcc, tcc_id)
    tcc.etapa, tcc.situacao, tcc.concluido_em = etapa, "CONCLUIDO", quando
    db.commit()


def _rotina(monkeypatch, quando: datetime):
    monkeypatch.setattr(acessos, "agora", lambda: quando)  # o relógio da rotina, fixo
    r = TestClient(app).post("/api/v1/tarefas/expirar-acessos", headers=CHAVE)
    assert r.status_code == 200, r.json()
    return r.json()


def _login():
    return TestClient(app).post(LOGIN, json={"email": ALUNO["email"], "senha": SENHA})


def _aluno(db) -> Usuario:
    db.expire_all()
    return db.scalar(select(Usuario).where(Usuario.email == ALUNO["email"]))


def test_limite_conta_em_dias_de_manaus(monkeypatch):
    """DoD da ficha: concluído em 01/11 a qualquer hora, o limite da rotina de 08/11 é 02/11 00h de Manaus."""
    monkeypatch.setattr(acessos, "agora", lambda: ROTINA_08)
    assert acessos.limite_acesso_aluno() == datetime(2026, 11, 2, 0, 0) + MANAUS
    monkeypatch.setattr(acessos, "agora", lambda: ROTINA_07)
    assert acessos.limite_acesso_aluno() == datetime(2026, 11, 1, 0, 0) + MANAUS


def test_ct_01_11_01_e_01_11_05_tcc2_concluido_ha_7_dias_revoga_e_nega_o_login(cenario, db, monkeypatch):  # noqa: F811
    """CT-01.11-01 e CT-01.11-05 (CA-01): o acesso é revogado, a sessão aberta cai e o login é negado."""
    tcc = _rascunho(cenario).json()
    _concluir(db, tcc["id"])
    assert _rotina(monkeypatch, ROTINA_08)["alunos_revogados"] == 1
    aluno = _aluno(db)
    assert aluno.ativo is False and aluno.situacao == "inativo"
    assert cenario["aluno"].get("/api/v1/auth/me").status_code == 401
    r = _login()
    assert r.status_code == 401 and r.json()["detail"] == "E-mail ou senha inválidos."
    assert _rotina(monkeypatch, ROTINA_08)["alunos_revogados"] == 0  # rodar de novo não repete nada


def test_ct_01_11_02_dentro_dos_7_dias_mantem_o_acesso(cenario, db, monkeypatch):  # noqa: F811
    """CT-01.11-02 (CA-02): no último minuto do 6º dia de Manaus, o acesso ainda é mantido."""
    tcc = _rascunho(cenario).json()
    _concluir(db, tcc["id"])
    assert _rotina(monkeypatch, ROTINA_07)["alunos_revogados"] == 0
    assert _aluno(db).ativo is True and _login().status_code == 200


def test_ct_01_11_03_tcc1_nao_entra_na_revogacao(cenario, db, monkeypatch):  # noqa: F811
    """CT-01.11-03 (CA-03): só o TCC2 concluído revoga; o TCC1 concluído há mais de 7 dias, não."""
    tcc = _rascunho(cenario).json()
    _concluir(db, tcc["id"], CONCLUIDO - timedelta(days=30), etapa="TCC1")
    assert _rotina(monkeypatch, ROTINA_08)["alunos_revogados"] == 0
    assert _aluno(db).ativo is True


def test_ct_01_11_04_dados_e_historico_continuam_integros(cenario, coord, db, monkeypatch):  # noqa: F811
    """CT-01.11-04 (CA-04): a coordenação abre o TCC do aluno revogado com os dados intactos."""
    tcc = _rascunho(cenario).json()
    _concluir(db, tcc["id"])
    _rotina(monkeypatch, ROTINA_08)
    r = coord.get(f"/api/v1/tccs/{tcc['id']}")
    assert r.status_code == 200
    assert (r.json()["titulo"], r.json()["situacao"]) == (tcc["titulo"], "CONCLUIDO")


def test_ct_01_11_06_revogacao_fica_no_log_com_o_motivo(cenario, db, monkeypatch):  # noqa: F811
    """CT-01.11-06 (CA-05, RNF03): data e hora, aluno afetado e motivo RN27; o responsável é a rotina."""
    tcc = _rascunho(cenario).json()
    _concluir(db, tcc["id"])
    _rotina(monkeypatch, ROTINA_08)
    log = db.scalar(select(LogAuditoria).where(LogAuditoria.acao == "revogar_acesso_aluno"))
    assert log.entidade_id == _aluno(db).id and log.usuario_id is None and log.criado_em is not None
    assert "RN27" in log.valor_novo


def test_rbn0111_coordenacao_reativa_o_aluno_revogado(cenario, coord, db, monkeypatch):  # noqa: F811
    """Revisão do #29: o revogado aparece como Inativo, a coordenação o reativa (RBN01.08) e a rotina não o revoga de
    novo, porque o log continua marcando."""
    tcc = _rascunho(cenario).json()
    _concluir(db, tcc["id"])
    _rotina(monkeypatch, ROTINA_08)
    aluno = _aluno(db)
    alunos = coord.get("/api/v1/alunos").json()
    assert next(a for a in alunos if a["id"] == aluno.id)["situacao"] == "inativo"
    r = coord.patch(f"/api/v1/usuarios/{aluno.id}/reativar")
    assert r.status_code == 200 and r.json()["situacao"] == "ativo"
    assert _login().status_code == 200
    assert _rotina(monkeypatch, ROTINA_08 + timedelta(days=1))["alunos_revogados"] == 0
    assert _aluno(db).ativo is True
