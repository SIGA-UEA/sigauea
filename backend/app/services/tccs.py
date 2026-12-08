"""Cadastro e submissão do TCC (RAN03) e vínculos de orientação (RAN06).

Cada função segue um diagrama de sequência; os comentários "DS-FL01 passo N"
apontam para a mensagem correspondente no diagrama do Documento de Sequência.
"""

from dataclasses import dataclass
from datetime import date

from fastapi import BackgroundTasks
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app import config
from app.database import agora
from app.erros import ErroAPI
from app.models import (
    ACEITA,
    CANCELADA,
    DEVOLVIDO,
    EM_ANALISE,
    MATRICULADO,
    PAPEL_COORIENTADOR,
    PAPEL_ORIENTADOR,
    PENDENTE,
    PERFIL_ALUNO,
    PERFIL_COORDENADOR,
    PERFIL_ORIENTADOR,
    PERFIL_PROFESSOR,
    RASCUNHO,
    RECUSADA,
    AnaliseCadastro,
    Aluno,
    AreaInteresse,
    BancaMembro,
    Defesa,
    Docente,
    HistoricoPublicacao,
    HistoricoSituacao,
    MatriculaTurma,
    NotificacaoEmail,
    Orientacao,
    PeriodoLetivo,
    PublicacaoArtigo,
    Tcc,
    TccPalavraChave,
    Turma,
    Usuario,
    UsuarioPerfil,
    Perfil,
)
from app.schemas.tcc import (
    SubstituirOrientador,
    ArtigoOut,
    DecisaoOut,
    EncerrarOrientacao,
    FormularioOut,
    HistoricoOut,
    IndicarOrientador,
    RespostaOrientacao,
    SolicitacaoOut,
    SubmissaoOut,
    TccOut,
    TccSalvar,
    VinculoOut,
)
from app.schemas.usuario import AreaOut, CursoOut
from app.services import acessos, auditoria, email
from app.services.turmas import pessoa, turma_resumo
from app.services.usuarios import buscar_por_email

EDITAVEIS = (RASCUNHO, DEVOLVIDO)  # DS-FL01-B: PUT só nessas situações
VIGENTES = (PENDENTE, ACEITA)  # vínculo que ainda vale


# =================================================================== saída


def _vinculo(tcc: Tcc, papel: str) -> Orientacao | None:
    """O vínculo atual de um papel: o pendente/aceito, ou o último recusado (para mostrar o motivo)."""
    do_papel = [o for o in tcc.orientacoes if o.papel == papel and o.encerrado_em is None]
    for o in reversed(do_papel):
        if o.status in VIGENTES:
            return o
    return do_papel[-1] if do_papel and do_papel[-1].status == RECUSADA else None


def _vinculo_out(o: Orientacao | None) -> VinculoOut | None:
    if o is None:
        return None
    return VinculoOut(
        id=o.id,
        professor=pessoa(o.professor),
        papel=o.papel,
        status=o.status,
        solicitado_em=o.solicitado_em,
        respondido_em=o.respondido_em,
        motivo_recusa=o.motivo_recusa,
        externo=o.professor.externo is not None,
        instituicao=o.professor.externo.instituicao if o.professor.externo else None,
        encerrado_em=o.encerrado_em,
        justificativa_encerramento=o.justificativa_encerramento,
    )


def pendencias(tcc: Tcc) -> list[str]:
    """O que impede a submissão (DS-FL01 passo 6 e RBN03.03)."""
    faltam = []
    if not tcc.titulo.strip():
        faltam.append("Informe o título.")
    if not tcc.resumo.strip():
        faltam.append("Escreva o resumo.")
    if not tcc.palavras:
        faltam.append("Informe ao menos uma palavra-chave.")
    orientador = _vinculo(tcc, PAPEL_ORIENTADOR)
    if orientador is None or orientador.status == RECUSADA:
        faltam.append("Indique o orientador.")
    elif orientador.status == PENDENTE:
        faltam.append("Aguarde o orientador aceitar a orientação.")
    return faltam


def decisao_out(a: AnaliseCadastro | None) -> DecisaoOut | None:
    if a is None:
        return None
    return DecisaoOut(
        resultado=a.resultado, parecer=a.parecer, coordenador=pessoa(a.coordenador.usuario), decidido_em=a.decidido_em
    )


def para_saida(tcc: Tcc) -> TccOut:
    pub = tcc.publicacoes[-1] if tcc.publicacoes else None
    return TccOut(
        id=tcc.id,
        protocolo=tcc.protocolo,
        situacao=tcc.situacao,
        etapa=tcc.etapa,
        modalidade=tcc.modalidade,
        titulo=tcc.titulo,
        subtitulo=tcc.subtitulo,
        resumo=tcc.resumo,
        palavras_chave=[p.palavra for p in tcc.palavras],
        area=AreaOut.model_validate(tcc.area),
        turma=turma_resumo(tcc.turma),
        aluno=pessoa(tcc.aluno.usuario),
        matricula=tcc.aluno.matricula,
        curso=CursoOut.model_validate(tcc.aluno.curso),
        orientador=_vinculo_out(_vinculo(tcc, PAPEL_ORIENTADOR)),
        coorientador=_vinculo_out(_vinculo(tcc, PAPEL_COORIENTADOR)),
        artigo=(
            ArtigoOut(
                tipo_veiculo=pub.tipo_veiculo,
                veiculo=pub.veiculo,
                situacao=pub.situacao_atual,
                doi=pub.doi,
                qualis=pub.qualis,
            )
            # RBN03.02 CA-05: os dados do artigo continuam guardados quando o aluno troca para monografia e
            # voltam ao escolher "Artigo" de novo; a tela só os mostra na modalidade artigo.
            if pub
            else None
        ),
        tcc_origem_id=tcc.tcc_origem_id,
        submetido_em=tcc.submetido_em,
        criado_em=tcc.criado_em,
        atualizado_em=tcc.atualizado_em,
        pendencias=pendencias(tcc) if tcc.situacao in EDITAVEIS else [],
        desistencia_motivo=tcc.desistencia_motivo,
        historico=[
            HistoricoOut(
                situacao_anterior=h.situacao_anterior,
                situacao_nova=h.situacao_nova,
                usuario=pessoa(h.usuario),
                registrado_em=h.registrado_em,
                observacao=h.observacao,
            )
            for h in tcc.historico
        ],
        decisoes=[decisao_out(a) for a in tcc.analises],  # DS-FL02-B passo 7
    )


