// Motor de cálculo da remuneração dos servidores do IBGE.
// Todos os valores em centavos (inteiros). Alíquotas em décimos de milésimo (750 = 7,5%).
// O SIAPE trunca cada cálculo nos centavos; por isso usamos Math.floor em vez de arredondar.

const DEN = 10000;

/** cents × aliquota / 10000, truncado nos centavos. */
export function aplicarAliquota(cents, aliquota) {
  return Math.floor((cents * aliquota) / DEN);
}

export function degrau(tabela, classe, padrao) {
  const d = tabela.degraus[`${classe}-${padrao}`];
  if (!d) throw new Error(`Classe/padrão inexistente: ${classe}-${padrao}`);
  return d;
}

/** Contribuição ao PSS. Cada faixa é calculada e truncada separadamente. */
export function calcularPSS(base, previdencia, regime = 'RPC') {
  const { faixas, tetoRGPS, faixasAcimaDoTeto } = previdencia;
  if (regime !== 'RPC' && base > tetoRGPS) {
    if (!faixasAcimaDoTeto) {
      throw new Error('Faixas de contribuição acima do teto (RPPS sem limite) ainda não cadastradas.');
    }
  }
  const todas = regime === 'RPC' ? faixas : [...faixas, ...(faixasAcimaDoTeto ?? [])];
  const limite = regime === 'RPC' ? Math.min(base, tetoRGPS) : base;
  let total = 0;
  let inicio = 0;
  for (const { ate, aliquota } of todas) {
    const fim = ate ?? Infinity;
    if (limite > inicio) total += aplicarAliquota(Math.min(limite, fim) - inicio, aliquota);
    inicio = fim;
  }
  return total;
}

export function calcularFunpresp(base, tetoRGPS, aliquota) {
  if (!aliquota || base <= tetoRGPS) return 0;
  return aplicarAliquota(base - tetoRGPS, aliquota);
}

/** IRRF mensal pela tabela progressiva, com a redução da Lei 15.270/2025. */
export function calcularIR(baseIR, rendimentoTributavel, ir) {
  if (baseIR <= 0) return 0;
  const faixa = ir.faixas.find((f) => f.ate === null || baseIR <= f.ate);
  let imposto = Math.max(0, aplicarAliquota(baseIR, faixa.aliquota) - faixa.deduzir);
  const r = ir.reducaoLei15270;
  if (r && imposto > 0) {
    let reducao = 0;
    if (rendimentoTributavel <= r.isencaoAte) reducao = imposto;
    else if (rendimentoTributavel <= r.reducaoAte) {
      reducao = r.constante - Math.floor((rendimentoTributavel * r.fatorPorMilhao) / 1_000_000);
    }
    imposto = Math.max(0, imposto - Math.max(0, reducao));
  }
  return imposto;
}

const PADRAO = {
  pontosInstitucional: 80,
  pontosIndividual: 20,
  titulacao: 'nenhuma', // nenhuma | especializacao | mestrado | doutorado
  funcao: 0,
  descricaoFuncao: 'Função comissionada',
  substituicao: 0,
  regime: 'RPC', // RPC (com teto + Funpresp) | RPPS (sem teto)
  aliquotaFunpresp: 850,
  sindicalizado: false,
  dependentesIR: 0,
  auxilioAlimentacao: true,
  saudeSuplementar: 0,
  faltas: 0, // desconto que reduz a base do IR
  outrosRendimentos: [], // { descricao, valor, tributavel }
  outrosDescontos: [], // { descricao, valor }
};

/**
 * Valor mensal da função para um servidor efetivo.
 * escolha: 'fce-2', 'cce-7' etc. FCE: valor integral. CCE: 100% até o nível 4, 60% do 5 ao 18
 * (Lei 14.204/2021, arts. 14 e 15).
 */
export function valorFuncao(funcoes, escolha) {
  if (!escolha) return 0;
  const [tipo, nivelTxt] = escolha.split('-');
  const nivel = Number(nivelTxt);
  const valor = funcoes[tipo]?.[String(nivel)];
  if (valor === undefined) throw new Error(`Função inexistente: ${escolha}`);
  if (tipo === 'fce') return valor;
  const p = funcoes.percentualCCEEfetivo;
  return aplicarAliquota(valor, nivel <= p.ateNivel ? p.ate : p.acima);
}

export function nomeFuncao(escolha) {
  if (!escolha) return '';
  const [tipo, nivel] = escolha.split('-');
  return `${tipo.toUpperCase()} nível ${String(nivel).padStart(2, '0')}`;
}

/** Base de contribuição: vencimento básico + GDIBGE + RT. */
export function parcelasFixas(e, tabela) {
  const d = degrau(tabela, e.classe, e.padrao);
  const rt = e.titulacao && e.titulacao !== 'nenhuma' ? d.rt[e.titulacao] : 0;
  if (rt === undefined) throw new Error(`Titulação desconhecida: ${e.titulacao}`);
  return {
    vencimentoBasico: d.vencimentoBasico,
    gdibgeInstitucional: d.pontoGdibge * e.pontosInstitucional,
    gdibgeIndividual: d.pontoGdibge * e.pontosIndividual,
    rt,
  };
}

function linha(codigo, descricao, valor, extra = {}) {
  return { codigo, descricao, valor, ...extra };
}

function totalizar(rendimentos, descontos, baseContribuicao, baseIR) {
  const bruto = rendimentos.reduce((s, l) => s + l.valor, 0);
  const totalDescontos = descontos.reduce((s, l) => s + l.valor, 0);
  return {
    rendimentos: rendimentos.filter((l) => l.valor),
    descontos: descontos.filter((l) => l.valor),
    baseContribuicao,
    baseIR,
    bruto,
    totalDescontos,
    liquido: bruto - totalDescontos,
  };
}

