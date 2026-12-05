"""Sprint 7 · CTs "A executar" das fichas SCRUM-3, 7, 38 a 43, 48 a 50 (RAN02 a RAN08).

Cada teste cita o CT e o CA da ficha (HU v2.5) que confere. Os CTs de tela (largura de 360 e 768 px, janela de
confirmação, mensagem sem conexão) e os de desempenho são conferidos aqui só pela API: o teste confere o que a API
garante para a tela funcionar, e a parte visual fica registrada na ficha como "só pela API".

Os de desempenho medem tempo real: numa máquina ocupada, rode à parte ou pule com PULAR_DESEMPENHO=1.
"""

import os
import re
import threading
import time
from pathlib import Path

import pytest
from fastapi import BackgroundTasks
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.main import app
from app.models import HistoricoSituacao, LogAuditoria, MatriculaTurma, NotificacaoEmail, Tcc, Usuario
from app.services import auditoria, email, tccs
from tests.conftest import ALUNO, COORD, ativar
from tests.test_analise_cadastro import ALUNO_B, _decidir, _enviado, _segundo_aluno
from tests.test_tcc import ORIENTADOR, _aceitar, _rascunho, cenario  # noqa: F401

RAIZ = Path(__file__).resolve().parents[2]  # raiz do repositório (o frontend fica ao lado de backend/)


def _tela(caminho: str) -> str:
    arquivo = RAIZ / caminho
    if not arquivo.exists():
        pytest.skip(f"frontend não está junto do backend ({caminho})")
    return arquivo.read_text(encoding="utf-8")


DESEMPENHO = pytest.mark.skipif(os.environ.get("PULAR_DESEMPENHO") == "1", reason="medição de tempo real (RNF01)")


def _corpo(tcc: dict, c: dict, **extra) -> dict:
    """O formulário do cadastro como a tela o reenvia (RBN03.05)."""
    return {"titulo": tcc["titulo"], "resumo": tcc["resumo"], "palavras_chave": tcc["palavras_chave"],
            "area_id": tcc["area"]["id"], "modalidade": tcc["modalidade"],
            "orientador_id": c["orientador"]["id"], **extra}


def _alunos_com_rascunho(c, coord, caixa, quantos: int) -> list[tuple[TestClient, dict]]:
    """A Ana e mais (quantos - 1) alunos na mesma turma, cada um com o rascunho aceito pela Olga."""
    prontos = [(c["aluno"], _rascunho(c).json())]
    _aceitar(c)
    for i in range(quantos - 1):
        email_aluno = f"carga{i:02d}@exemplo.com"
        criado = coord.post("/api/v1/alunos", json={"nome": f"Aluno Carga {i:02d}", "email": email_aluno,
                                                   "matricula": f"2417{i:04d}", "curso_id": 1}).json()
        assert coord.post(f"/api/v1/turmas/{c['turma']['id']}/alunos",
                          json={"aluno_id": criado["id"]}).status_code == 201
        cliente = ativar(caixa, email_aluno)
        prontos.append((cliente, _rascunho({**c, "aluno": cliente}).json()))
        _aceitar(c)
    return prontos


def _submeter_juntos(prontos) -> list[tuple[int, float, dict]]:
    """Todos enviam ao mesmo tempo; devolve (status, segundos, corpo) de cada envio."""
    resultados = [None] * len(prontos)
    largada = threading.Barrier(len(prontos))

    def enviar(i):
        cliente, tcc = prontos[i]
        largada.wait()
        inicio = time.perf_counter()
        r = cliente.post(f"/api/v1/tccs/{tcc['id']}/submissao")
        resultados[i] = (r.status_code, time.perf_counter() - inicio, r.json())

    fios = [threading.Thread(target=enviar, args=(i,)) for i in range(len(prontos))]
    for f in fios:
        f.start()
    for f in fios:
        f.join()
    return resultados


def _p95(tempos: list[float]) -> float:
    return sorted(tempos)[max(0, int(len(tempos) * 0.95) - 1)]


# ---------------------------------------------------------------- SCRUM-3 · RBN04.01 · fila de análise