# =================================================================== consultas de apoio


def matricula_vigente(db: Session, aluno_id: int) -> MatriculaTurma | None:
    """DS-FL01 obterSituacao(idAluno): a matrícula do período em curso (ou do mais recente)."""
    hoje = date.today()
    matriculas = list(
        db.scalars(
            select(MatriculaTurma)
            .join(Turma)
            .join(PeriodoLetivo)
            .where(MatriculaTurma.aluno_id == aluno_id)
            .order_by(PeriodoLetivo.inicio.desc(), MatriculaTurma.id.desc())
        )
    )
    for m in matriculas:
        if m.turma.periodo.inicio <= hoje <= m.turma.periodo.fim:
            return m
    return matriculas[0] if matriculas else None


def _exigir_matriculado(db: Session, aluno_id: int) -> MatriculaTurma:
    m = matricula_vigente(db, aluno_id)
    if m is None or m.situacao != MATRICULADO:
        # RN05: só quem está numa turma com situação "Matriculado" cadastra e submete.
        raise ErroAPI(
            403,
            "Você precisa estar matriculado em uma turma de TCC. Procure a coordenação.",
            motivo="sem_matricula",
        )
    return m


def _docentes_com(db: Session, perfis: tuple[str, ...]) -> list[Usuario]:
    return list(
        db.scalars(
            select(Usuario)
            .join(Docente)
            .join(UsuarioPerfil, UsuarioPerfil.usuario_id == Usuario.id)
            .join(Perfil)
            .where(Perfil.codigo.in_(perfis), Usuario.ativo.is_(True))
            .distinct()
            .order_by(Usuario.nome)
        )
    )


def orientadores_elegiveis(db: Session) -> list[Usuario]:
    """DS-FL01-A passo 10: docentes ativos com perfil de orientador."""
    return _docentes_com(db, (PERFIL_ORIENTADOR,))


def coorientadores_elegiveis(db: Session) -> list[Usuario]:
    return _docentes_com(db, (PERFIL_ORIENTADOR, PERFIL_PROFESSOR))


def _verificar_elegibilidade(db: Session, orientador_id: int | None, coorientador_id: int | None) -> None:
    """DS-FL01-B passo 13 (E2): orientador e coorientador elegíveis e diferentes (RBN06.02)."""
    erros = {}
    if orientador_id and orientador_id not in {u.id for u in orientadores_elegiveis(db)}:
        erros["orientador_id"] = "Escolha um docente ativo com perfil de orientador."
    if coorientador_id:
        if coorientador_id == orientador_id:
            erros["coorientador_id"] = "O coorientador não pode ser o próprio orientador."
        elif coorientador_id not in {u.id for u in coorientadores_elegiveis(db)}:
            erros["coorientador_id"] = "Escolha um docente ativo como coorientador."
    if erros:
        raise ErroAPI(422, "Orientador ou coorientador não elegível.", campos=erros)


# =================================================================== DS-FL01-A · abrir formulário


def tcc1_de_origem(db: Session, aluno_id: int) -> Tcc | None:
    """RBN08.04: o TCC1 mais recente do aluno, que dá origem ao cadastro de TCC2."""
    return db.scalar(
        select(Tcc).where(Tcc.aluno_id == aluno_id, Tcc.etapa == "TCC1").order_by(Tcc.id.desc()).limit(1)
    )


def formulario(db: Session, aluno: Usuario) -> FormularioOut:
    m = _exigir_matriculado(db, aluno.id)  # passo 7 + 403
    tcc = db.scalar(
        select(Tcc).where(Tcc.aluno_id == aluno.id, Tcc.periodo_id == m.turma.periodo_id)
    )  # passo 8
    origem = None
    if tcc is None and m.turma.disciplina == "TCC2":  # passo 9 (A4, RBN08.04)
        tcc1 = tcc1_de_origem(db, aluno.id)
        if tcc1:
            o = _vinculo(tcc1, PAPEL_ORIENTADOR)
            origem = {
                "tcc_origem_id": tcc1.id,
                "titulo": tcc1.titulo,
                "area_id": tcc1.area_id,
                "modalidade": tcc1.modalidade,
                "orientador_id": o.professor_id if o and o.status == ACEITA else None,
            }
    return FormularioOut(
        turma=turma_resumo(m.turma),
        situacao_matricula=m.situacao,
        tcc=para_saida(tcc) if tcc else None,
        origem=origem,
        orientadores=[pessoa(u) for u in orientadores_elegiveis(db)],  # passo 10
        coorientadores=[pessoa(u) for u in coorientadores_elegiveis(db)],
        areas=[
            AreaOut.model_validate(a) for a in db.scalars(select(AreaInteresse).order_by(AreaInteresse.nome))
        ],
    )


# =================================================================== DS-FL01-B · salvar rascunho


def _area(db: Session, area_id: int) -> AreaInteresse:
    area = db.get(AreaInteresse, area_id)
    if area is None:
        raise ErroAPI(400, "Confira os campos destacados.", campos={"area_id": "Área inválida."})
    return area


def _obter_do_aluno(db: Session, tcc_id: int, aluno: Usuario, travar: bool = False) -> Tcc:
    """DS-FL01 passo 4 e DS-FL01-B passo 12: inexistente ou de outro aluno (RN07)."""
    tcc = db.get(Tcc, tcc_id, with_for_update=travar)
    if tcc is None or tcc.aluno_id != aluno.id:
        raise ErroAPI(404, "Cadastro de TCC não encontrado.")
    return tcc


