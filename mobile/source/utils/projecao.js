// Cálculo da projeção (sem dependência de React Native, para poder ser testado)

export const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

// favoravel: sentido em que a variação é boa ("alta" = subir é bom, "queda" = cair é bom)
// negativo: o valor pode ser negativo (resultado/lucro); nos demais a projeção nunca fica abaixo de zero
export const LINHAS = [
  { campo: "receita_bruta", titulo: "Receita bruta", favoravel: "alta" },
  { campo: "receita_liquida", titulo: "Receita líquida", favoravel: "alta" },
  { campo: "custos", titulo: "Custos", favoravel: "queda" },
  { campo: "despesas_operacionais", titulo: "Despesas operacionais", favoravel: "queda" },
  { campo: "gastos", titulo: "Gastos totais", favoravel: "queda" },
  { campo: "resultado_operacional", titulo: "Resultado operacional", favoravel: "alta", negativo: true },
  { campo: "lucro_liquido", titulo: "Lucro líquido", favoravel: "alta", negativo: true, destaque: true },
];

// Grupos do DRE considerados "gastos" (deduções da receita ficam de fora, pois reduzem a receita)
export const GRUPOS_GASTO = [
  "custos",
  "despesas_operacionais",
  "despesas_financeiras",
  "impostos_sobre_lucro",
];

export function dataLocal(data) {
  const ano = data.getFullYear();
  const mes = String(data.getMonth() + 1).padStart(2, "0");
  const dia = String(data.getDate()).padStart(2, "0");
  return `${ano}-${mes}-${dia}`;
}

export function rotuloMes(data) {
  return `${MESES[data.getMonth()]}/${String(data.getFullYear()).slice(2)}`;
}

// Do mais antigo ao mais recente: `qtd` meses completos + o mês atual (parcial)
export function gerarPeriodos(qtd, hoje = new Date()) {
  const base = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
  const periodos = [];
  for (let i = qtd; i >= 0; i--) {
    const inicio = new Date(base.getFullYear(), base.getMonth() - i, 1);
    const fim = new Date(inicio.getFullYear(), inicio.getMonth() + 1, 0);
    periodos.push({
      rotulo: rotuloMes(inicio),
      inicio: dataLocal(inicio),
      fim: dataLocal(fim),
      parcial: i === 0,
    });
  }
  return periodos;
}

// Regressão linear simples (mínimos quadrados): valores em x = 0..n-1, estima em xAlvo
export function regressaoLinear(valores, xAlvo) {
  const n = valores.length;
  if (n === 0) return 0;
  if (n === 1) return valores[0];
  const mediaX = (n - 1) / 2;
  const mediaY = valores.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  valores.forEach((y, x) => {
    num += (x - mediaX) * (y - mediaY);
    den += (x - mediaX) ** 2;
  });
  const inclinacao = den === 0 ? 0 : num / den;
  return mediaY + inclinacao * (xAlvo - mediaX);
}

export function extrairGastos(dre) {
  const categorias = {};
  let total = 0;
  GRUPOS_GASTO.forEach((grupo) => {
    total += Number(dre[grupo] || 0);
    (dre.por_categoria?.[grupo] || []).forEach((item) => {
      categorias[item.categoria] =
        (categorias[item.categoria] || 0) + Number(item.total || 0);
    });
  });
  return { total, categorias };
}

// Variação percentual entre dois meses; null quando não há base de comparação
export function variacaoPercentual(atual, anterior) {
  if (!anterior) return null;
  return ((atual - anterior) / Math.abs(anterior)) * 100;
}

// alvo: "atual" | "proximo" | null (automático)
export function montarProjecao(periodos, dres, hoje = new Date(), alvo = null) {
  const historico = periodos.map((p, i) => {
    const dre = dres[i] || {};
    const gastos = extrairGastos(dre);
    const valores = {};
    LINHAS.forEach(({ campo }) => {
      valores[campo] = campo === "gastos" ? gastos.total : Number(dre[campo] || 0);
    });
    return { ...p, valores, gastos };
  });

  const temDados = (m) =>
    m.valores.receita_bruta !== 0 ||
    m.valores.custos !== 0 ||
    m.valores.despesas_operacionais !== 0;

  const atualBruto = historico.find((m) => m.parcial) || null;
  const atualTemDados = !!atualBruto && temDados(atualBruto);
  // Automático: se o mês atual ainda não tem lançamentos, ele próprio é o mês projetado
  // (ex.: hoje é 1º de dezembro); se já tem (em andamento), o alvo é o mês seguinte.
  const alvoEhMesAtual = alvo === "atual" ? true : alvo === "proximo" ? false : !atualTemDados;
  // Só existe como "mês pulado" quando o alvo é o mês seguinte
  const atual = alvoEhMesAtual ? null : atualBruto;

  // Só meses completos entram no cálculo; descarta meses vazios do início
  let completos = historico.filter((m) => !m.parcial);
  const primeiro = completos.findIndex(temDados);
  completos = primeiro === -1 ? [] : completos.slice(primeiro);

  // Alvo = mês atual: vem logo após o último mês completo (x = n).
  // Alvo = mês seguinte: o mês atual (incompleto) fica de fora (x = n + 1).
  const xAlvo = completos.length + (alvoEhMesAtual ? 0 : 1);

  const projetado = {};
  LINHAS.forEach(({ campo, negativo }) => {
    const v = regressaoLinear(completos.map((m) => m.valores[campo]), xAlvo);
    projetado[campo] = negativo ? v : Math.max(0, v);
  });

  const ultimo = completos[completos.length - 1] || null;
  const nomes = new Set();
  completos.forEach((m) => Object.keys(m.gastos.categorias).forEach((n) => nomes.add(n)));
  const categorias = [...nomes]
    .map((nome) => ({
      nome,
      previsto: Math.max(
        0,
        regressaoLinear(completos.map((m) => m.gastos.categorias[nome] || 0), xAlvo),
      ),
      ultimo: ultimo?.gastos.categorias[nome] || 0,
    }))
    .filter((c) => c.previsto > 0)
    .sort((a, b) => b.previsto - a.previsto);

  return {
    mesAlvo: rotuloMes(new Date(hoje.getFullYear(), hoje.getMonth() + (alvoEhMesAtual ? 0 : 1), 1)),
    alvoEhMesAtual,
    atualTemDados,
    meses: completos,
    atual,
    ultimo,
    projetado,
    gastos: { total: projetado.gastos, ultimo: ultimo?.valores.gastos ?? 0, categorias },
    mesesUsados: completos.length,
  };
}