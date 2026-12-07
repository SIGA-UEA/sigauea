// Página de ajuda (IHC-12): primeiro acesso e senha, passo a passo por perfil, glossário e contato.
// Fica fora de (publico) e de (sistema) porque abre com e sem login: pelo item "Ajuda" do menu e pelo link do login.
// Os textos seguem os fluxos do Documento de Sequência e os nomes de botões e abas que aparecem nas telas.

import Link from "next/link";
import { cookies } from "next/headers";
import { Suspense } from "react";
import { Marca } from "@/components/marca";
import { Icone } from "@/components/icone";

export const metadata = { title: "Ajuda · SIGA UEA" };

type Passo = React.ReactNode;
type PerfilAjuda = { id: string; titulo: string; resumo: string; passos: Passo[] };

const PERFIS: PerfilAjuda[] = [
  {
    id: "aluno",
    titulo: "Aluno",
    resumo: "Do cadastro do TCC à versão final.",
    passos: [
      <>
        Confira em <b>Minha turma</b> se você está na turma de TCC com a situação <b>Matriculado</b>. Quem inclui o
        aluno na turma é a coordenação; sem a matrícula, o cadastro não pode ser enviado.
      </>,
      <>
        Em <b>Meu TCC</b>, clique em <b>Cadastrar TCC</b>. Preencha título, área, modalidade e resumo, escolha o
        orientador (o coorientador é opcional) e envie o PDF. Dá para salvar e voltar depois em{" "}
        <b>Continuar cadastro</b>.
      </>,
      <>
        Clique em <b>Enviar para análise</b>. O sistema gera o <b>protocolo</b> do TCC e avisa o orientador por e-mail.
      </>,
      <>
        Acompanhe a situação em <b>Meu TCC</b>. Se o cadastro for <b>Devolvido para correção</b>, leia o parecer da
        coordenação, corrija e envie de novo: o protocolo continua o mesmo. Se o orientador recusar o pedido, escolha
        outro em <b>Continuar cadastro</b>.
      </>,
      <>
        Com o cadastro aprovado, envie o PDF com a finalidade <b>para banca</b> na aba{" "}
        <b>Documentos e correções</b>. A defesa é agendada pelo orientador (em Sistemas de Informação, pelo professor
        da disciplina), e você recebe os avisos por e-mail.
      </>,
      <>
        Depois da defesa, o resultado aparece na aba <b>Avaliação e resultado</b>. Se a banca pedir correções, vá em{" "}
        <b>Documentos e correções</b>, clique em <b>Dar anuência</b>, faça os ajustes, clique em{" "}
        <b>Marcar como atendida</b> em cada correção e envie a versão final. O TCC é concluído quando todas as
        correções forem aprovadas.
      </>,
      <>
        Na modalidade artigo, registre o veículo e a situação editorial do artigo na aba <b>Resumo</b> do TCC.
      </>,
      <>
        Ainda sem tema? Em <b>Ideias de TCC</b>, clique em <b>Nova proposta</b> e envie a ideia a professores ou a uma
        área de interesse. A proposta não é um cadastro de TCC e não gera protocolo.
      </>,
    ],
  },
  {
    id: "orientador",
    titulo: "Orientador",
    resumo: "Pedidos de orientação, banca, defesa e resultado.",
    passos: [
      <>
        Em <b>Orientações</b>, responda aos pedidos: <b>Aceitar orientação</b> ou <b>Recusar</b>, com o motivo. O
        aluno é avisado por e-mail.
      </>,
      <>
        Na aba <b>Orientação</b> do TCC, informe o coorientador, se houver. Coorientador de fora da UEA recebe uma
        conta limitada, que só vê esse TCC.
      </>,
      <>
        Na aba <b>Banca e defesa</b>, monte a banca: orientador, 2 avaliadores e, se quiser, coorientador e suplente.
        Depois clique em <b>Agendar defesa</b>, informe data, horário, formato e local ou link, e confirme. Os
        convites saem por e-mail.
      </>,
      <>
        Para divulgar a defesa, use <b>Publicar na agenda</b>. Retirar da agenda não cancela a defesa.
      </>,
      <>
        Na aba <b>Avaliação e resultado</b>, lance a sua avaliação. Depois que todos os avaliadores enviarem, clique
        em <b>Confirmar resultado</b>. Depois, na aba <b>Documentos e correções</b>, gere a ata e emita os
        certificados da banca.
      </>,
      <>
        Na aba <b>Resumo</b> do TCC, você também cadastra tarefas com prazo e atualiza a situação. Desistência pede
        data e motivo. A presença dos ouvintes e as ocorrências da defesa ficam na aba <b>Banca e defesa</b>.
      </>,
    ],
  },
  {
    id: "professor",
    titulo: "Professor da disciplina",
    resumo: "Turmas, correções e acompanhamento.",
    passos: [
      <>
        Em <b>Minhas turmas</b>, veja os alunos de cada turma e o TCC de cada um. Ao fim do período, use{" "}
        <b>Encerrar turma</b>; a turma só encerra quando nenhum aluno estiver com a situação Matriculado.
      </>,
      <>
        Na aba <b>Documentos e correções</b> dos TCCs da sua turma, aprove ou devolva cada correção marcada como
        atendida pelo aluno. Também é ali que você decide sobre a entrega com atraso e altera o prazo da versão final.
      </>,
      <>Em Sistemas de Informação, é o professor da disciplina que agenda a defesa, na aba Banca e defesa.</>,
      <>
        Em <b>Ideias de TCC</b>, leia e comente as propostas enviadas a você ou à sua área de interesse. Mantenha as
        suas áreas atualizadas em <b>Meu perfil</b>.
      </>,
    ],
  },
  {
    id: "coordenacao",
    titulo: "Coordenação",
    resumo: "Usuários, turmas, análise dos cadastros e instrumento.",
    passos: [
      <>
        Em <b>Usuários e perfis</b>, cadastre docentes e alunos: a pessoa recebe por e-mail o link de ativação. Ali
        também dá para editar, inativar, reativar, <b>Reenviar ativação</b> e cuidar das áreas de interesse.
      </>,
      <>
        Em <b>Turmas</b>, cadastre o período letivo e a turma, inclua os alunos e mude a situação da matrícula quando
        preciso. A matrícula não é excluída: muda de situação.
      </>,
      <>
        Em <b>Análise de cadastros</b>, abra cada cadastro em análise, confira os dados e o PDF e escolha aprovar,
        devolver para correção ou reprovar. Devolver e reprovar pedem um parecer.
      </>,
      <>
        Em <b>Instrumento de avaliação</b>, ajuste critérios, pesos e conceitos. Os pesos fecham 7,0 na escrita e 3,0
        na oral; as defesas já avaliadas continuam na versão antiga.
      </>,
      <>
        Em <b>Indicadores</b>, acompanhe os números do núcleo e gere o relatório em PDF.
      </>,
    ],
  },
  {
    id: "banca",
    titulo: "Membro da banca",
    resumo: "Leitura do trabalho e avaliação.",
    passos: [
      <>O convite chega por e-mail, com a data e o local ou link da defesa. Um dia antes, chega um lembrete.</>,
      <>
        Em <b>TCCs</b>, abra o trabalho. Na aba <b>Documentos e correções</b> fica a versão para a banca.
      </>,
      <>
        Na aba <b>Avaliação e resultado</b>, escolha o conceito e a nota de cada critério e escreva o parecer. Você
        pode salvar como rascunho; quando terminar, clique em <b>Enviar avaliação</b>.
      </>,
      <>
        Se a banca exigir ajustes, registre cada correção com a descrição e o prazo, na aba{" "}
        <b>Documentos e correções</b>.
      </>,
    ],
  },
  {
    id: "externo",
    titulo: "Convidado externo",
    resumo: "Membro de banca ou coorientador de fora da UEA.",
    passos: [
      <>
        A sua conta é limitada: ela é criada quando você é convidado, e você define a senha pelo link de ativação
        recebido por e-mail.
      </>,
      <>
        Você vê só o trabalho para o qual foi convidado. Membro de banca avalia como descrito acima; coorientador
        acompanha e comenta o TCC.
      </>,
      <>O acesso termina quando acaba o vínculo (a defesa, para a banca). O histórico do trabalho é mantido.</>,
    ],
  },
];