def _salvar_artigo(db: Session, tcc: Tcc, dados: TccSalvar, ator: Usuario) -> None:
    """DS-FL01-B passo 9: situação editorial, tipo de veículo, local e DOI (RBN03.02)."""
    if tcc.modalidade != "ARTIGO" or dados.artigo is None:
        return
    a = dados.artigo
    if a.situacao == "PUBLICADO" and not a.doi:
        raise ErroAPI(
            400, "Confira os campos destacados.", campos={"doi": "Informe o DOI do artigo publicado."}
        )
    pub = tcc.publicacoes[-1] if tcc.publicacoes else None
    if pub is None:
        pub = PublicacaoArtigo(
            tcc_id=tcc.id,
            tipo_veiculo=a.tipo_veiculo,
            veiculo=a.veiculo,
            doi=a.doi or None,
            qualis=a.qualis or None,
            situacao_atual=a.situacao,
        )
        db.add(pub)
        db.flush()
        tcc.publicacoes.append(pub)
        db.add(
            HistoricoPublicacao(
                publicacao_id=pub.id, situacao=a.situacao, data=date.today(), usuario_id=ator.id
            )
        )
        return
    if pub.situacao_atual != a.situacao:
        db.add(
            HistoricoPublicacao(
                publicacao_id=pub.id, situacao=a.situacao, data=date.today(), usuario_id=ator.id
            )
        )
    pub.tipo_veiculo, pub.veiculo, pub.situacao_atual = a.tipo_veiculo, a.veiculo, a.situacao
    pub.doi, pub.qualis = a.doi or None, a.qualis or None


def _mensagem_vinculo(o: Orientacao, tcc: Tcc) -> tuple[str, str]:
    """RBN03.06 CA-02: título e link de acesso, sem senha nem dados desnecessários (como a matrícula)."""
    papel = "orientador(a)" if o.papel == PAPEL_ORIENTADOR else "coorientador(a)"
    return (
        "SIGA UEA: pedido de orientação de TCC",
        f"Olá, {o.professor.nome}.\n\n{tcc.aluno.usuario.nome} indicou você como {papel} do TCC "
        f'"{tcc.titulo}".\n\nPara aceitar ou recusar, entre no sistema:\n{config.FRONTEND_URL}/orientacoes\n',
    )


def _mensagem_submissao(tcc: Tcc, orientador: Orientacao) -> tuple[str, str]:
    return (
        f"SIGA UEA: cadastro de TCC submetido ({tcc.protocolo})",
        f'Olá, {orientador.professor.nome}.\n\n{tcc.aluno.usuario.nome} submeteu o cadastro do TCC '
        f'"{tcc.titulo}", que você orienta. Protocolo: {tcc.protocolo}.\nA coordenação vai analisar o cadastro.'
        f"\n\n{config.FRONTEND_URL}/tccs/{tcc.id}\n",
    )


def _mensagem_resposta(o: Orientacao) -> tuple[str, str]:
    aluno = o.tcc.aluno.usuario
    if o.status == ACEITA:
        assunto, texto = "SIGA UEA: orientação aceita", f"{o.professor.nome} aceitou orientar o seu TCC."
    else:
        assunto = "SIGA UEA: orientação recusada"
        texto = (
            f"{o.professor.nome} recusou o pedido de orientação. Motivo: {o.motivo_recusa}\n"
            "Indique outro orientador para poder submeter o cadastro."
        )
    return assunto, f"Olá, {aluno.nome}.\n\n{texto}\n\n{config.FRONTEND_URL}/tccs/{o.tcc_id}?aba=orientacao\n"


NOME_RESULTADO = {"APROVADO": "aprovado", DEVOLVIDO: "devolvido para correção", "REPROVADO": "reprovado"}
PROXIMO_PASSO = {
    "APROVADO": "O orientador vai compor a banca e agendar a defesa. A aprovação do cadastro não aprova a defesa "
    "nem o artigo.",
    DEVOLVIDO: "Corrija o cadastro conforme o parecer e envie de novo. O protocolo é mantido.",
    "REPROVADO": "Procure a Coordenação.",
}


def mensagem_resultado(destinatario: Usuario, tcc: Tcc, a: AnaliseCadastro) -> tuple[str, str]:
    """DS-FL02 passo 13: resultado da análise com o parecer, para o aluno e o orientador (RBN04.05)."""
    parecer = f"\n\nParecer da Coordenação:\n{a.parecer}" if a.parecer else ""
    return (
        f"SIGA UEA: cadastro de TCC {NOME_RESULTADO[a.resultado]} ({tcc.protocolo})",
        f'Olá, {destinatario.nome}.\n\nA coordenação analisou o cadastro do TCC "{tcc.titulo}" '
        f"(protocolo {tcc.protocolo}). Resultado: {NOME_RESULTADO[a.resultado]}.{parecer}\n\n"
        f"{PROXIMO_PASSO[a.resultado]}\n\n{config.FRONTEND_URL}/tccs/{tcc.id}\n",
    )


def _reenviar_falhas(db: Session, tarefas: BackgroundTasks, tcc: Tcc) -> None:
    """RBN03.06 CA-03: o e-mail sobre o TCC que falhou volta para a fila na próxima ação sobre o TCC.

    Usa a mesma linha de notificação, então o reenvio não duplica o aviso nem o TCC. O texto é montado de
    novo a partir do TCC; se o vínculo mudou (pedido substituído ou respondido), o aviso antigo fica como está.
    """
    falhas = db.scalars(
        select(NotificacaoEmail).where(
            NotificacaoEmail.entidade == "tcc",
            NotificacaoEmail.entidade_id == tcc.id,
            NotificacaoEmail.status == "falha",
        )
    ).all()
    for n in falhas:
        mensagem = None
        if n.tipo == "VINCULO_ORIENTACAO":
            o = next((o for o in tcc.orientacoes if o.professor_id == n.usuario_id and o.status == PENDENTE
                      and o.encerrado_em is None), None)
            mensagem = o and _mensagem_vinculo(o, tcc)
        elif n.tipo == "CADASTRO_SUBMETIDO" and tcc.protocolo:
            orientador = _vinculo(tcc, PAPEL_ORIENTADOR)
            mensagem = orientador and _mensagem_submissao(tcc, orientador)
        elif n.tipo in ("ORIENTACAO_ACEITA", "ORIENTACAO_RECUSADA"):
            status = ACEITA if n.tipo == "ORIENTACAO_ACEITA" else RECUSADA
            o = next((o for o in reversed(tcc.orientacoes) if o.status == status), None)
            mensagem = o and _mensagem_resposta(o)
        elif n.tipo == "RESULTADO_ANALISE" and tcc.analises:  # DS-FL02 passo 16: fica para reenvio
            destinatario = db.get(Usuario, n.usuario_id)
            mensagem = mensagem_resultado(destinatario, tcc, tcc.analises[-1])
        if mensagem:
            n.status = "pendente"
            tarefas.add_task(email.processar, n.id, *mensagem)


