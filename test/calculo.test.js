// Casos de servidores fictícios. Os valores esperados foram calculados à parte,
// a partir da tabela oficial e das regras do PSS e do IRRF de 2026.
// O motor também foi conferido ao centavo contra contracheques reais (não publicados).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import tabela from '../docs/dados/tabela-superior-2026-04.json' with { type: 'json' };
import parametros from '../docs/dados/parametros-2026.json' with { type: 'json' };
import funcoes from '../docs/dados/funcoes-2026-01.json' with { type: 'json' };
import saude from '../docs/dados/saude-suplementar-2026-04.json' with { type: 'json' };
import { calcularMensal, calcular13, calcularAdiantamento13, calcularFolha, calcularPSS, calcularIR, valorFuncao, calcularSaude } from '../docs/src/calculo.js';

const valor = (folha, codigo) => folha.rendimentos.concat(folha.descontos).find((l) => l.codigo === codigo)?.valor ?? 0;

function conferir(folha, linhas) {
  for (const [codigo, v] of Object.entries(linhas)) assert.equal(valor(folha, codigo), v, `linha ${codigo}`);
}

test('C-III com mestrado, função, dependentes, sindicato e Funpresp 7,5%', () => {
  const folha = calcularMensal({
    classe: 'C', padrao: 'III', titulacao: 'mestrado', funcao: 100000, aliquotaFunpresp: 750,
    sindicalizado: true, dependentesIR: 2, saudeSuplementar: 25000,
    outrosDescontos: [{ descricao: 'Consignado', valor: 30000 }],
  }, tabela, parametros);
  conferir(folha, {
    vb: 1151969, 'gdibge-inst': 230400, 'gdibge-ind': 57600, rt: 186051, funcao: 100000,
    pss: 98807, funpresp: 58384, sindicato: 16260, ir: 330127,
  });
  assert.equal(folha.baseContribuicao, 1626020);
  assert.equal(folha.baseIR, 1530911);
  assert.equal(folha.bruto, 1870220);
  assert.equal(folha.liquido, 1336642);
});

test('A-I sem titulação, GDIBGE parcial e sem Funpresp', () => {
  const folha = calcularMensal({
    classe: 'A', padrao: 'I', pontosInstitucional: 72, pontosIndividual: 15, aliquotaFunpresp: 0,
  }, tabela, parametros);
  conferir(folha, { 'gdibge-inst': 148824, 'gdibge-ind': 31005, rt: 0, pss: 98807, funpresp: 0, ir: 158732 });
  assert.equal(folha.baseIR, 907656);
  assert.equal(folha.liquido, 868124);
});

test('13º de B-IV com doutorado, 4 meses de função e adiantamento', () => {
  const entrada = { classe: 'B', padrao: 'IV', titulacao: 'doutorado', funcao: 50000, dependentesIR: 1 };
  const adiantamento = calcularAdiantamento13(entrada, tabela);
  assert.equal(adiantamento, 824175); // metade de base + função
  const decimo = calcular13(entrada, tabela, parametros, { mesesDeFuncao: 4, adiantamentoPago: adiantamento });
  conferir(decimo, { '13': 1598350, '13-funcao': 16666, '13-pss': 98807, '13-funpresp': 63817, '13-ir': 303321 });
  assert.equal(decimo.baseIR, 1433433);
  assert.equal(decimo.liquido, 324896);
});

test('tabela tem os 20 degraus e confere com o PDF nas pontas', () => {
  assert.equal(Object.keys(tabela.degraus).length, 20);
  assert.equal(tabela.degraus['A-I'].vencimentoBasico, 826634);
  assert.equal(tabela.degraus['A-I'].rt.doutorado, 310000);
  assert.equal(tabela.degraus['Especial-III'].pontoGdibge, 3715);
});

test('PSS trunca cada faixa e para no teto', () => {
  assert.equal(calcularPSS(162100, parametros.previdencia), 12157);
  assert.equal(calcularPSS(847555, parametros.previdencia), 98807);
  assert.equal(calcularPSS(2000000, parametros.previdencia), 98807);
});