def test_ct_04_01_08_fila_e_filtros_respondem_para_a_tela_estreita(cenario, coord, caixa):
    """CT-04.01-08 (CA-07, RNF04), só pela API: listar e filtrar funcionam e cada linha traz os campos que a tela
    em 360 e 768 px mostra (protocolo, aluno, título, data e situação). A ausência de rolagem horizontal é
    conferida na tela."""
    ana = _enviado(cenario)
    bruno = _segundo_aluno(cenario, coord, caixa)
    _enviado(cenario, bruno, titulo="Segundo trabalho")
    fila = coord.get("/api/v1/cadastros?situacao=EM_ANALISE").json()
    assert len(fila) == 2
    for item in fila:
        assert item["protocolo"] and item["aluno"]["nome"] and item["titulo"]
        assert item["submetido_em"] and item["situacao"] == "EM_ANALISE"
    filtrada = coord.get("/api/v1/cadastros?situacao=EM_ANALISE&curso=1&periodo=2026/2").json()
    assert [t["id"] for t in filtrada] == [ana["id"]]


# ---------------------------------------------------------------- SCRUM-7 · RBN04.05 · resultado ao aluno


def test_ct_04_05_08_resultado_chega_a_tela_estreita(cenario, coord):
    """CT-04.05-08 (RNF04), só pela API: o aluno consulta o resultado (situação, parecer, coordenação e data) na
    lista e no detalhe. A ausência de rolagem horizontal em 360 px é conferida na tela."""
    tcc = _enviado(cenario)
    _decidir(coord, tcc["id"], "APROVADO", "Cadastro conforme")
    [na_lista] = cenario["aluno"].get("/api/v1/tccs").json()
    assert na_lista["situacao"] == "APROVADO"
    [decisao] = cenario["aluno"].get(f"/api/v1/tccs/{tcc['id']}").json()["decisoes"]
    assert decisao["resultado"] == "APROVADO" and decisao["parecer"] == "Cadastro conforme"
    assert decisao["coordenador"]["nome"] == "Coordenadora Teste" and decisao["decidido_em"]


# ---------------------------------------------------------------- SCRUM-38 · RBN03.03 · envio para análise


@DESEMPENHO
def test_ct_03_03_07_trinta_envios_simultaneos_com_p95_ate_3_segundos(cenario, coord, caixa):
    """CT-03.03-07 (CA-06, RNF01): 30 alunos enviam ao mesmo tempo; todos recebem o protocolo e o p95 do envio até
    o retorno fica em até 3 s. Pela API, no SQLite do teste (o teste de carga HTTP é o scripts/carga_rnf01.py)."""
    prontos = _alunos_com_rascunho(cenario, coord, caixa, 30)
    resultados = _submeter_juntos(prontos)
    assert [s for s, _, _ in resultados] == [200] * 30
    assert len({corpo["protocolo"] for _, _, corpo in resultados}) == 30
    p95 = _p95([t for _, t, _ in resultados])
    print(f"\nCT-03.03-07: p95 = {p95:.2f} s em 30 envios simultâneos")  # aparece com pytest -s
    assert p95 <= 3.0, f"p95 = {p95:.2f} s"


def test_ct_03_03_10_cancelar_a_confirmacao_nao_envia(cenario, db):
    """CT-03.03-10 (CA-01): na janela "Enviar cadastro para análise?", "Cancelar", o X e o Esc só fecham a janela;
    só o botão "Enviar para análise" chama a submissão. Conferido no código da tela e, pela API, que sem a
    chamada o cadastro continua em rascunho, sem protocolo e sem aviso ao orientador."""
    pagina = _tela("app/(sistema)/tccs/cadastro/page.tsx")
    modal = _tela("components/modal.tsx")
    janela = pagina[pagina.index('<Modal titulo="Enviar cadastro para análise?"'):]
    janela = janela[:janela.index("</Modal>")]
    # X e Esc: a janela usa aoFechar, que só fecha; o Modal liga o X e o Esc (onCancel) a aoFechar
    assert 'aoFechar={() => setConfirmando(false)}' in janela
    assert re.search(r"onCancel=\{\(e\) => \{\s*e\.preventDefault\(\);\s*aoFechar\(\);\s*\}\}", modal)
    assert 'aria-label="Fechar"' in modal and "onClick={aoFechar}" in modal
    # Cancelar só fecha; só "Enviar para análise" chama enviar(), o único lugar que faz POST /submissao
    assert re.search(r"onClick=\{\(\) => setConfirmando\(false\)\}>\s*Cancelar", janela)
    assert re.search(r"onClick=\{enviar\}>\s*Enviar para análise", janela)
    assert pagina.count("/submissao`") == 1
    assert pagina.index("/submissao`") > pagina.index("async function enviar()")
    # pela API: sem a chamada, nada foi enviado
    tcc = _rascunho(cenario).json()
    _aceitar(cenario)
    pronto = cenario["aluno"].get(f"/api/v1/tccs/{tcc['id']}").json()
    assert pronto["pendencias"] == []  # o botão "Enviar para análise" fica disponível
    assert pronto["situacao"] == "RASCUNHO" and pronto["protocolo"] is None
    assert db.scalar(select(NotificacaoEmail).where(NotificacaoEmail.tipo == "CADASTRO_SUBMETIDO")) is None

