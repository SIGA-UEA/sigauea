"""Documentos e versões do TCC (RAN07 · RBN07.01 a RBN07.04 · DS-FL14 e DS-FL14-A).

Cada envio concluído é uma nova versão do PDF, com finalidade (preliminar, para banca ou final), autor, data e
SHA-256; as anteriores ficam no histórico (RBN07.03). Arquivo inválido é recusado antes de qualquer gravação e não
substitui a versão vigente (RBN07.02, RN11). A versão final segue o fluxo das correções (RBN11.02), para que a
regra de prazo e de conclusão do TCC continue num lugar só.

Quem consulta (RN07, RN08): o aluno autor, a orientação aceita, o professor responsável pela turma e a coordenação
do núcleo veem todas as versões; quem está na banca de uma defesa não cancelada vê só a versão para banca mais
recente. Os demais recebem 403, também no endereço direto do arquivo (RBN07.04 CA-04). Enviam só o aluno autor e o
orientador (RBN07.01 CA-05).
"""

import hashlib
from dataclasses import dataclass

from fastapi import BackgroundTasks, UploadFile
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.erros import ErroAPI
from app.models import (
    ACEITA,
    FINALIDADE_BANCA,
    FINALIDADE_FINAL,
    FINALIDADES_DOCUMENTO,
    TAMANHO_MAXIMO_PDF,
    DocumentoTcc,
    Tcc,
    Usuario,
)
from app.schemas.versoes import DocumentosOut, VersaoOut
from app.services import auditoria, correcoes, documentos
from app.services.acesso_defesa import _coordenacao_do_nucleo, orientador_do_tcc
from app.services.tccs import _pode_ver, _tccs_da_banca
from app.services.turmas import pessoa

SEM_VINCULO = "Só o aluno, a orientação, a coordenação e a banca do TCC consultam os documentos."
SEM_ENVIO = "Só o aluno autor e o orientador enviam documentos do TCC."


@dataclass(frozen=True)
class Acesso:
    completo: bool  # todas as versões
    banca: bool  # só a versão para banca
    envia: bool


def _acesso(db: Session, usuario: Usuario, tcc: Tcc) -> Acesso:
    """O que a pessoa pode fazer com os documentos do TCC; 403 sem vínculo (DS-FL14-A, mensagem 3)."""
    if usuario.externo is not None and not _pode_ver(db, usuario, tcc):  # acesso limitado vencido ou de outro TCC
        raise ErroAPI(403, SEM_VINCULO)
    autor = tcc.aluno_id == usuario.id
    orientador = orientador_do_tcc(tcc, usuario)
    completo = (
        autor
        or any(o.professor_id == usuario.id and o.status == ACEITA and o.encerrado_em is None for o in tcc.orientacoes)
        or tcc.turma.professor_id == usuario.id
        or _coordenacao_do_nucleo(tcc, usuario)
    )
    banca = not completo and tcc.id in set(db.scalars(_tccs_da_banca(usuario)))
    if not (completo or banca):
        raise ErroAPI(403, SEM_VINCULO)
    return Acesso(completo=completo, banca=banca, envia=autor or orientador)


def _obter(db: Session, tcc_id: int, travar: bool = False) -> Tcc:
    tcc = db.get(Tcc, tcc_id, with_for_update=travar) if travar else db.get(Tcc, tcc_id)
    if tcc is None:
        raise ErroAPI(404, "Cadastro de TCC não encontrado.")
    return tcc


def _versao_out(d: DocumentoTcc) -> VersaoOut:
    return VersaoOut(
        id=d.id, versao=d.versao, finalidade=d.finalidade, nome_arquivo=d.nome_arquivo,
        tamanho_bytes=d.tamanho_bytes, sha256=d.sha256, autor=pessoa(d.autor), enviado_em=d.enviado_em,
    )


def _visiveis(db: Session, tcc: Tcc, acesso: Acesso) -> list[DocumentoTcc]:
    todas = list(db.scalars(
        select(DocumentoTcc).where(DocumentoTcc.tcc_id == tcc.id).order_by(DocumentoTcc.versao.desc())
    ))
    if acesso.completo:
        return todas  # DS-FL14-A, mensagem 4
    para_banca = [d for d in todas if d.finalidade == FINALIDADE_BANCA]  # mensagem 6 (RN08)
    return para_banca[:1]


def listar(db: Session, usuario: Usuario, tcc_id: int) -> DocumentosOut:
    """GET /tccs/{idTcc}/documentos (DS-FL14-A, mensagens 2 a 6)."""
    tcc = _obter(db, tcc_id)
    acesso = _acesso(db, usuario, tcc)
    return DocumentosOut(
        tcc_id=tcc.id, pode_enviar=acesso.envia, somente_banca=acesso.banca,
        versoes=[_versao_out(d) for d in _visiveis(db, tcc, acesso)],
    )


