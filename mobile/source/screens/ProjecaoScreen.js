import { useCallback, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import Svg, { Circle, G, Line, Polyline, Text as SvgText } from "react-native-svg";
import api from "../services/api";
import { formatCurrency } from "../utils/money";
import {
  LINHAS,
  gerarPeriodos,
  montarProjecao,
  variacaoPercentual,
} from "../utils/projecao";

const AZUL = "#2660A4";
const VERDE = "#16845B";
const VERMELHO = "#C43D3D";
const CINZA = "#94A3B8";
const FUNDO = "#EDF7F6";

const OPCOES_MESES = [3, 6, 12];

const SERIES = [
  { campo: "receita_bruta", nome: "Receita bruta", cor: VERDE },
  { campo: "gastos", nome: "Gastos", cor: VERMELHO },
  { campo: "lucro_liquido", nome: "Lucro líquido", cor: AZUL },
];

function formatarPercentual(valor) {
  const sinal = valor > 0 ? "+" : valor < 0 ? "-" : "";
  return `${sinal}${Math.abs(valor).toFixed(1).replace(".", ",")}%`;
}

// Verde quando a variação é favorável, vermelho quando é desfavorável
function corVariacao(valor, favoravel) {
  if (valor === null || Math.abs(valor) < 0.05) return CINZA;
  const subiu = valor > 0;
  const bom = favoravel === "alta" ? subiu : !subiu;
  return bom ? VERDE : VERMELHO;
}

function compactar(valor) {
  const abs = Math.abs(valor);
  const sinal = valor < 0 ? "-" : "";
  if (abs >= 1000000) return `${sinal}${(abs / 1000000).toFixed(1).replace(".", ",")} mi`;
  if (abs >= 1000) return `${sinal}${(abs / 1000).toFixed(abs >= 10000 ? 0 : 1).replace(".", ",")} mil`;
  return `${sinal}${Math.round(abs)}`;
}

function TextoVariacao({ valor, favoravel, estilo }) {
  if (valor === null) {
    return <Text style={[s.variacao, { color: CINZA }, estilo]}>—</Text>;
  }
  const seta = Math.abs(valor) < 0.05 ? "" : valor > 0 ? "▲ " : "▼ ";
  return (
    <Text style={[s.variacao, { color: corVariacao(valor, favoravel) }, estilo]}>
      {seta}
      {formatarPercentual(valor)}
    </Text>
  );
}

function GraficoLinhas({ resultado }) {
  const [largura, setLargura] = useState(0);
  const altura = 210;
  const margem = { topo: 14, direita: 14, base: 28, esquerda: 46 };
  const { meses, atual, projetado, mesAlvo } = resultado;

  // posições no eixo x: meses completos 0..n-1, mês atual n, próximo mês n+1
  const n = meses.length;
  const total = n + 2;
  const larguraUtil = Math.max(0, largura - margem.esquerda - margem.direita);
  const alturaUtil = altura - margem.topo - margem.base;
  const x = (i) => margem.esquerda + (larguraUtil * i) / (total - 1);

  const todos = [0];
  SERIES.forEach(({ campo }) => {
    meses.forEach((m) => todos.push(m.valores[campo]));
    if (atual) todos.push(atual.valores[campo]);
    todos.push(projetado[campo]);
  });
  const minimo = Math.min(...todos);
  let maximo = Math.max(...todos);
  if (maximo === minimo) maximo = minimo + 1;
  const y = (v) => margem.topo + (1 - (v - minimo) / (maximo - minimo)) * alturaUtil;

  const rotulos = [...meses.map((m) => m.rotulo), atual?.rotulo, mesAlvo];
  const passo = Math.ceil(rotulos.length / 6);
  const guias = [maximo, ...(minimo < 0 && maximo > 0 ? [0] : []), minimo];

  return (
    <View onLayout={(e) => setLargura(e.nativeEvent.layout.width)}>
      {largura > 0 && (
        <Svg width={largura} height={altura}>
          {guias.map((valor) => (
            <G key={valor}>
              <Line
                x1={margem.esquerda}
                x2={largura - margem.direita}
                y1={y(valor)}
                y2={y(valor)}
                stroke={valor === 0 ? "#CBD5E1" : "#F1F5F9"}
                strokeWidth={1}
              />
              <SvgText
                x={margem.esquerda - 6}
                y={y(valor) + 4}
                fontSize={10}
                fill={CINZA}
                textAnchor="end"
              >
                {compactar(valor)}
              </SvgText>
            </G>
          ))}

          {rotulos.map((rotulo, i) => {
            if (!rotulo) return null;
            const ehAlvo = i === total - 1;
            if (!ehAlvo && i % passo !== 0) return null;
            return (
              <SvgText
                key={`${rotulo}-${i}`}
                x={x(i)}
                y={altura - 8}
                fontSize={10}
                fill={ehAlvo ? AZUL : CINZA}
                fontWeight={ehAlvo ? "bold" : "normal"}
                textAnchor="middle"
              >
                {rotulo}
              </SvgText>
            );
          })}

          {SERIES.map(({ campo, cor }) => {
            const pontos = meses.map((m, i) => ({ px: x(i), py: y(m.valores[campo]) }));
            const ultimo = pontos[pontos.length - 1];
            const alvo = { px: x(n + 1), py: y(projetado[campo]) };
            return (
              <G key={campo}>
                {pontos.length > 1 && (
                  <Polyline
                    points={pontos.map((p) => `${p.px},${p.py}`).join(" ")}
                    fill="none"
                    stroke={cor}
                    strokeWidth={2}
                  />
                )}
                {ultimo && (
                  <Line
                    x1={ultimo.px}
                    y1={ultimo.py}
                    x2={alvo.px}
                    y2={alvo.py}
                    stroke={cor}
                    strokeWidth={2}
                    strokeDasharray="5,4"
                  />
                )}
                {pontos.map((p, i) => (
                  <Circle key={i} cx={p.px} cy={p.py} r={3} fill={cor} />
                ))}
                {atual && (
                  <Circle
                    cx={x(n)}
                    cy={y(atual.valores[campo])}
                    r={3}
                    fill="#fff"
                    stroke={cor}
                    strokeWidth={1.5}
                    opacity={0.6}
                  />
                )}
                <Circle cx={alvo.px} cy={alvo.py} r={5} fill="#fff" stroke={cor} strokeWidth={2.5} />
              </G>
            );
          })}
        </Svg>
      )}
    </View>
  );
}

export default function ProjecaoScreen() {
  const [qtdMeses, setQtdMeses] = useState(6);
  const [carregando, setCarregando] = useState(true);
  const [resultado, setResultado] = useState(null);
  const requisicao = useRef(0);
  const tabelaRef = useRef(null);

  const carregar = useCallback(async () => {
    // Evita que uma resposta antiga (ex.: 12 meses) sobrescreva a mais recente (ex.: 3 meses)
    const id = ++requisicao.current;
    setCarregando(true);
    try {
      const periodos = gerarPeriodos(qtdMeses);
      const respostas = await Promise.all(
        periodos.map((p) =>
          api.get(`/relatorios/dre?data_inicio=${p.inicio}&data_fim=${p.fim}`),
        ),
      );
      if (id !== requisicao.current) return;
      setResultado(montarProjecao(periodos, respostas.map((r) => r.data)));
    } catch {
      if (id !== requisicao.current) return;
      Alert.alert("Erro", "Não foi possível calcular a projeção.");
    } finally {
      if (id === requisicao.current) setCarregando(false);
    }
  }, [qtdMeses]);

  useFocusEffect(
    useCallback(() => {
      carregar();
    }, [carregar]),
  );

  const lucroProjetado = resultado?.projetado.lucro_liquido ?? 0;
  const gastos = resultado?.gastos;
  const topCategorias = gastos ? gastos.categorias.slice(0, 8) : [];
  const outrasCategorias = gastos
    ? gastos.total - topCategorias.reduce((soma, c) => soma + c.previsto, 0)
    : 0;

  // Colunas da tabela: meses completos + o mês projetado
  const colunas = resultado
    ? [
        ...resultado.meses.map((m) => ({ rotulo: m.rotulo, valores: m.valores, projetado: false })),
        { rotulo: resultado.mesAlvo, valores: resultado.projetado, projetado: true },
      ]
    : [];

  return (
    <View style={s.container}>
      <View style={s.header}>
        <Text style={s.titulo}>Projeção</Text>
        <Text style={s.subtitulo}>Estimativa para o próximo mês com base no histórico</Text>
        <View style={s.chips}>
          {OPCOES_MESES.map((qtd) => (
            <TouchableOpacity
              key={qtd}
              accessibilityRole="button"
              accessibilityLabel={`Usar os últimos ${qtd} meses`}
              style={[s.chip, qtdMeses === qtd && s.chipAtivo]}
              onPress={() => setQtdMeses(qtd)}
            >
              <Text style={[s.chipTexto, qtdMeses === qtd && s.chipTextoAtivo]}>{qtd} meses</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={s.conteudo}>
        {carregando ? (
          <ActivityIndicator color={AZUL} size="large" style={s.loading} />
        ) : resultado && resultado.mesesUsados === 0 ? (
          <Text style={s.vazio}>
            Ainda não há lançamentos nos meses anteriores para calcular uma projeção.
          </Text>
        ) : resultado ? (
          <>
            <View style={s.bloco}>
              <Text style={s.secaoTitulo}>Evolução e projeção</Text>
              <GraficoLinhas resultado={resultado} />
              <View style={s.legenda}>
                {SERIES.map((serie) => (
                  <View key={serie.campo} style={s.legendaItem}>
                    <View style={[s.legendaPonto, { backgroundColor: serie.cor }]} />
                    <Text style={s.legendaTexto}>{serie.nome}</Text>
                  </View>
                ))}
              </View>
              <Text style={s.legendaNota}>
                Linha tracejada e círculo grande: projeção para {resultado.mesAlvo}. Círculo vazio:
                mês atual, em andamento e fora do cálculo.
              </Text>
            </View>

            <View
              style={[
                s.resultadoCard,
                { backgroundColor: lucroProjetado >= 0 ? VERDE : VERMELHO },
              ]}
            >
              <Text style={s.resultadoLabel}>Lucro líquido projetado para {resultado.mesAlvo}</Text>
              <Text style={s.resultadoValor}>{formatCurrency(lucroProjetado)}</Text>
              <Text style={s.margem}>
                Calculado com {resultado.mesesUsados}{" "}
                {resultado.mesesUsados === 1 ? "mês" : "meses"} de histórico
                {resultado.mesesUsados < qtdMeses
                  ? ` (só há dados de ${resultado.mesesUsados} dos ${qtdMeses} meses pedidos)`
                  : ""}
              </Text>
              <View style={s.cardDivisor} />
              <View style={s.cardRodape}>
                <View style={s.cardItem}>
                  <Text style={s.cardItemLabel}>Receita bruta</Text>
                  <Text style={s.cardItemValor}>
                    {formatCurrency(resultado.projetado.receita_bruta)}
                  </Text>
                </View>
                <View style={s.cardItem}>
                  <Text style={s.cardItemLabel}>Gastos</Text>
                  <Text style={s.cardItemValor}>{formatCurrency(resultado.projetado.gastos)}</Text>
                </View>
              </View>
            </View>

            {resultado.mesesUsados < 2 && (
              <Text style={s.aviso}>
                Com apenas um mês de histórico não dá para calcular uma tendência. A projeção
                repete o valor desse mês.
              </Text>
            )}

            <View style={s.bloco}>
              <Text style={s.secaoTitulo}>Variação mês a mês</Text>
              <View style={s.tabela}>
                <View style={s.colunaRotulos}>
                  <View style={s.celulaCabecalho} />
                  {LINHAS.map((linha) => (
                    <View
                      key={linha.campo}
                      style={[s.celula, linha.destaque && s.celulaDestaque]}
                    >
                      <Text
                        numberOfLines={2}
                        style={[s.celulaRotulo, linha.destaque && s.celulaRotuloForte]}
                      >
                        {linha.titulo}
                      </Text>
                    </View>
                  ))}
                </View>
                <ScrollView
                  ref={tabelaRef}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  onContentSizeChange={() => tabelaRef.current?.scrollToEnd({ animated: false })}
                >
                  {colunas.map((coluna, indice) => (
                    <View
                      key={coluna.rotulo}
                      style={[s.coluna, coluna.projetado && s.colunaProjetada]}
                    >
                      <View style={s.celulaCabecalho}>
                        <Text
                          style={[s.cabecalhoTexto, coluna.projetado && { color: AZUL }]}
                        >
                          {coluna.rotulo}
                          {coluna.projetado ? " (proj.)" : ""}
                        </Text>
                      </View>
                      {LINHAS.map((linha) => {
                        const atual = coluna.valores[linha.campo];
                        const anterior = indice > 0 ? colunas[indice - 1].valores[linha.campo] : null;
                        const variacao = indice > 0 ? variacaoPercentual(atual, anterior) : null;
                        return (
                          <View
                            key={linha.campo}
                            style={[s.celula, linha.destaque && s.celulaDestaque]}
                          >
                            <Text
                              style={[s.celulaValor, coluna.projetado && { color: AZUL }]}
                              numberOfLines={1}
                            >
                              {formatCurrency(atual)}
                            </Text>
                            <TextoVariacao valor={variacao} favoravel={linha.favoravel} />
                          </View>
                        );
                      })}
                    </View>
                  ))}
                </ScrollView>
              </View>
              <Text style={s.legendaNota}>
                Cada percentual compara com o mês anterior da tabela. Verde é variação favorável,
                vermelho é desfavorável (custos e gastos subindo são vermelhos). A coluna do mês
                projetado compara com o último mês completo.
              </Text>
            </View>

            <View style={s.bloco}>
              <Text style={s.secaoTitulo}>Gastos projetados para {resultado.mesAlvo}</Text>
              <Text style={s.gastoTotal}>{formatCurrency(gastos.total)}</Text>
              <TextoVariacao
                valor={variacaoPercentual(gastos.total, gastos.ultimo)}
                favoravel="queda"
                estilo={s.gastoVariacao}
              />
              {topCategorias.length > 0 && (
                <View style={s.gastoLista}>
                  {topCategorias.map((c) => (
                    <View key={c.nome} style={s.categoriaLinha}>
                      <Text style={s.categoriaNome}>{c.nome}</Text>
                      <View style={s.categoriaDireita}>
                        <Text style={s.categoriaValor}>{formatCurrency(c.previsto)}</Text>
                        <TextoVariacao
                          valor={variacaoPercentual(c.previsto, c.ultimo)}
                          favoravel="queda"
                        />
                      </View>
                    </View>
                  ))}
                  {outrasCategorias > 0.5 && (
                    <View style={s.categoriaLinha}>
                      <Text style={s.categoriaNome}>Outras categorias</Text>
                      <View style={s.categoriaDireita}>
                        <Text style={s.categoriaValor}>{formatCurrency(outrasCategorias)}</Text>
                      </View>
                    </View>
                  )}
                </View>
              )}
              <Text style={s.legendaNota}>
                Soma de custos, despesas operacionais, despesas financeiras e impostos sobre o
                lucro. Cada categoria tem a própria tendência.
              </Text>
            </View>

            <Text style={s.observacao}>
              A projeção usa uma tendência linear (mínimos quadrados) dos meses completos
              anteriores, aplicada a cada linha do demonstrativo. É uma estimativa gerencial: não
              considera sazonalidade, lançamentos futuros nem eventos pontuais.
            </Text>
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}

const ALTURA_CELULA = 56;

const s = StyleSheet.create({
  container: { flex: 1, backgroundColor: FUNDO },
  header: {
    backgroundColor: "#fff",
    paddingTop: 56,
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderColor: "#E2E8F0",
  },
  titulo: { fontSize: 26, fontWeight: "bold", color: "#050505" },
  subtitulo: { fontSize: 13, color: "#64748B", marginTop: 4, marginBottom: 14 },
  chips: { flexDirection: "row", gap: 8 },
  chip: {
    minHeight: 40,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#E2E8F0",
    backgroundColor: "#F8FAFC",
    justifyContent: "center",
  },
  chipAtivo: { backgroundColor: AZUL, borderColor: AZUL },
  chipTexto: { fontSize: 13, fontWeight: "700", color: "#475569" },
  chipTextoAtivo: { color: "#fff" },
  conteudo: { padding: 16, paddingBottom: 32 },
  loading: { marginTop: 72 },
  vazio: { color: "#64748B", fontSize: 14, textAlign: "center", marginTop: 72, lineHeight: 20 },
  bloco: {
    backgroundColor: "#fff",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 16,
    marginBottom: 14,
  },
  secaoTitulo: { color: "#0F172A", fontSize: 16, fontWeight: "700", marginBottom: 8 },
  legenda: { flexDirection: "row", flexWrap: "wrap", gap: 16, marginTop: 8 },
  legendaItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendaPonto: { width: 10, height: 10, borderRadius: 5 },
  legendaTexto: { color: "#475569", fontSize: 12 },
  legendaNota: { color: "#94A3B8", fontSize: 11, lineHeight: 16, marginTop: 8 },
  resultadoCard: { borderRadius: 14, padding: 20, marginBottom: 14 },
  resultadoLabel: { color: "rgba(255,255,255,0.78)", fontSize: 13 },
  resultadoValor: { color: "#fff", fontSize: 30, fontWeight: "bold", marginTop: 6 },
  margem: { color: "rgba(255,255,255,0.88)", fontSize: 12, marginTop: 8, lineHeight: 17 },
  cardDivisor: { height: 1, backgroundColor: "rgba(255,255,255,0.25)", marginVertical: 14 },
  cardRodape: { flexDirection: "row", gap: 12 },
  cardItem: { flex: 1 },
  cardItemLabel: { color: "rgba(255,255,255,0.72)", fontSize: 11 },
  cardItemValor: { color: "#fff", fontSize: 14, fontWeight: "700", marginTop: 3 },
  aviso: { color: "#92400E", fontSize: 12, lineHeight: 17, marginBottom: 14 },
  tabela: { flexDirection: "row" },
  colunaRotulos: { width: 96 },
  coluna: { width: 112 },
  colunaProjetada: { backgroundColor: "#EFF6FF", borderRadius: 8 },
  celulaCabecalho: {
    height: 32,
    justifyContent: "center",
    alignItems: "flex-end",
    paddingRight: 8,
    borderBottomWidth: 1,
    borderColor: "#E2E8F0",
  },
  cabecalhoTexto: { fontSize: 11, fontWeight: "700", color: "#64748B" },
  celula: {
    height: ALTURA_CELULA,
    justifyContent: "center",
    alignItems: "flex-end",
    paddingRight: 8,
    borderBottomWidth: 1,
    borderColor: "#F1F5F9",
  },
  celulaDestaque: { backgroundColor: "#F8FAFC" },
  celulaRotulo: { color: "#475569", fontSize: 12, alignSelf: "flex-start" },
  celulaRotuloForte: { color: "#0F172A", fontWeight: "700" },
  celulaValor: { color: "#334155", fontSize: 12, fontWeight: "600" },
  variacao: { fontSize: 11, fontWeight: "600", marginTop: 3 },
  gastoTotal: { color: VERMELHO, fontSize: 26, fontWeight: "bold", marginTop: 2 },
  gastoVariacao: { fontSize: 12, marginTop: 4 },
  gastoLista: { marginTop: 12 },
  categoriaLinha: {
    minHeight: 40,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    borderTopWidth: 1,
    borderColor: "#F1F5F9",
  },
  categoriaNome: { color: "#64748B", fontSize: 13, flex: 1 },
  categoriaDireita: { alignItems: "flex-end" },
  categoriaValor: { color: VERMELHO, fontSize: 13, fontWeight: "600" },
  observacao: { color: "#64748B", fontSize: 11, lineHeight: 16, marginTop: 4 },
});