def _aviso_vinculo(db: Session, tarefas: BackgroundTasks, o: Orientacao, tcc: Tcc) -> None:
    """RBN03.06, DS-FL01-B passo 18 e DS-FL03-B passo 12: o professor indicado recebe e-mail."""
    email.enfileirar(
        db, tarefas, o.professor, "VINCULO_ORIENTACAO", *_mensagem_vinculo(o, tcc), entidade="tcc", entidade_id=tcc.id
    )


def _registrar_vinculo(db, tarefas, tcc: Tcc, professor_id: int, papel: str, ator: Usuario) -> Orientacao:
    """DS-FL01-B passo 16 e DS-FL03-B passo 10: vínculo PENDENTE com data (RN16)."""
    o = Orientacao(tcc=tcc, professor_id=professor_id, papel=papel, status=PENDENTE)
    db.add(o)
    db.flush()
    auditoria.registrar(
        db,
        ator_id=ator.id,
        acao="indicar_orientacao",
        entidade="tcc",
        entidade_id=tcc.id,
        campo=papel.lower(),
        novo=o.professor.nome,
    )
    _aviso_vinculo(db, tarefas, o, tcc)
    return o


def _salvar_vinculo(db, tarefas, tcc: Tcc, papel: str, professor_id: int | None, ator: Usuario) -> None:
    """DS-FL01-B passos 15 e 16: troca o pendente; aceito só a coordenação substitui (FL03-C)."""
    atual = _vinculo(tcc, papel)
    if atual and atual.status in VIGENTES and atual.professor_id == professor_id:
        return
    if atual and atual.status == ACEITA:
        nome = "orientador" if papel == PAPEL_ORIENTADOR else "coorientador"
        raise ErroAPI(
            409, f"O {nome} já aceitou. A troca agora é feita pela coordenação.", campo=f"{nome}_id"
        )
    if atual and atual.status == PENDENTE:
        atual.status, atual.encerrado_em = "SUBSTITUIDA", agora()
        atual.justificativa_encerramento = "O aluno indicou outra pessoa antes da resposta."
    if professor_id:
        _registrar_vinculo(db, tarefas, tcc, professor_id, papel, ator)


def _palavras(tcc: Tcc, palavras: list[str]) -> None:
    tcc.palavras = [TccPalavraChave(ordem=i + 1, palavra=p) for i, p in enumerate(palavras)]


def criar(db: Session, tarefas: BackgroundTasks, aluno: Usuario, dados: TccSalvar) -> Tcc:
    m = _exigir_matriculado(db, aluno.id)  # passo 4 (RN05)
    turma = m.turma
    if db.scalar(select(Tcc.id).where(Tcc.aluno_id == aluno.id, Tcc.periodo_id == turma.periodo_id)):
        # alt "POST e já existe cadastro no período" (RN04)
        raise ErroAPI(409, "Você já tem um cadastro de TCC neste período letivo.", motivo="duplicado")
    _verificar_elegibilidade(db, dados.orientador_id, dados.coorientador_id)  # passo 13
    _area(db, dados.area_id)  # passo 5
    # RBN08.04 CA-05: o TCC2 é um cadastro novo (protocolo próprio) ligado ao TCC1, que não muda.
    # A ligação vem do servidor, não do formulário, para o aluno não apontar o TCC de outra pessoa.
    origem = tcc1_de_origem(db, aluno.id) if turma.disciplina == "TCC2" else None
    tcc = Tcc(  # passo 6: RASCUNHO, sem protocolo
        aluno_id=aluno.id,
        turma_id=turma.id,
        periodo_id=turma.periodo_id,
        etapa=turma.disciplina,
        modalidade=dados.modalidade,
        titulo=dados.titulo,
        subtitulo=dados.subtitulo or None,
        resumo=dados.resumo,
        area_id=dados.area_id,
        situacao=RASCUNHO,
        tcc_origem_id=origem.id if origem else None,
    )
    db.add(tcc)
    try:
        db.flush()
    except IntegrityError:  # dois "salvar" ao mesmo tempo: o índice único barra o segundo
        db.rollback()
        raise ErroAPI(
            409, "Você já tem um cadastro de TCC neste período letivo.", motivo="duplicado"
        ) from None
    _palavras(tcc, dados.palavras_chave)
    db.add(
        HistoricoSituacao(tcc_id=tcc.id, situacao_anterior=None, situacao_nova=RASCUNHO, usuario_id=aluno.id)
    )
    auditoria.registrar(
        db,
        ator_id=aluno.id,
        acao="criar_tcc",
        entidade="tcc",
        entidade_id=tcc.id,
        campo="titulo",
        novo=tcc.titulo,
    )
    db.flush()
    db.refresh(tcc)
    _salvar_artigo(db, tcc, dados, aluno)  # passo 9
    _salvar_vinculo(db, tarefas, tcc, PAPEL_ORIENTADOR, dados.orientador_id, aluno)  # passos 15 e 16
    _salvar_vinculo(db, tarefas, tcc, PAPEL_COORIENTADOR, dados.coorientador_id, aluno)
    _reenviar_falhas(db, tarefas, tcc)
    db.commit()
    db.refresh(tcc)
    return tcc