def _validar(nome: str, conteudo: bytes) -> None:
    """RBN07.02 e RN11 (DS-FL14, alternativas da mensagem 3): a extensão e o conteúdo, não só um deles."""
    if not nome.lower().endswith(".pdf"):
        raise ErroAPI(415, "Envie apenas arquivos PDF.", campo="arquivo")  # CA-01
    if not conteudo:
        raise ErroAPI(400, "O arquivo está vazio.", campo="arquivo")  # CA-03
    if len(conteudo) > TAMANHO_MAXIMO_PDF:
        raise ErroAPI(413, "O arquivo passa de 20 MB.", campo="arquivo")  # RBN07.01 CA-04
    if not conteudo.startswith(b"%PDF-"):
        raise ErroAPI(415, "O arquivo não é um PDF válido.", campo="arquivo")  # CA-02: pela assinatura do conteúdo


def enviar(
    db: Session, tarefas: BackgroundTasks, usuario: Usuario, tcc_id: int, finalidade: str | None, arquivo: UploadFile
) -> tuple[VersaoOut, bool]:
    """POST /tccs/{idTcc}/documentos (DS-FL14, mensagens 2 a 7). Devolve a versão e se ela foi criada agora
    (False quando o mesmo arquivo já tinha sido enviado para a finalidade: clique duplo ou reenvio, RBN07.03
    CA-04)."""
    if finalidade not in FINALIDADES_DOCUMENTO:
        raise ErroAPI(400, "Escolha a finalidade do documento.", campo="finalidade")  # RBN07.01 CA-02
    tcc = _obter(db, tcc_id, travar=True)  # um envio por vez numera as versões (RNF06)
    acesso = _acesso(db, usuario, tcc)
    if not acesso.envia:
        raise ErroAPI(403, SEM_ENVIO)  # RBN07.01 CA-05
    nome = (arquivo.filename or "").strip() or "documento.pdf"
    conteudo = arquivo.file.read(TAMANHO_MAXIMO_PDF + 1)
    _validar(nome, conteudo)  # nada é gravado antes daqui (RBN07.02 CA-04)

    if finalidade == FINALIDADE_FINAL:  # a versão final tem prazo e conclui o TCC: fluxo das correções (DS-FL07)
        arquivo.file.seek(0)
        correcoes.enviar_versao_final(db, tarefas, usuario, tcc_id, arquivo)
        final = db.scalar(
            select(DocumentoTcc).where(DocumentoTcc.tcc_id == tcc_id).order_by(DocumentoTcc.versao.desc()).limit(1)
        )
        return _versao_out(final), True

    sha256 = hashlib.sha256(conteudo).hexdigest()  # mensagem 4
    repetida = db.scalar(select(DocumentoTcc).where(  # mensagem 5: o mesmo arquivo para a mesma finalidade
        DocumentoTcc.tcc_id == tcc.id, DocumentoTcc.finalidade == finalidade, DocumentoTcc.sha256 == sha256))
    if repetida is not None:
        db.rollback()  # libera a trava sem gravar nada
        return _versao_out(repetida), False

    versao = (db.scalar(select(func.max(DocumentoTcc.versao)).where(DocumentoTcc.tcc_id == tcc.id)) or 0) + 1
    caminho = f"tccs/{tcc.id}/v{versao}-{finalidade.lower()}.pdf"
    documentos.gravar(caminho, conteudo)
    try:
        doc = DocumentoTcc(  # mensagem 6: versão n + 1; a anterior fica no histórico
            tcc_id=tcc.id, versao=versao, finalidade=finalidade, nome_arquivo=nome[:255],
            tamanho_bytes=len(conteudo), sha256=sha256, caminho=caminho, enviado_por=usuario.id,
        )
        db.add(doc)
        db.flush()
        auditoria.registrar(  # mensagem 7 (RBN07.03 CA-05)
            db, ator_id=usuario.id, acao="enviar_documento", entidade="documento_tcc", entidade_id=doc.id,
            campo="versao", novo=f"v{versao} {finalidade}; sha256 {sha256}",
        )
        db.commit()
    except Exception:
        db.rollback()
        documentos.apagar(caminho)  # envio que falha não deixa arquivo nem versão (RBN07.03 CA-02)
        raise
    db.refresh(doc)
    return _versao_out(doc), True


def arquivo(db: Session, usuario: Usuario, tcc_id: int, documento_id: int) -> tuple[str, bytes]:
    """GET /tccs/{idTcc}/documentos/{idDocumento}/arquivo (DS-FL14-A, mensagens 8 a 10): a mesma regra de
    vínculo e finalidade da lista vale no endereço direto; o SHA-256 é conferido ao ler (RBN07.04 CA-05)."""
    tcc = _obter(db, tcc_id)
    acesso = _acesso(db, usuario, tcc)
    doc = db.get(DocumentoTcc, documento_id)
    if doc is None or doc.tcc_id != tcc.id:
        raise ErroAPI(404, "Documento não encontrado.")
    if doc not in _visiveis(db, tcc, acesso):
        raise ErroAPI(403, "Este documento não está disponível para a banca.")  # RBN07.04 CA-02
    return doc.nome_arquivo, documentos.ler(doc.caminho, doc.sha256)