def test_ct_03_03_12_falha_no_meio_do_envio_nao_deixa_nada_e_o_reenvio_funciona(cenario, db, monkeypatch):
    """CT-03.03-12 (CA-05), só pela API: se o envio cai no meio (conexão perdida, servidor fora), nada fica pela
    metade: o cadastro continua em rascunho, sem protocolo. Quando a conexão volta, o aluno reenvia e recebe um
    protocolo só. A mensagem "Sem conexão com o servidor." é da tela (lib/api.ts)."""
    tcc = _rascunho(cenario).json()
    _aceitar(cenario)
    registrar = auditoria.registrar

    def cair_no_protocolo(*args, **kwargs):
        if kwargs.get("acao") == "gerar_protocolo":
            raise ConnectionError("conexão perdida no meio do envio")
        return registrar(*args, **kwargs)

    monkeypatch.setattr(auditoria, "registrar", cair_no_protocolo)
    sem_conexao = TestClient(app, raise_server_exceptions=False)
    sem_conexao.cookies = cenario["aluno"].cookies
    assert sem_conexao.post(f"/api/v1/tccs/{tcc['id']}/submissao").status_code == 500
    db.expire_all()
    obj = db.get(Tcc, tcc["id"])
    assert obj.situacao == "RASCUNHO" and obj.protocolo is None

    monkeypatch.setattr(auditoria, "registrar", registrar)
    r = cenario["aluno"].post(f"/api/v1/tccs/{tcc['id']}/submissao")
    assert r.status_code == 200 and r.json()["situacao"] == "EM_ANALISE"
    db.expire_all()
    assert len(db.scalars(select(LogAuditoria).where(LogAuditoria.acao == "gerar_protocolo")).all()) == 1


# ---------------------------------------------------------------- SCRUM-39 · RBN03.04 · protocolo


def test_ct_03_04_07_protocolo_persistido_e_coerente_em_todo_o_sistema(cenario, coord, db):
    """CT-03.04-07 (TI-01): o protocolo devolvido no envio é o gravado no banco, o mesmo que o aluno, a orientadora e
    a coordenação veem, e o histórico e o log registram o envio."""
    tcc = _rascunho(cenario).json()
    _aceitar(cenario)
    r = cenario["aluno"].post(f"/api/v1/tccs/{tcc['id']}/submissao")
    protocolo = r.json()["protocolo"]
    assert protocolo == f"TCC-2026-{tcc['id']:05d}"
    db.expire_all()
    assert db.get(Tcc, tcc["id"]).protocolo == protocolo
    for cliente in (cenario["aluno"], cenario["olga"], coord):
        assert cliente.get(f"/api/v1/tccs/{tcc['id']}").json()["protocolo"] == protocolo
    assert [t["protocolo"] for t in coord.get("/api/v1/cadastros").json()] == [protocolo]
    historico = db.scalars(select(HistoricoSituacao).where(HistoricoSituacao.tcc_id == tcc["id"])).all()
    assert any(h.situacao_nova == "EM_ANALISE" for h in historico)
    log = db.scalar(select(LogAuditoria).where(LogAuditoria.acao == "gerar_protocolo"))
    assert log.entidade_id == tcc["id"] and log.valor_novo == protocolo


# ---------------------------------------------------------------- SCRUM-40 · RBN03.05 · correção do devolvido