/** Folha normal de um mês. */
export function calcularMensal(entrada, tabela, parametros) {
  const e = { ...PADRAO, ...entrada };
  const p = parametros;
  const f = parcelasFixas(e, tabela);
  const baseContribuicao = f.vencimentoBasico + f.gdibgeInstitucional + f.gdibgeIndividual + f.rt;

  const outrosTrib = e.outrosRendimentos.filter((r) => r.tributavel).reduce((s, r) => s + r.valor, 0);
  const rendimentos = [
    linha('vb', 'Vencimento básico', f.vencimentoBasico),
    linha('gdibge-inst', `GDIBGE institucional (${e.pontosInstitucional} pts)`, f.gdibgeInstitucional),
    linha('gdibge-ind', `GDIBGE individual (${e.pontosIndividual} pts)`, f.gdibgeIndividual),
    linha('rt', 'Retribuição por Titulação', f.rt),
    linha('funcao', e.descricaoFuncao, e.funcao),
    linha('substituicao', 'Substituição', e.substituicao),
    linha('alimentacao', 'Auxílio-alimentação', e.auxilioAlimentacao ? p.auxilioAlimentacao : 0),
    linha('saude', 'Saúde suplementar (per capita)', e.saudeSuplementar),
    ...e.outrosRendimentos.map((r, i) => linha(`outro-rend-${i}`, r.descricao, r.valor)),
  ];

  const pss = calcularPSS(baseContribuicao, p.previdencia, e.regime);
  const funpresp = e.regime === 'RPC' ? calcularFunpresp(baseContribuicao, p.previdencia.tetoRGPS, e.aliquotaFunpresp) : 0;
  const sindicato = e.sindicalizado ? aplicarAliquota(baseContribuicao, p.sindicato.aliquota) : 0;

  const rendimentoTributavel = baseContribuicao + e.funcao + e.substituicao + outrosTrib - e.faltas;
  const baseIR = rendimentoTributavel - pss - funpresp - e.dependentesIR * p.impostoDeRenda.deducaoPorDependente;
  const ir = calcularIR(baseIR, rendimentoTributavel, p.impostoDeRenda);

  const descontos = [
    linha('pss', 'Contribuição previdenciária (PSS)', pss),
    linha('funpresp', 'Funpresp', funpresp),
    linha('sindicato', 'Mensalidade sindical', sindicato),
    linha('faltas', 'Faltas', e.faltas),
    linha('ir', 'Imposto de renda retido na fonte', ir),
    ...e.outrosDescontos.map((d, i) => linha(`outro-desc-${i}`, d.descricao, d.valor)),
  ];

  return totalizar(rendimentos, descontos, baseContribuicao, baseIR);
}

/**
 * Gratificação natalina (13º), paga em separado.
 * mesesNoAno: meses com direito no ano (12 = integral).
 * mesesDeFuncao: meses em que exerceu função no ano (média proporcional).
 * adiantamentoPago: valor já pago como adiantamento, abatido aqui.
 */
export function calcular13(entrada, tabela, parametros, opcoes = {}) {
  const e = { ...PADRAO, ...entrada };
  const p = parametros;
  const { mesesNoAno = 12, mesesDeFuncao = 0, adiantamentoPago = 0 } = opcoes;
  const f = parcelasFixas(e, tabela);
  const base = Math.floor(((f.vencimentoBasico + f.gdibgeInstitucional + f.gdibgeIndividual + f.rt) * mesesNoAno) / 12);
  const parteFuncao = Math.floor((e.funcao * mesesDeFuncao) / 12);

  const pss = calcularPSS(base, p.previdencia, e.regime);
  const funpresp = e.regime === 'RPC' ? calcularFunpresp(base, p.previdencia.tetoRGPS, e.aliquotaFunpresp) : 0;
  const rendimentoTributavel = base + parteFuncao;
  const baseIR = rendimentoTributavel - pss - funpresp - e.dependentesIR * p.impostoDeRenda.deducaoPorDependente;
  const ir = calcularIR(baseIR, rendimentoTributavel, p.impostoDeRenda);

  const rendimentos = [
    linha('13', 'Gratificação natalina', base),
    linha('13-funcao', 'Gratificação natalina - funções', parteFuncao),
  ];
  const descontos = [
    linha('13-adiantamento', 'Adiantamento da gratificação natalina', adiantamentoPago),
    linha('13-pss', 'PSS - gratificação natalina', pss),
    linha('13-funpresp', 'Funpresp - gratificação natalina', funpresp),
    linha('13-ir', 'IRRF - 13º salário', ir),
  ];
  return totalizar(rendimentos, descontos, base, baseIR);
}

/** Adiantamento de 50% do 13º (pago normalmente no mês de férias ou em junho), sem descontos. */
export function calcularAdiantamento13(entrada, tabela) {
  const e = { ...PADRAO, ...entrada };
  const f = parcelasFixas(e, tabela);
  return Math.floor((f.vencimentoBasico + f.gdibgeInstitucional + f.gdibgeIndividual + f.rt) / 2);
}

/** Diferença entre duas simulações (b − a). */
export function comparar(a, b) {
  return {
    bruto: b.bruto - a.bruto,
    descontos: b.totalDescontos - a.totalDescontos,
    liquido: b.liquido - a.liquido,
  };
}

export function formatarReais(cents) {
  const sinal = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const reais = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${sinal}R$ ${reais},${String(abs % 100).padStart(2, '0')}`;
}
