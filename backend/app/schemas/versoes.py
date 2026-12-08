"""Formato da seção Documentos e versões do TCC (TEL09 · RBN07.01 a RBN07.04 · DS-FL14 e DS-FL14-A).

GET /tccs/{id}/documentos devolve as versões que quem consulta pode ver: todas para o aluno, a orientação e a
coordenação; só a versão para banca vigente para quem está na banca (RN08). O envio responde com a versão gravada.
"""

from typing import Literal

from pydantic import BaseModel

from app.schemas.tcc import PessoaOut
from app.schemas.usuario import DataHora

Finalidade = Literal["PRELIMINAR", "BANCA", "FINAL"]


class VersaoOut(BaseModel):
    id: int
    versao: int
    finalidade: Finalidade
    nome_arquivo: str
    tamanho_bytes: int
    sha256: str
    autor: PessoaOut
    enviado_em: DataHora


class DocumentosOut(BaseModel):
    tcc_id: int
    pode_enviar: bool  # aluno autor ou orientador (RBN07.01 CA-05)
    somente_banca: bool  # quem consulta só vê a versão para banca (RBN07.04 CA-02)
    versoes: list[VersaoOut]  # da mais recente para a mais antiga (RBN07.03)