def test_ct_03_05_01_devolvido_mostra_a_justificativa_e_fica_editavel(cenario, coord):
    """CT-03.05-01 (CA-01): o aluno abre o cadastro devolvido, vê a justificativa e consegue editar."""
    tcc = _enviado(cenario)
    _decidir(coord, tcc["id"], "DEVOLVIDO", "Título do PDF difere do cadastro")
    aberto = cenario["aluno"].get(f"/api/v1/tccs/{tcc['id']}").json()
    assert aberto["situacao"] == "DEVOLVIDO"
    assert aberto["decisoes"][-1]["parecer"] == "Título do PDF difere do cadastro"
    r = cenario["aluno"].put(f"/api/v1/tccs/{tcc['id']}", json=_corpo(aberto, cenario, titulo="Título corrigido"))
    assert r.status_code == 200 and r.json()["titulo"] == "Título corrigido"


def test_ct_03_05_03_reenvio_preserva_o_parecer_anterior(cenario, coord):
    """CT-03.05-03 (CA-03): depois do reenvio, a devolução e o parecer continuam no histórico."""
    tcc = _enviado(cenario)
    _decidir(coord, tcc["id"], "DEVOLVIDO", "Resumo incompleto")
    aberto = cenario["aluno"].get(f"/api/v1/tccs/{tcc['id']}").json()
    cenario["aluno"].put(f"/api/v1/tccs/{tcc['id']}", json=_corpo(aberto, cenario, resumo="Resumo completo."))
    assert cenario["aluno"].post(f"/api/v1/tccs/{tcc['id']}/submissao").status_code == 200
    depois = cenario["aluno"].get(f"/api/v1/tccs/{tcc['id']}").json()
    assert depois["situacao"] == "EM_ANALISE"
    assert [(d["resultado"], d["parecer"]) for d in depois["decisoes"]] == [("DEVOLVIDO", "Resumo incompleto")]
    transicoes = [(h["situacao_anterior"], h["situacao_nova"]) for h in depois["historico"]]
    assert ("EM_ANALISE", "DEVOLVIDO") in transicoes and ("DEVOLVIDO", "EM_ANALISE") in transicoes


def test_ct_03_05_07_fluxo_fl02_completo(cenario, coord, caixa, db):
    """CT-03.05-07 (TI-07): envio, devolução, correção, reenvio com o mesmo protocolo e aprovação, com o aviso de
    cada decisão, o histórico em ordem e o log de cada passo."""
    tcc = _enviado(cenario)
    protocolo = tcc["protocolo"]
    assert _decidir(coord, tcc["id"], "DEVOLVIDO", "Ajuste o título").status_code == 200
    aberto = cenario["aluno"].get(f"/api/v1/tccs/{tcc['id']}").json()
    cenario["aluno"].put(f"/api/v1/tccs/{tcc['id']}", json=_corpo(aberto, cenario, titulo="Título ajustado"))
    r = cenario["aluno"].post(f"/api/v1/tccs/{tcc['id']}/submissao")
    assert r.status_code == 200 and r.json()["protocolo"] == protocolo
    assert _decidir(coord, tcc["id"], "APROVADO", "Cadastro conforme").status_code == 200
    final = cenario["olga"].get(f"/api/v1/tccs/{tcc['id']}").json()
    assert final["situacao"] == "APROVADO" and final["protocolo"] == protocolo and final["titulo"] == "Título ajustado"
    assert [d["resultado"] for d in final["decisoes"]] == ["DEVOLVIDO", "APROVADO"]
    db.expire_all()
    avisos = db.scalars(select(NotificacaoEmail).where(NotificacaoEmail.tipo == "RESULTADO_ANALISE")).all()
    # DS-FL02: cada decisão avisa o aluno e a orientadora, então são 4 avisos nas duas decisões
    assert sorted(a.destinatario for a in avisos) == sorted([ALUNO["email"], ORIENTADOR["email"]] * 2)
    acoes = [linha.acao for linha in db.scalars(select(LogAuditoria).where(LogAuditoria.entidade_id == tcc["id"]))]
    assert acoes.count("submeter_tcc") == 2 and acoes.count("decidir_cadastro") == 2
    assert acoes.count("gerar_protocolo") == 1  # o reenvio mantém o protocolo


# ---------------------------------------------------------------- SCRUM-41 · RBN03.06 · e-mail ao orientador