type Termo = { termo: string; significado: React.ReactNode };

const GLOSSARIO: { titulo: string; termos: Termo[] }[] = [
  {
    titulo: "TCC e cadastro",
    termos: [
      {
        termo: "Protocolo",
        significado:
          "Código do TCC, no formato TCC-AAAA-nnnnn, gerado no primeiro envio para análise. Continua o mesmo nos reenvios. Informe o protocolo ao pedir ajuda.",
      },
      { termo: "TCC1 e TCC2", significado: "As duas etapas do trabalho. O cadastro do TCC2 pode vir preenchido com os dados do TCC1." },
      { termo: "Modalidade", significado: "Monografia ou artigo." },
      {
        termo: "Versões do documento",
        significado:
          "Cada PDF enviado vira uma nova versão, com a finalidade: preliminar, para banca ou final. Só PDF, de até 20 MB.",
      },
    ],
  },
  {
    titulo: "Situação do TCC",
    termos: [
      { termo: "Rascunho", significado: "O cadastro foi salvo, mas ainda não foi enviado para análise." },
      { termo: "Em análise", significado: "Enviado; aguardando a decisão da coordenação." },
      { termo: "Aprovado", significado: "Cadastro aprovado. Ainda não quer dizer defesa aprovada." },
      {
        termo: "Devolvido para correção",
        significado: "A coordenação pediu ajustes no cadastro. Leia o parecer, corrija e envie de novo.",
      },
      { termo: "Reprovado", significado: "Cadastro reprovado, com o parecer da coordenação." },
      {
        termo: "Concluído",
        significado: "Resultado confirmado, correções aprovadas e versão final enviada.",
      },
      {
        termo: "Desistência",
        significado: "O aluno desistiu do trabalho. Registrada com data e motivo, em qualquer etapa.",
      },
    ],
  },
  {
    titulo: "Orientação, defesa e correções",
    termos: [
      {
        termo: "Pedido de orientação",
        significado: "Aguardando resposta, Aceita, Recusada ou Substituída (quando a coordenação troca o orientador).",
      },
      {
        termo: "Resultado da defesa",
        significado: "Aprovado, aprovado com correções ou reprovado. É separado da situação do cadastro.",
      },
      {
        termo: "Correção",
        significado:
          "Pendente, Atendida pelo aluno, Aprovada ou Devolvida ao aluno. Marcar como atendida não é o mesmo que aprovar.",
      },
      { termo: "Suplente", significado: "Membro da banca que só avalia se for convocado no lugar de um avaliador." },
    ],
  },
  {
    titulo: "Turma e artigo",
    termos: [
      {
        termo: "Situação da matrícula",
        significado: "Matriculado, Desistente, Aprovado ou Reprovado. Só quem está Matriculado envia o cadastro.",
      },
      {
        termo: "Situação editorial",
        significado: "Do artigo: Submetido, Em revisão, Aceito, Recusado ou Publicado. É separada da situação do TCC.",
      },
    ],
  },
];