def atualizar(db: Session, tarefas: BackgroundTasks, aluno: Usuario, tcc_id: int, dados: TccSalvar) -> Tcc:
    _exigir_matriculado(db, aluno.id)  # passo 4 (RN05)
    tcc = _obter_do_aluno(db, tcc_id, aluno)  # passo 12 (RN07)
    if tcc.situacao not in EDITAVEIS:
        raise ErroAPI(409, "O cadastro não pode ser editado nesta situação.", motivo="nao_editavel")
    externo = _coorientador_externo(tcc)  # A19: o coorientador externo é da coordenação ou do orientador
    if externo is not None and dados.coorientador_id != externo.professor_id:
        raise ErroAPI(409, "O coorientador externo é informado e removido pela coordenação ou pelo orientador.",
                      campo="coorientador_id")
    coorientador_id = None if externo is not None else dados.coorientador_id
    _verificar_elegibilidade(db, dados.orientador_id, coorientador_id)  # passo 13
    _area(db, dados.area_id)  # passo 5
    # passos 6 e 14: atualizar mantém protocolo e parecer (RBN03.05); cada campo alterado vai para o log
    novos = {
        "titulo": dados.titulo,
        "subtitulo": dados.subtitulo or None,
        "resumo": dados.resumo,
        "area_id": dados.area_id,
        "modalidade": dados.modalidade,
    }
    for campo, valor in novos.items():
        if getattr(tcc, campo) != valor:
            auditoria.registrar(
                db,
                ator_id=aluno.id,
                acao="editar_tcc",
                entidade="tcc",
                entidade_id=tcc.id,
                campo=campo,
                anterior=getattr(tcc, campo),
                novo=valor,
            )
            setattr(tcc, campo, valor)
    antes = [p.palavra for p in tcc.palavras]
    if antes != dados.palavras_chave:
        auditoria.registrar(
            db,
            ator_id=aluno.id,
            acao="editar_tcc",
            entidade="tcc",
            entidade_id=tcc.id,
            campo="palavras_chave",
            anterior=", ".join(antes),
            novo=", ".join(dados.palavras_chave),
        )
        tcc.palavras.clear()
        db.flush()
        _palavras(tcc, dados.palavras_chave)
    tcc.atualizado_em = agora()
    _salvar_artigo(db, tcc, dados, aluno)  # passo 9
    _salvar_vinculo(db, tarefas, tcc, PAPEL_ORIENTADOR, dados.orientador_id, aluno)  # passos 15 e 16
    if externo is None:  # o vínculo do coorientador externo fica como está (A19)
        _salvar_vinculo(db, tarefas, tcc, PAPEL_COORIENTADOR, dados.coorientador_id, aluno)
    _reenviar_falhas(db, tarefas, tcc)
    db.commit()
    db.refresh(tcc)
    return tcc


# =================================================================== DS-FL01 · submeter


def gerar_protocolo(tcc: Tcc) -> str:
    """DS-FL01 passo 8: único por construção (ano do período + número do cadastro)."""
    return f"TCC-{tcc.periodo.codigo[:4]}-{tcc.id:05d}"


def submeter(db: Session, tarefas: BackgroundTasks, aluno: Usuario, tcc_id: int) -> SubmissaoOut:
    # passo 4, com trava de linha: dois cliques ao mesmo tempo não geram dois protocolos (RNF06)
    tcc = _obter_do_aluno(db, tcc_id, aluno, travar=True)
    if tcc.situacao == EM_ANALISE:  # repetição da solicitação: devolve o protocolo, nada é criado
        db.commit()
        return SubmissaoOut(
            protocolo=tcc.protocolo, situacao=tcc.situacao, aviso_pendente=False, tcc=para_saida(tcc)
        )
    if tcc.situacao not in EDITAVEIS:
        raise ErroAPI(409, "O TCC não pode ser submetido nesta situação.", motivo="nao_editavel")
    _exigir_matriculado(db, aluno.id)  # passo 5 (RN05)
    faltam = pendencias(tcc)  # passo 6 (E1) e RBN03.03
    if faltam:
        raise ErroAPI(422, "Ainda falta completar o cadastro.", campos_pendentes=faltam)
    anterior = tcc.situacao
    primeira = tcc.protocolo is None
    tcc.situacao = EM_ANALISE  # passo 7
    tcc.submetido_em = agora()
    tcc.atualizado_em = agora()
    if primeira:
        tcc.protocolo = gerar_protocolo(tcc)  # passos 8 e 9 (RBN03.04)
    db.add(
        HistoricoSituacao(
            tcc_id=tcc.id,
            situacao_anterior=anterior,
            situacao_nova=EM_ANALISE,
            usuario_id=aluno.id,
            observacao="Primeira submissão." if primeira else "Reenvio após devolução.",
        )
    )  # passo 10
    auditoria.registrar(
        db,
        ator_id=aluno.id,
        acao="submeter_tcc",
        entidade="tcc",
        entidade_id=tcc.id,
        campo="situacao",
        anterior=anterior,
        novo=EM_ANALISE,
    )
    if primeira:
        auditoria.registrar(
            db,
            ator_id=aluno.id,
            acao="gerar_protocolo",
            entidade="tcc",
            entidade_id=tcc.id,
            campo="protocolo",
            novo=tcc.protocolo,
        )
    # passos 12 e 13: aviso ao orientador, fora da requisição (RNF01 exclui o envio do tempo medido)
    orientador = _vinculo(tcc, PAPEL_ORIENTADOR)
    _reenviar_falhas(db, tarefas, tcc)
    email.enfileirar(
        db,
        tarefas,
        orientador.professor,
        "CADASTRO_SUBMETIDO",
        *_mensagem_submissao(tcc, orientador),
        entidade="tcc",
        entidade_id=tcc.id,
    )
    db.commit()
    db.refresh(tcc)
    return SubmissaoOut(
        protocolo=tcc.protocolo, situacao=tcc.situacao, aviso_pendente=True, tcc=para_saida(tcc)
    )


# =================================================================== consulta (RN07)


def _tccs_da_banca(usuario: Usuario):
    """Ids dos TCCs em que a pessoa está na banca de uma defesa não cancelada. O membro da banca vê o TCC
    para avaliá-lo, inclusive antes da defesa (decisão da equipe na SCRUM-77, opção (a), D4)."""
    return (
        select(Defesa.tcc_id)
        .join(BancaMembro, BancaMembro.defesa_id == Defesa.id)
        .where(BancaMembro.usuario_id == usuario.id, Defesa.situacao != CANCELADA)
    )


