"""Cabeçalho Content-Disposition dos arquivos baixados (RFC 6266).

Cabeçalho HTTP só aceita latin-1: um nome com acento ("Monografia_João.pdf") quebrava a resposta com erro 500.
Vai um nome ASCII de reserva, para navegadores antigos, e o nome real em UTF-8 (filename*).
"""

import unicodedata
from urllib.parse import quote


def anexo(nome: str, disposicao: str = "attachment") -> str:
    reserva = unicodedata.normalize("NFKD", nome).encode("ascii", "ignore").decode().replace('"', "").strip()
    return f"{disposicao}; filename=\"{reserva or 'documento.pdf'}\"; filename*=UTF-8''{quote(nome)}"