def test_ct_03_06_01_orientador_recebe_o_email_do_envio(cenario, caixa):
    """CT-03.06-01 (CA-01, TI-06): com o serviço de e-mail configurado, o envio do cadastro avisa a orientadora."""
    tcc = _rascunho(cenario).json()
    _aceitar(cenario)
    antes = len(caixa)
    r = cenario["aluno"].post(f"/api/v1/tccs/{tcc['id']}/submissao")
    assert r.status_code == 200 and r.json()["aviso_pendente"] is True
    novos = caixa[antes:]
    assert [m["para"] for m in novos] == [ORIENTADOR["email"]]


def test_ct_03_06_06_envio_nao_espera_o_email(cenario, coord, caixa, db, monkeypatch):
    """CT-03.06-06 (CA-05, RNF01): o e-mail fica para depois da resposta. Chamando o serviço direto, a submissão
    termina com o e-mail só agendado; e, com o serviço de e-mail fora do ar, envios simultâneos continuam
    respondendo 200 com o protocolo."""
    tcc = _rascunho(cenario).json()
    _aceitar(cenario)
    chamados = []
    da_caixa = email.entregar
    monkeypatch.setattr(email, "entregar", lambda *a, **k: chamados.append(a))
    tarefas = BackgroundTasks()
    aluno = db.scalar(select(Usuario).where(Usuario.email == ALUNO["email"]))
    saida = tccs.submeter(db, tarefas, aluno, tcc["id"])
    assert saida.protocolo and saida.aviso_pendente is True
    assert chamados == [] and tarefas.tasks  # o envio ainda não aconteceu: está na fila da resposta

    monkeypatch.setattr(email, "entregar", da_caixa)  # a caixa do teste ativa os alunos de carga
    outros = _alunos_com_rascunho({**cenario, "aluno": _novo_aluno(cenario, coord, caixa)}, coord, caixa, 10)

    def fora_do_ar(*_, **__):
        raise ConnectionError("serviço de e-mail fora do ar")

    monkeypatch.setattr(email, "entregar", fora_do_ar)
    resultados = _submeter_juntos(outros)
    assert [s for s, _, _ in resultados] == [200] * 10
    assert all(corpo["protocolo"] for _, _, corpo in resultados)


def _novo_aluno(c, coord, caixa) -> TestClient:
    criado = coord.post("/api/v1/alunos", json={"nome": "Lia Lima", "email": "lia@exemplo.com",
                                               "matricula": "24159999", "curso_id": 1}).json()
    coord.post(f"/api/v1/turmas/{c['turma']['id']}/alunos", json={"aluno_id": criado["id"]})
    return ativar(caixa, "lia@exemplo.com")


# ---------------------------------------------------------------- SCRUM-43 · RBN08.02 · incluir alunos na turma


def test_ct_08_02_01_aluno_incluido_fica_matriculado(cenario, coord, db):
    """CT-08.02-01 (CA-01, DS-FL11-B): o aluno incluído aparece na turma com a situação "Matriculado", e a inclusão
    fica no log."""
    novo = coord.post("/api/v1/alunos", json={"nome": "Caio Aluno", "email": "caio@exemplo.com",
                                              "matricula": "24150066", "curso_id": 1}).json()
    r = coord.post(f"/api/v1/turmas/{cenario['turma']['id']}/alunos", json={"aluno_id": novo["id"]})
    assert r.status_code == 201
    caio = next(m for m in r.json()["alunos"] if m["aluno"]["id"] == novo["id"])
    assert caio["situacao"] == "MATRICULADO" and caio["incluido_em"]
    turma = coord.get(f"/api/v1/turmas/{cenario['turma']['id']}").json()
    assert {m["aluno"]["id"]: m["situacao"] for m in turma["alunos"]}[novo["id"]] == "MATRICULADO"
    # DS-FL11-B, passo 8: a inclusão fica no log
    db.expire_all()
    matricula = db.scalar(select(MatriculaTurma).where(MatriculaTurma.aluno_id == novo["id"]))
    log = db.scalar(select(LogAuditoria).where(LogAuditoria.acao == "incluir_aluno_turma",
                                                LogAuditoria.entidade_id == matricula.id))
    assert log is not None and log.valor_novo == cenario["turma"]["codigo"]
    assert log.usuario_id == db.scalar(select(Usuario.id).where(Usuario.email == COORD))