export default function PaginaAjuda() {
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-borda bg-superficie px-3 sm:px-5">
        <Link href="/" className="rounded-lg">
          <Marca />
        </Link>
        <div className="ml-auto">
          <Suspense fallback={null}>
            <LinkDeVolta />
          </Suspense>
        </div>
      </header>

      <main className="mx-auto flex w-full max-w-3xl flex-col gap-8 px-4 py-6 sm:px-6 sm:py-8">
        <div>
          <h1 className="text-2xl font-semibold">Ajuda</h1>
          <p className="mt-1 text-sm text-suave">
            Como usar o SIGA UEA: primeiro acesso, o passo a passo de cada perfil e o significado das situações.
          </p>
          <nav aria-label="Nesta página" className="mt-4 flex flex-wrap gap-2 text-sm">
            {[
              ["#acesso", "Primeiro acesso e senha"],
              ["#perfis", "Passo a passo por perfil"],
              ["#glossario", "Glossário"],
              ["#contato", "Contato"],
            ].map(([href, rotulo]) => (
              <a
                key={href}
                href={href}
                className="rounded-full border border-borda bg-superficie px-3 py-1 font-medium text-azul-forte hover:bg-azul-claro"
              >
                {rotulo}
              </a>
            ))}
          </nav>
        </div>

        <Secao id="acesso" titulo="Primeiro acesso e senha">
          <ul className="flex list-disc flex-col gap-2 pl-5 text-sm">
            <li>
              A conta é criada pela coordenação. Você recebe por e-mail um <b>link de ativação</b>, que vale por 48
              horas, e nele define a sua senha.
            </li>
            <li>
              A senha precisa ter no mínimo 8 caracteres, com ao menos uma letra maiúscula, um número e um caractere
              especial.
            </li>
            <li>
              O link de ativação venceu? Peça à coordenação para <b>reenviar a ativação</b>.
            </li>
            <li>
              Esqueceu a senha? Na tela de entrada, clique em <b>Esqueci minha senha</b>. O link de recuperação vale
              por 10 minutos.
            </li>
            <li>Depois de 3 tentativas erradas seguidas, a conta fica bloqueada por 15 minutos.</li>
            <li>A sessão termina depois de 60 minutos sem uso. É só entrar de novo.</li>
            <li>O acesso do aluno termina 7 dias depois da conclusão do TCC2. O histórico do TCC é mantido.</li>
          </ul>
        </Secao>

        <Secao id="perfis" titulo="Passo a passo por perfil">
          <p className="text-sm text-suave">
            Cada pessoa vê no menu só o que o seu perfil pode usar. Quem tem mais de um perfil segue mais de um roteiro.
          </p>
          <div className="flex flex-col gap-2">
            {PERFIS.map((p) => (
              <details key={p.id} className="group rounded-xl border border-borda bg-superficie">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 [&::-webkit-details-marker]:hidden">
                  <span className="flex-1">
                    <span className="block font-medium">{p.titulo}</span>
                    <span className="block text-sm text-suave">{p.resumo}</span>
                  </span>
                  <Icone nome="seta" className="size-5 text-suave transition-transform group-open:rotate-90" />
                </summary>
                <ol className="flex list-decimal flex-col gap-2 border-t border-borda py-4 pr-5 pl-10 text-sm">
                  {p.passos.map((passo, i) => (
                    <li key={i}>{passo}</li>
                  ))}
                </ol>
              </details>
            ))}
          </div>
        </Secao>

        <Secao id="glossario" titulo="Glossário">
          <div className="flex flex-col gap-5">
            {GLOSSARIO.map((g) => (
              <div key={g.titulo}>
                <h3 className="mb-2 font-medium">{g.titulo}</h3>
                <dl className="divide-y divide-borda rounded-xl border border-borda bg-superficie text-sm">
                  {g.termos.map((t) => (
                    <div key={t.termo} className="grid gap-1 px-5 py-3 sm:grid-cols-[12rem_1fr] sm:gap-4">
                      <dt className="font-medium">{t.termo}</dt>
                      <dd className="text-suave">{t.significado}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        </Secao>

        <Secao id="contato" titulo="Contato">
          <p className="text-sm">
            Não achou o que procurava ou algo está bloqueado? <b>Procure a coordenação do NUCOMP.</b> Ao pedir ajuda,
            informe o protocolo do TCC, se houver, e o que aparece na tela.
          </p>
        </Secao>
      </main>
    </div>
  );
}

function Secao({ id, titulo, children }: { id: string; titulo: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-titulo`} className="flex scroll-mt-20 flex-col gap-3">
      <h2 id={`${id}-titulo`} className="text-lg font-semibold">
        {titulo}
      </h2>
      {children}
    </section>
  );
}

// Com sessão, volta para o sistema; sem sessão, leva ao login. Só olha se o cookie existe, como o proxy.ts:
// quem decide se a sessão ainda vale é a API, quando a pessoa clicar.
async function LinkDeVolta() {
  const logado = (await cookies()).has("siga_sessao");
  return (
    <Link
      href={logado ? "/inicio" : "/entrar"}
      className="flex h-10 items-center gap-1.5 rounded-full px-3 text-sm font-medium text-azul-forte hover:bg-azul-claro"
    >
      {logado ? (
        <>
          <Icone nome="voltar" className="size-4" /> Voltar ao sistema
        </>
      ) : (
        "Entrar"
      )}
    </Link>
  );
}