def _pode_ver(db: Session, usuario: Usuario, tcc: Tcc) -> bool:
    if usuario.externo is not None:  # pessoa externa: só o TCC de um acesso vigente (RBN01.12, RBN01.13)
        return tcc.id in acessos.tccs_do_escopo(usuario)
    if tcc.aluno_id == usuario.id or PERFIL_COORDENADOR in usuario.perfis:
        return True
    if any(o.professor_id == usuario.id for o in tcc.orientacoes):
        return True
    if tcc.turma.professor_id == usuario.id:  # professor responsável pela turma (RN24)
        return True
    return tcc.id in set(db.scalars(_tccs_da_banca(usuario)))  # membro da banca (SCRUM-77, D4)


def obter_para(db: Session, usuario: Usuario, tcc_id: int) -> Tcc:
    tcc = db.get(Tcc, tcc_id)
    if tcc is None or not _pode_ver(db, usuario, tcc):
        raise ErroAPI(404, "Cadastro de TCC não encontrado.")
    return tcc


@dataclass
class FiltroTcc:
    busca: str | None = None
    curso_id: int | None = None
    periodo_id: int | None = None
    orientador_id: int | None = None
    situacao: str | None = None


def _filtrar(consulta, f: FiltroTcc):
    """RBN05.03: a busca e os filtros só estreitam o conjunto que a pessoa já pode consultar."""
    termo = (f.busca or "").strip()
    if termo:
        alunos = select(Usuario.id).where(func.lower(Usuario.nome).contains(termo.lower(), autoescape=True))
        consulta = consulta.where(
            or_(
                func.lower(Tcc.titulo).contains(termo.lower(), autoescape=True),
                func.lower(Tcc.protocolo).contains(termo.lower(), autoescape=True),
                Tcc.aluno_id.in_(alunos),
            )
        )
    if f.curso_id is not None:
        consulta = consulta.where(Tcc.aluno_id.in_(select(Aluno.usuario_id).where(Aluno.curso_id == f.curso_id)))
    if f.periodo_id is not None:
        consulta = consulta.where(Tcc.periodo_id == f.periodo_id)
    if f.orientador_id is not None:
        orientados = select(Orientacao.tcc_id).where(
            Orientacao.papel == PAPEL_ORIENTADOR,
            Orientacao.professor_id == f.orientador_id,
            Orientacao.status.in_(VIGENTES),
        )
        consulta = consulta.where(Tcc.id.in_(orientados))
    if f.situacao:
        consulta = consulta.where(Tcc.situacao == f.situacao)
    return consulta


def listar_para(db: Session, usuario: Usuario, filtro: FiltroTcc | None = None) -> list[Tcc]:
    """RBN05.01: aluno vê os seus; orientador, os que orienta; professor, os da turma; coordenação, todos.
        O membro da banca vê os TCCs que avalia (SCRUM-77, D4); a pessoa externa, só os dos seus acessos vigentes."""
    consulta = select(Tcc).order_by(Tcc.atualizado_em.desc())
    if usuario.externo is not None:  # pessoa externa: só os TCCs dos acessos vigentes (RBN01.12, RBN01.13)
        consulta = consulta.where(Tcc.id.in_(acessos.tccs_do_escopo(usuario)))
    elif PERFIL_COORDENADOR not in usuario.perfis:
        consulta = (
            consulta.outerjoin(Orientacao, Orientacao.tcc_id == Tcc.id)
            .join(Turma, Turma.id == Tcc.turma_id)
            .where(
                or_(
                    Tcc.aluno_id == usuario.id,
                    Orientacao.professor_id == usuario.id,
                    Turma.professor_id == usuario.id,
                    Tcc.id.in_(_tccs_da_banca(usuario)),
                )
            )
            .distinct()
        )
    if filtro is not None:
        consulta = _filtrar(consulta, filtro)
    return list(db.scalars(consulta))


# =================================================================== DS-FL03 · orientação


def indicar(
    db: Session, tarefas: BackgroundTasks, aluno: Usuario, tcc_id: int, dados: IndicarOrientador
) -> Orientacao:
    """Indicar novo orientador (após recusa) ou o coorientador pela rota própria.

    Nenhuma tela usa esta rota: a tela de cadastro indica pelo PUT /tccs/{id} (nota no DS-FL03-B).
    """
    tcc = _obter_do_aluno(db, tcc_id, aluno)
    if tcc.situacao not in EDITAVEIS:
        raise ErroAPI(409, "O cadastro não pode ser editado nesta situação.", motivo="nao_editavel")
    outro = _vinculo(tcc, PAPEL_COORIENTADOR if dados.papel == PAPEL_ORIENTADOR else PAPEL_ORIENTADOR)
    outro_id = outro.professor_id if outro and outro.status in VIGENTES else None
    if dados.papel == PAPEL_ORIENTADOR:
        _verificar_elegibilidade(db, dados.professor_id, outro_id)  # DS-FL03-B passo 9 (E1)
    else:
        _verificar_elegibilidade(db, outro_id, dados.professor_id)
    atual = _vinculo(tcc, dados.papel)
    if atual and atual.status in VIGENTES:
        raise ErroAPI(
            409, "Já existe um vínculo pendente ou aceito para este papel.", motivo="vinculo_vigente"
        )
    o = _registrar_vinculo(db, tarefas, tcc, dados.professor_id, dados.papel, aluno)  # DS-FL03-B passos 10 a 13
    db.commit()
    return o


# =================================================================== DS-FL03-D · coorientador pela coordenação ou orientador

MOTIVO_MINIMO = 5  # como na remarcação e no cancelamento da defesa


def _coorientador_externo(tcc: Tcc) -> Orientacao | None:
    """O vínculo vigente do coorientador externo (RBN01.13), se houver."""
    atual = _vinculo(tcc, PAPEL_COORIENTADOR)
    return atual if atual and atual.status in VIGENTES and atual.professor.externo is not None else None


def _orientador_vigente(tcc: Tcc) -> Orientacao | None:
    return next((o for o in tcc.orientacoes if o.papel == PAPEL_ORIENTADOR and o.status == ACEITA
                 and o.encerrado_em is None), None)


