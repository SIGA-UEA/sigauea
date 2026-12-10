import { NextResponse, type NextRequest } from "next/server";

// Atalho de navegação: quem não tem o cookie de sessão nem chega a abrir uma
// página interna. A proteção de verdade está na API, que confere a sessão em
// toda rota (o cookie pode existir e já estar expirado).
export function proxy(request: NextRequest) {
  const logado = request.cookies.has("siga_sessao");

  // A raiz não tem conteúdo próprio: leva ao painel ou ao login.
  if (request.nextUrl.pathname === "/") {
    return NextResponse.redirect(new URL(logado ? "/inicio" : "/entrar", request.url));
  }
  if (!logado) {
    // A Ajuda do menu fica dentro do sistema; sem login, quem chega nela vai para a ajuda de acesso.
    const destino = request.nextUrl.pathname.startsWith("/ajuda") ? "/entrar/ajuda" : "/entrar";
    return NextResponse.redirect(new URL(destino, request.url));
  }
}

export const config = {
  matcher: ["/", "/inicio/:path*", "/usuarios/:path*", "/perfil/:path*", "/tccs/:path*", "/orientacoes/:path*", "/turmas/:path*", "/analise/:path*", "/agenda/:path*", "/instrumento-avaliacao/:path*", "/indicadores/:path*", "/ideias/:path*", "/ajuda/:path*"],
};
