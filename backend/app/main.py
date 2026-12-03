from fastapi import APIRouter, FastAPI

from app.erros import registrar_tratadores
from app.routes import (
    acompanhamento,
    agenda,
    areas,
    auth,
    avaliacao,
    cadastros,
    catalogo,
    correcoes,
    defesas,
    documentos,
    health,
    ideias,
    indicadores,
    instrumento,
    ocorrencias,
    perfil,
    publicacao,
    resultado,
    tarefas,
    tccs,
    turmas,
    usuarios,
    versoes,
)

app = FastAPI(
    title="SIGA UEA API",
    description="API para gestão de Trabalhos de Conclusão de Curso da UEA.",
    version="0.1.0",
)
registrar_tratadores(app)

app.include_router(health.router)

# Todas as rotas de negócio ficam sob /api/v1 (contrato das fichas das histórias).
v1 = APIRouter(prefix="/api/v1")
v1.include_router(auth.router)
# antes de usuarios: /usuarios/me não é /usuarios/{id}
v1.include_router(perfil.router)
v1.include_router(usuarios.router)
# antes de catalogo: /areas/gestao não é a lista simples
v1.include_router(areas.router)
v1.include_router(catalogo.router)
v1.include_router(turmas.router)
# /tccs/formulario antes de /tccs/{id} (ordem no arquivo)
v1.include_router(tccs.router)
v1.include_router(acompanhamento.router)  # situação, histórico e tarefas do TCC (RAN05)
v1.include_router(cadastros.router)
v1.include_router(defesas.router)  # banca e defesa (RAN09)
v1.include_router(agenda.router)  # agenda de apresentações (RAN14)
v1.include_router(instrumento.router)  # instrumento de avaliação (RBN10.01)
v1.include_router(ocorrencias.router)  # ocorrências, ouvintes e declaração de horas (RBN09.10)
v1.include_router(resultado.router)  # consolidação da nota final (RBN09.11)
v1.include_router(documentos.router)  # ata, Folha de Aprovação e certificados (RBN09.14 a RBN09.17)
v1.include_router(correcoes.router)  # correções, versão final e conclusão do TCC (RBN11.01 a RBN11.04)
v1.include_router(versoes.router)  # documentos e versões do TCC (RBN07.01 a RBN07.04)
v1.include_router(ideias.router)  # ideias de TCC (RBN02.01 e RBN02.02)
v1.include_router(publicacao.router)  # publicação do artigo (RBN12.01 a RBN12.03)
v1.include_router(indicadores.router)  # indicadores gerenciais (RBN13.01 e RBN13.02)
v1.include_router(avaliacao.router)  # avaliação da defesa (RBN10.02 a RBN10.05)
v1.include_router(tarefas.router)  # rotinas agendadas: lembrete da defesa (RBN09.06)
app.include_router(v1)