def _exigir_coordenacao_ou_orientador(db: Session, usuario: Usuario, tcc_id: int) -> Tcc:
    """DS-FL03-D mensagem 3 (E2 da ficha 33, RN07): só a coordenação ou o orientador do TCC; os demais, 403."""
    tcc = db.get(Tcc, tcc_id)
    if tcc is None:
        raise ErroAPI(404, "Cadastro de TCC não encontrado.")
    orientador = _orientador_vigente(tcc)
    if PERFIL_COORDENADOR in usuario.perfis or (orientador is not None and orientador.professor_id == usuario.id):
        return tcc
    raise ErroAPI(403, "Só a coordenação ou o orientador do TCC informam ou removem o coorientador.")


def indicar_por_perfil(
    db: Session, tarefas: BackgroundTasks, usuario: Usuario, tcc_id: int, dados: IndicarOrientador
) -> Orientacao:
    """POST /tccs/{id}/orientacoes: o aluno indica um docente como antes (DS-FL03-B); a coordenação e o orientador
    informam o coorientador (DS-FL03-D). O aluno não informa coorientador externo (CT-01.13-06: 403)."""
    if PERFIL_ALUNO in usuario.perfis and PERFIL_COORDENADOR not in usuario.perfis:
        if dados.externo is not None:
            raise ErroAPI(403, "Só a coordenação ou o orientador do TCC informam o coorientador externo.")
        return indicar(db, tarefas, usuario, tcc_id, dados)
    return informar_coorientador(db, tarefas, usuario, tcc_id, dados)


def informar_coorientador(
    db: Session, tarefas: BackgroundTasks, usuario: Usuario, tcc_id: int, dados: IndicarOrientador
) -> Orientacao:
    """DS-FL03-D mensagens 2 a 12 (RBN01.13): externo → conta sem senha, acesso ao TCC, vínculo pendente, link de
    ativação e log; interno → só o vínculo, sem conta nova (CA-03)."""
    tcc = _exigir_coordenacao_ou_orientador(db, usuario, tcc_id)  # mensagem 3
    if dados.papel != PAPEL_COORIENTADOR:
        raise ErroAPI(422, "Por aqui a coordenação e o orientador informam só o coorientador.", campo="papel")
    atual = _vinculo(tcc, PAPEL_COORIENTADOR)
    if atual and atual.status in VIGENTES:
        raise ErroAPI(409, "Este TCC já tem coorientador. Remova o atual antes de informar outro.",
                      motivo="vinculo_vigente")
    orientador = _orientador_vigente(tcc)

    if dados.externo is None:  # [coorientador já cadastrado (interno)]
        _verificar_elegibilidade(db, orientador.professor_id if orientador else None, dados.professor_id)  # msg 11
        o = _registrar_vinculo(db, tarefas, tcc, dados.professor_id, PAPEL_COORIENTADOR, usuario)  # msg 12
        db.commit()
        return o

    externo = dados.externo  # [coorientador externo]
    pessoa_ = buscar_por_email(db, externo.email)  # mensagem 4
    if pessoa_ is not None and (pessoa_.externo is None or (orientador and pessoa_.id == orientador.professor_id)):
        raise ErroAPI(409, "Este e-mail já é de alguém da UEA. Para um docente, escolha-o em \"Docente da UEA\".",
                      campo="email")  # [e-mail do orientador ou de pessoa que já tem conta de outro perfil]
    if pessoa_ is None:
        pessoa_ = acessos.criar_externo(db, externo.nome, externo.email, externo.instituicao)  # mensagem 5
    acessos.conceder_coorientacao(db, usuario, pessoa_, tcc)  # mensagens 6 e 10
    o = Orientacao(tcc=tcc, professor_id=pessoa_.id, papel=PAPEL_COORIENTADOR, status=PENDENTE)  # mensagem 7
    db.add(o)
    db.flush()
    if pessoa_.senha_hash is not None:  # já ativou a conta antes (outra banca ou TCC): o aceite é agora (33-b)
        acessos.aceitar_coorientacoes(db, pessoa_)
    acessos.avisar_coorientador(db, tarefas, usuario, pessoa_, tcc)  # mensagens 8 e 9
    db.commit()
    db.refresh(o)
    return o


def encerrar_coorientacao(
    db: Session, usuario: Usuario, tcc_id: int, orientacao_id: int, dados: EncerrarOrientacao
) -> Orientacao:
    """DELETE /tccs/{id}/orientacoes/{orientacao_id} (DS-FL03-D mensagens 13 a 17, CA-04, RN16): encerra o vínculo
    com data e justificativa, preservando o histórico, e revoga o acesso do externo."""
    tcc = _exigir_coordenacao_ou_orientador(db, usuario, tcc_id)
    o = next((v for v in tcc.orientacoes if v.id == orientacao_id and v.papel == PAPEL_COORIENTADOR
              and v.encerrado_em is None), None)
    if o is None:
        raise ErroAPI(404, "Vínculo de coorientação não encontrado.")
    justificativa = (dados.justificativa or "").strip()
    if len(justificativa) < MOTIVO_MINIMO:
        raise ErroAPI(422, f"Informe a justificativa (pelo menos {MOTIVO_MINIMO} caracteres).", campo="justificativa")
    o.encerrado_em, o.justificativa_encerramento = agora(), justificativa  # mensagem 15
    if o.professor.externo is not None:
        acessos.revogar_coorientacao(db, usuario, o.professor, tcc)  # mensagem 16
    auditoria.registrar(  # mensagem 17
        db, ator_id=usuario.id, acao="encerrar_coorientacao", entidade="orientacao", entidade_id=o.id,
        campo="coorientador", anterior=o.professor.nome, novo=justificativa,
    )
    db.commit()
    db.refresh(o)
    return o


# =================================================================== DS-FL03-C · coordenação substitui o orientador


