"""Documentos e versões do TCC (TEL09 · RBN07.01 a RBN07.04 · DS-FL14 e DS-FL14-A)."""

from fastapi import APIRouter, BackgroundTasks, Depends, Form, Response, UploadFile
from sqlalchemy.orm import Session

from app.anexo import anexo
from app.database import get_db
from app.deps import usuario_atual
from app.models import Usuario
from app.schemas.versoes import DocumentosOut, VersaoOut
from app.services import versoes

router = APIRouter(tags=["documentos do TCC"])


@router.get("/tccs/{tcc_id}/documentos", response_model=DocumentosOut)
def listar_documentos(
    tcc_id: int, db: Session = Depends(get_db, scope="function"), eu: Usuario = Depends(usuario_atual)
):
    """Versões que quem consulta pode ver: todas para o aluno, a orientação e a coordenação; só a versão para
    banca para a banca (RN08). 403 sem vínculo; 404 TCC inexistente."""
    return versoes.listar(db, eu, tcc_id)


@router.post("/tccs/{tcc_id}/documentos", response_model=VersaoOut, status_code=201)
def enviar_documento(
    tcc_id: int,
    arquivo: UploadFile,
    tarefas: BackgroundTasks,
    resposta: Response,
    finalidade: str | None = Form(None),
    db: Session = Depends(get_db, scope="function"),
    eu: Usuario = Depends(usuario_atual),
):
    """PDF do TCC (multipart: "arquivo" e "finalidade" PRELIMINAR, BANCA ou FINAL). 201 versão nova; 200 o mesmo
    arquivo já enviado para a finalidade; 400 sem finalidade ou vazio; 403 não é o aluno autor nem o orientador;
    413 acima de 20 MB; 415 não é PDF."""
    versao, criada = versoes.enviar(db, tarefas, eu, tcc_id, finalidade, arquivo)
    if not criada:
        resposta.status_code = 200
    return versao


@router.get("/tccs/{tcc_id}/documentos/{documento_id}/arquivo", response_class=Response,
            responses={200: {"content": {"application/pdf": {}}}})
def baixar_documento(
    tcc_id: int,
    documento_id: int,
    db: Session = Depends(get_db, scope="function"),
    eu: Usuario = Depends(usuario_atual),
):
    """O PDF da versão, conferido pelo SHA-256. 403 sem vínculo ou versão que não é para a banca; 404 inexistente;
    409 arquivo adulterado."""
    nome, conteudo = versoes.arquivo(db, eu, tcc_id, documento_id)
    return Response(content=conteudo, media_type="application/pdf",
                    headers={"Content-Disposition": anexo(nome)})
