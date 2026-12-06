// IHC-21: repete por extenso, logo abaixo do campo, a data (e o horário) escolhida, para a pessoa conferir antes de
// enviar. O seletor de data muda de navegador para navegador, e errar a data de uma defesa custa caro.
// Exemplo: "sábado, 12 de dezembro de 2026, das 14h00 às 14h20".

const hora = (h: string) => h.slice(0, 5).replace(":", "h");

export function porExtenso(data: string, inicio?: string, fim?: string): string | null {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data);
  if (!partes) return null;
  const [, a, m, d] = partes.map(Number);
  const dia = new Date(a, m - 1, d); // data local, sem o fuso deslocar o dia
  if (dia.getMonth() !== m - 1) return null;
  let texto = dia.toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  if (inicio && fim) texto += `, das ${hora(inicio)} às ${hora(fim)}`;
  else if (inicio) texto += `, às ${hora(inicio)}`;
  return texto;
}

export function DataPorExtenso({ data, inicio, fim }: { data: string; inicio?: string; fim?: string }) {
  const texto = porExtenso(data, inicio, fim);
  // aria-live: o leitor de tela anuncia a data por extenso quando ela muda
  return (
    <p aria-live="polite" className="text-sm text-suave">
      {texto}
    </p>
  );
}