def substituir_orientador(
    db: Session, tarefas: BackgroundTasks, usuario: Usuario, tcc_id: int, dados: SubstituirOrientador
) -> Orientacao:
    """POST /tccs/{id}/orientacoes/substituicao (DS-FL03-C, RBN06.01 CA-04, RN16): só a coordenação troca o
    orientador. O vínculo anterior fica SUBSTITUIDA, com data e justificativa, no histórico; o novo nasce PENDENTE
    e precisa do aceite do docente (RBN06.03). O aluno, o orientador anterior e o novo recebem e-mail."""
    if PERFIL_COORDENADOR not in usuario.perfis:
        raise ErroAPI(403, "Só a coordenação substitui o orientador do TCC.")
    tcc = db.get(Tcc, tcc_id, with_for_update=True)  # mensagem 4
    if tcc is None:
        raise ErroAPI(404, "Cadastro de TCC não encontrado.")
    atual = _vinculo(tcc, PAPEL_ORIENTADOR)  # mensagem 5
    if atual is None or atual.status not in VIGENTES:
        raise ErroAPI(409, "Este TCC não tem orientador a substituir.")
    justificativa = (dados.justificativa or "").strip()
    if len(justificativa) < MOTIVO_MINIMO:  # [justificativa em branco]
        raise ErroAPI(400, f"Informe a justificativa (pelo menos {MOTIVO_MINIMO} caracteres).", campo="justificativa")
    if dados.professor_id == atual.professor_id:  # [igual ao atual]
        raise ErroAPI(422, "Escolha um orientador diferente do atual.", campo="professor_id")
    co = _vinculo(tcc, PAPEL_COORIENTADOR)
    _verificar_elegibilidade(db, dados.professor_id, co.professor_id if co and co.status in VIGENTES else None)  # 6
    anterior = atual.professor
    atual.status, atual.encerrado_em, atual.justificativa_encerramento = "SUBSTITUIDA", agora(), justificativa  # 7
    db.flush()
    novo = _registrar_vinculo(db, tarefas, tcc, dados.professor_id, PAPEL_ORIENTADOR, usuario)  # mensagem 8
    auditoria.registrar(  # mensagem 9
        db, ator_id=usuario.id, acao="substituir_orientador", entidade="orientacao", entidade_id=novo.id,
        campo="orientador", anterior=anterior.nome, novo=f"{novo.professor.nome}; justificativa: {justificativa}",
    )
    for pessoa_ in (tcc.aluno.usuario, anterior):  # mensagens 10 a 12 (o novo orientador recebe o pedido)
        email.enfileirar(
            db, tarefas, pessoa_, "SUBSTITUICAO_ORIENTADOR", "SIGA UEA: substituição de orientador",
            f"Olá, {pessoa_.nome}.\n\nA coordenação substituiu o orientador do TCC \"{tcc.titulo}\": "
            f"{anterior.nome} deixa a orientação e {novo.professor.nome} recebe o pedido para orientar o trabalho."
            f"\nJustificativa: {justificativa}\n\n{config.FRONTEND_URL}/tccs/{tcc.id}?aba=orientacao\n",
            entidade="tcc", entidade_id=tcc.id,
        )
    db.commit()
    db.refresh(novo)
    return novo


def listar_solicitacoes(db: Session, professor: Usuario, status: str | None) -> list[Orientacao]:
    """DS-FL03-A passo 4: vínculos do orientador, filtrados pelo status."""
    consulta = select(Orientacao).where(
        Orientacao.professor_id == professor.id, Orientacao.encerrado_em.is_(None)
    )
    if status:
        consulta = consulta.where(Orientacao.status == status)
    return list(db.scalars(consulta.order_by(Orientacao.solicitado_em.desc())))


def obter_solicitacao(db: Session, professor: Usuario, orientacao_id: int) -> Orientacao:
    o = db.get(Orientacao, orientacao_id)
    if o is None or o.professor_id != professor.id:  # RN07
        raise ErroAPI(404, "Solicitação de orientação não encontrada.")
    return o


def solicitacao_out(o: Orientacao) -> SolicitacaoOut:
    return SolicitacaoOut(
        id=o.id,
        papel=o.papel,
        status=o.status,
        solicitado_em=o.solicitado_em,
        respondido_em=o.respondido_em,
        motivo_recusa=o.motivo_recusa,
        tcc=para_saida(o.tcc),
    )


def responder(
    db: Session, tarefas: BackgroundTasks, professor: Usuario, orientacao_id: int, dados: RespostaOrientacao
) -> Orientacao:
    """DS-FL03: o orientador aceita ou recusa (RBN06.03)."""
    o = obter_solicitacao(db, professor, orientacao_id)  # passo 7
    if o.status != PENDENTE or o.encerrado_em is not None:
        raise ErroAPI(409, "Esta solicitação já foi respondida.", motivo="respondida")
    if dados.decisao == "RECUSAR" and not (dados.motivo or "").strip():
        raise ErroAPI(400, "Confira os campos destacados.", campos={"motivo": "Informe o motivo da recusa."})
    o.status = ACEITA if dados.decisao == "ACEITAR" else RECUSADA  # passo 8
    o.respondido_em = agora()
    o.motivo_recusa = dados.motivo if o.status == RECUSADA else None
    auditoria.registrar(
        db,
        ator_id=professor.id,
        acao="responder_orientacao",
        entidade="tcc",
        entidade_id=o.tcc_id,
        campo=o.papel.lower(),
        anterior=PENDENTE,
        novo=o.status,
    )
    aluno = o.tcc.aluno.usuario  # passo 10
    _reenviar_falhas(db, tarefas, o.tcc)
    email.enfileirar(  # passos 11 a 13
        db,
        tarefas,
        aluno,
        "ORIENTACAO_" + ("ACEITA" if o.status == ACEITA else "RECUSADA"),
        *_mensagem_resposta(o),
        entidade="tcc",
        entidade_id=o.tcc_id,
    )
    db.commit()
    return o


def avisos_pendentes(db: Session, tcc: Tcc) -> int:
    """Quantos e-mails sobre este TCC falharam e aguardam reenvio (RBN03.06)."""
    return len(
        list(
            db.scalars(
                select(NotificacaoEmail.id).where(
                    NotificacaoEmail.entidade == "tcc",
                    NotificacaoEmail.entidade_id == tcc.id,
                    NotificacaoEmail.status == "falha",
                )
            )
        )
    )