def test_ct_08_02_02_aluno_de_outro_curso_cadastra_o_tcc_sem_bloqueio(cenario, coord, caixa):
    """CT-08.02-02 (CA-02, TI-09): o aluno de SI na turma de EC é incluído, cadastra o TCC e mantém o curso SI."""
    bruno = _segundo_aluno(cenario, coord, caixa)
    tcc = _rascunho({**cenario, "aluno": bruno})
    assert tcc.status_code == 201, tcc.json()
    assert tcc.json()["curso"]["sigla"] == "SI" and tcc.json()["turma"]["codigo"] == "TCC1-EC-2026/2-1"
    assert tcc.json()["matricula"] == ALUNO_B["matricula"]


# ---------------------------------------------------------------- SCRUM-48 · RBN06.02 · coorientador


def test_ct_06_02_01_envio_sem_coorientador_e_aceito(cenario):
    """CT-06.02-01 (CA-01): o coorientador é opcional; sem ele, o cadastro é enviado."""
    tcc = _rascunho(cenario).json()
    assert tcc["coorientador"] is None
    _aceitar(cenario)
    r = cenario["aluno"].post(f"/api/v1/tccs/{tcc['id']}/submissao")
    assert r.status_code == 200 and r.json()["tcc"]["coorientador"] is None


# ---------------------------------------------------------------- SCRUM-49 · RBN06.03 · aceite do orientador


def test_ct_06_03_01_aceite_grava_o_vinculo_com_data_e_hora(cenario):
    """CT-06.03-01 (CA-01): a orientadora aceita; o vínculo fica "aceito", com a data e a hora da resposta."""
    tcc = _rascunho(cenario).json()
    assert tcc["orientador"]["status"] == "PENDENTE" and tcc["orientador"]["respondido_em"] is None
    _aceitar(cenario)
    vinculo = cenario["aluno"].get(f"/api/v1/tccs/{tcc['id']}").json()["orientador"]
    assert vinculo["status"] == "ACEITA" and vinculo["respondido_em"]
    assert vinculo["respondido_em"] >= vinculo["solicitado_em"]
    assert cenario["olga"].get("/api/v1/orientacoes?status=PENDENTE").json() == []


# ---------------------------------------------------------------- SCRUM-50 · RBN05.01 · lista de TCCs


def _tres_tccs_da_olga(c, coord, caixa) -> list[int]:
    ids = [_rascunho(c).json()["id"]]
    for i in range(2):
        email_aluno = f"lista{i}@exemplo.com"
        criado = coord.post("/api/v1/alunos", json={"nome": f"Aluno Lista {i}", "email": email_aluno,
                                                   "matricula": f"2418{i:04d}", "curso_id": 1}).json()
        coord.post(f"/api/v1/turmas/{c['turma']['id']}/alunos", json={"aluno_id": criado["id"]})
        ids.append(_rascunho({**c, "aluno": ativar(caixa, email_aluno)}).json()["id"])
    return ids


def test_ct_05_01_01_orientador_ve_os_3_tccs_com_as_6_colunas(cenario, coord, caixa):
    """CT-05.01-01 (CA-01): a lista traz aluno, curso, orientador, etapa, modalidade e situação acadêmica."""
    ids = _tres_tccs_da_olga(cenario, coord, caixa)
    lista = cenario["olga"].get("/api/v1/tccs").json()
    assert sorted(t["id"] for t in lista) == sorted(ids)
    for t in lista:
        assert t["aluno"]["nome"] and t["curso"]["sigla"] == "EC"
        assert t["orientador"]["professor"]["nome"] == "Olga Orientadora"
        assert t["etapa"] == "TCC1" and t["modalidade"] == "MONOGRAFIA" and t["situacao"] == "RASCUNHO"


def test_ct_05_01_07_lista_completa_para_a_tela_estreita(cenario, coord, caixa):
    """CT-05.01-07 (CA-06, RNF04), só pela API: a lista que a tela em 360 px mostra chega completa, com as seis
    colunas preenchidas em cada linha. A ausência de rolagem horizontal é conferida na tela."""
    _tres_tccs_da_olga(cenario, coord, caixa)
    for t in coord.get("/api/v1/tccs").json():
        valores = [t["aluno"]["nome"], t["curso"]["sigla"], t["orientador"]["professor"]["nome"], t["etapa"],
                   t["modalidade"], t["situacao"]]
        assert all(valores), t["id"]