test('IR com a redução da Lei 15.270', () => {
  assert.equal(calcularIR(450000, 500000, parametros.impostoDeRenda), 0);
  // R$ 6.000,00 de renda: redução de R$ 179,75
  const semReducao = calcularIR(600000, 600000, { ...parametros.impostoDeRenda, reducaoLei15270: null });
  assert.equal(semReducao - calcularIR(600000, 600000, parametros.impostoDeRenda), 17975);
});

test('funções: FCE integral, CCE 100% até o nível 4 e 60% a partir do 5', () => {
  assert.equal(valorFuncao(funcoes, ''), 0);
  assert.equal(valorFuncao(funcoes, 'fce-2'), 72398);
  assert.equal(valorFuncao(funcoes, 'fce-17'), 1676590);
  assert.equal(valorFuncao(funcoes, 'cce-4'), 155373);
  assert.equal(valorFuncao(funcoes, 'cce-5'), 209908); // 60% de 3.498,47, truncado
  assert.equal(valorFuncao(funcoes, 'cce-18'), 1915156);
  assert.equal(Object.keys(funcoes.fce).length, 17);
  assert.equal(Object.keys(funcoes.cce).length, 18);
  assert.throws(() => valorFuncao(funcoes, 'fce-18'));
});

test('1/3 de férias: sem PSS nem Funpresp, IR em separado com desconto simplificado', () => {
  const entrada = {
    classe: 'C', padrao: 'III', titulacao: 'mestrado', funcao: 100000, aliquotaFunpresp: 750,
    sindicalizado: true, dependentesIR: 2, saudeSuplementar: 25000,
    outrosDescontos: [{ descricao: 'Consignado', valor: 30000 }],
  };
  const folha = calcularMensal({ ...entrada, tercoFerias: true }, tabela, parametros);
  conferir(folha, { ferias: 575340, pss: 98807, funpresp: 58384, sindicato: 16260, ir: 330127, 'ir-ferias': 50647 });
  assert.equal(folha.baseIR, 1530911);
  assert.equal(folha.baseIRFerias, 514620); // 575.340 − 607,20 (simplificado > 2 dependentes)
  assert.equal(folha.bruto, 2445560);
  assert.equal(folha.liquido, 1861335);
});

test('folha com 1ª parcela do 13º: metade da base, sem descontos', () => {
  const folha = calcularFolha({ classe: 'A', padrao: 'I' }, tabela, parametros, { primeiraParcela13: true });
  conferir(folha, { '13-1': 516667, ir: 161779 });
  assert.equal(folha.liquido, 876157 + 516667);
});

test('folha com 2ª parcela do 13º proporcional (6 meses), com redução da Lei 15.270', () => {
  const folha = calcularFolha({ classe: 'A', padrao: 'I' }, tabela, parametros, { segundaParcela13: true, mesesNoAno: 6 });
  // PSS (524,83) < desconto simplificado (607,20): a base usa o simplificado
  conferir(folha, { '13': 516667, '13-adiantamento': 258333, '13-pss': 52483, '13-funpresp': 0, '13-ir': 5968 });
  assert.equal(folha.baseIR13, 455947);
  assert.equal(folha.liquido, 876157 + 199883);
});

test('saúde suplementar: soma titular e dependentes pela faixa de renda do titular', () => {
  // renda de R$ 9.500,00; titular de 40 anos; dependentes de 5, 19 e 60 anos
  assert.equal(calcularSaude(saude, 950000, [40, 5, 19, 60]), 19733 + 16072 + 16296 + 23892);
  assert.equal(calcularSaude(saude, 300099, [18]), 28732); // limite da 1ª faixa de renda e da 1ª faixa etária
  assert.equal(calcularSaude(saude, 300100, [19]), 23473);
  assert.equal(calcularSaude(saude, 2500000, [59]), 18271);
  assert.equal(calcularSaude(saude, 950000, []), 0);
  assert.equal(saude.valores.length, 8);
  assert.ok(saude.valores.every((l) => l.length === 10));
});
