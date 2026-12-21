import { calcularFolha, comparar, formatarReais, valorFuncao, nomeFuncao, calcularSaude, parcelasFixas } from './calculo.js';

const CHAVE = 'calculadora-ibge:v1';
const CAMPOS_REAIS = ['funcao', 'substituicao', 'saudeSuplementar', 'outrosDescontos', 'adiantamentoPago'];

/** "1.234,56" → 123456 centavos. Vazio ou inválido → 0. */
export function lerReais(texto) {
  const limpo = String(texto ?? '').replace(/[R$\s.]/g, '').replace(',', '.');
  const n = Number(limpo);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) : 0;
}

function escreverReais(cents) {
  return cents ? formatarReais(cents).replace('R$ ', '') : '';
}

async function carregar(caminho) {
  const r = await fetch(caminho);
  if (!r.ok) throw new Error(`Não foi possível carregar ${caminho}`);
  return r.json();
}

function listaDegraus(tabela) {
  return tabela.classes.flatMap(({ classe, padroes }) => padroes.map((p) => `${classe}-${p}`));
}

function lerIdades(texto) {
  return String(texto ?? '').split(/[;,\s]+/).filter(Boolean).map(Number).filter((n) => Number.isFinite(n) && n >= 0 && n <= 120);
}

function lerFormulario(form, funcoes) {
  const f = form.elements;
  const escolha = f.funcaoEscolha.value;
  const livre = escolha === 'outro';
  form.querySelector('.funcao-livre').hidden = !livre;
  const modo = f.saudeModo.value;
  form.querySelector('.saude-auto').hidden = modo !== 'auto';
  form.querySelector('.saude-manual').hidden = modo !== 'manual';
  const tem13 = f.primeiraParcela13.checked || f.segundaParcela13.checked;
  form.querySelector('.opcoes-13').hidden = !tem13;
  form.querySelectorAll('.so-segunda').forEach((el) => { el.hidden = !f.segundaParcela13.checked; });
  const limitar = (v, min, max, padrao) => Math.min(max, Math.max(min, Number.isFinite(Number(v)) && v !== '' ? Number(v) : padrao));
  const [classe, padrao] = f.degrau.value.split('-');
  const outros = lerReais(f.outrosDescontos.value);
  return {
    classe,
    padrao,
    titulacao: f.titulacao.value,
    pontosInstitucional: Math.min(80, Math.max(0, Number(f.pontosInstitucional.value) || 0)),
    pontosIndividual: Math.min(20, Math.max(0, Number(f.pontosIndividual.value) || 0)),
    funcaoEscolha: escolha,
    funcao: livre ? lerReais(f.funcao.value) : valorFuncao(funcoes, escolha),
    descricaoFuncao: livre ? 'Função comissionada' : `Função comissionada (${nomeFuncao(escolha)})`,
    substituicao: lerReais(f.substituicao.value),
    saudeModo: modo,
    idadeTitular: f.idadeTitular.value === '' ? null : Number(f.idadeTitular.value),
    idadesDependentes: f.idadesDependentes.value,
    saudeSuplementar: modo === 'manual' ? lerReais(f.saudeSuplementar.value) : 0,
    auxilioAlimentacao: f.auxilioAlimentacao.checked,
    regime: f.regime.value,
    aliquotaFunpresp: Number(f.aliquotaFunpresp.value),
    dependentesIR: Math.max(0, Number(f.dependentesIR.value) || 0),
    sindicalizado: f.sindicalizado.checked,
    outrosDescontos: outros ? [{ descricao: 'Outros descontos', valor: outros }] : [],
    tercoFerias: f.tercoFerias.checked,
    primeiraParcela13: f.primeiraParcela13.checked,
    segundaParcela13: f.segundaParcela13.checked,
    mesesNoAno: limitar(f.mesesNoAno.value, 1, 12, 12),
    mesesDeFuncao: limitar(f.mesesDeFuncao.value, 0, 12, 12),
    adiantamentoPago: f.adiantamentoPago.value.trim() ? lerReais(f.adiantamentoPago.value) : null,
  };
}

function preencherFormulario(form, e) {
  const f = form.elements;
  f.degrau.value = `${e.classe}-${e.padrao}`;
  f.titulacao.value = e.titulacao;
  f.pontosInstitucional.value = e.pontosInstitucional;
  f.pontosIndividual.value = e.pontosIndividual;
  f.funcaoEscolha.value = e.funcaoEscolha ?? (e.funcao ? 'outro' : '');
  f.funcao.value = f.funcaoEscolha.value === 'outro' ? escreverReais(e.funcao) : '';
  form.querySelector('.funcao-livre').hidden = f.funcaoEscolha.value !== 'outro';
  f.substituicao.value = escreverReais(e.substituicao);
  const modo = e.saudeModo ?? (e.saudeSuplementar ? 'manual' : 'nenhum');
  f.saudeModo.value = modo;
  f.idadeTitular.value = e.idadeTitular ?? '';
  f.idadesDependentes.value = e.idadesDependentes ?? '';
  f.saudeSuplementar.value = modo === 'manual' ? escreverReais(e.saudeSuplementar) : '';
  form.querySelector('.saude-auto').hidden = modo !== 'auto';
  form.querySelector('.saude-manual').hidden = modo !== 'manual';
  f.auxilioAlimentacao.checked = e.auxilioAlimentacao;
  f.regime.value = e.regime;
  f.aliquotaFunpresp.value = String(e.aliquotaFunpresp);
  f.dependentesIR.value = e.dependentesIR;
  f.sindicalizado.checked = e.sindicalizado;
  f.outrosDescontos.value = escreverReais(e.outrosDescontos?.[0]?.valor ?? 0);
  f.tercoFerias.checked = !!e.tercoFerias;
  f.primeiraParcela13.checked = !!e.primeiraParcela13;
  f.segundaParcela13.checked = !!e.segundaParcela13;
  f.mesesNoAno.value = e.mesesNoAno ?? 12;
  f.mesesDeFuncao.value = e.mesesDeFuncao ?? 12;
  f.adiantamentoPago.value = e.adiantamentoPago != null ? escreverReais(e.adiantamentoPago) : '';
  form.querySelector('.opcoes-13').hidden = !(e.primeiraParcela13 || e.segundaParcela13);
  form.querySelectorAll('.so-segunda').forEach((el) => { el.hidden = !e.segundaParcela13; });
}

function linhaTabela(descricao, valor, classe = '') {
  const tr = document.createElement('tr');
  if (classe) tr.className = classe;
  const td1 = document.createElement('td');
  td1.textContent = descricao;
  const td2 = document.createElement('td');
  td2.className = 'valor';
  td2.textContent = formatarReais(valor);
  tr.append(td1, td2);
  return tr;
}

function mostrarFolha(secao, folha) {
  const dl = secao.querySelector('.resumo');
  const itens = [
    ['Rendimentos', folha.bruto],
    ['Descontos', -folha.totalDescontos],
    ['Líquido', folha.liquido],
    ['Base de contribuição', folha.baseContribuicao],
    ['Base do IR', folha.baseIR],
    ...(folha.baseIRFerias != null ? [['Base do IR das férias', folha.baseIRFerias]] : []),
    ...(folha.baseIR13 != null ? [['Base do IR do 13º', folha.baseIR13]] : []),
  ];
  dl.replaceChildren(...itens.flatMap(([rotulo, v]) => {
    const dt = document.createElement('dt');
    dt.textContent = rotulo;
    const dd = document.createElement('dd');
    dd.textContent = formatarReais(v);
    if (rotulo === 'Líquido') { dt.className = 'destaque'; dd.className = 'destaque'; }
    return [dt, dd];
  }));

  const tbody = secao.querySelector('.detalhe tbody');
  tbody.replaceChildren(
    ...folha.rendimentos.map((l) => linhaTabela(l.descricao, l.valor)),
    linhaTabela('Total de rendimentos', folha.bruto, 'subtotal'),
    ...folha.descontos.map((l) => linhaTabela(l.descricao, -l.valor, 'desconto')),
    linhaTabela('Total de descontos', -folha.totalDescontos, 'subtotal'),
    linhaTabela('Líquido', folha.liquido, 'total'),
  );
}

function montarFuncoes(select, funcoes) {
  const opcao = (valor, texto) => {
    const o = document.createElement('option');
    o.value = valor;
    o.textContent = texto;
    return o;
  };
  select.append(opcao('', 'Nenhuma'));
  for (const [tipo, rotulo] of [['fce', 'FCE (função comissionada executiva)'], ['cce', 'CCE (cargo comissionado executivo)']]) {
    const grupo = document.createElement('optgroup');
    grupo.label = rotulo;
    const niveis = Object.keys(funcoes[tipo]).map(Number).sort((a, b) => a - b);
    for (const n of niveis) {
      const chave = `${tipo}-${n}`;
      const cheio = funcoes[tipo][String(n)];
      const extra = tipo === 'cce' && n > funcoes.percentualCCEEfetivo.ateNivel ? ` (60% de ${formatarReais(cheio)})` : '';
      grupo.append(opcao(chave, `${nomeFuncao(chave)}: ${formatarReais(valorFuncao(funcoes, chave))}${extra}`));
    }
    select.append(grupo);
  }
  select.append(opcao('outro', 'Outro valor…'));
}

function padraoInicial(degraus) {
  const base = {
    classe: 'A', padrao: 'I', titulacao: 'nenhuma', pontosInstitucional: 80, pontosIndividual: 20,
    funcaoEscolha: '', funcao: 0, substituicao: 0, saudeModo: 'nenhum', saudeSuplementar: 0, auxilioAlimentacao: true, regime: 'RPC',
    aliquotaFunpresp: 850, dependentesIR: 0, sindicalizado: false, outrosDescontos: [],
  };
  const [classe, padrao] = degraus[1].split('-');
  return [base, { ...base, classe, padrao }];
}

async function iniciar() {
  const [tabela, parametros, funcoes, saude] = await Promise.all([
    carregar('dados/tabela-superior-2026-04.json'),
    carregar('dados/parametros-2026.json'),
    carregar('dados/funcoes-2026-01.json'),
    carregar('dados/saude-suplementar-2026-04.json'),
  ]);
  const degraus = listaDegraus(tabela);
  let salvos;
  try { salvos = JSON.parse(localStorage.getItem(CHAVE)); } catch { salvos = null; }
  const iniciais = Array.isArray(salvos) && salvos.length === 2 ? salvos : padraoInicial(degraus);

  const modelo = document.getElementById('modelo-simulacao');
  const secoes = [...document.querySelectorAll('.simulacao')];
  const folhas = [null, null];

  const recalcular = () => {
    const entradas = secoes.map((s) => lerFormulario(s.querySelector('form'), funcoes));
    secoes.forEach((secao, i) => {
      const erro = secao.querySelector('.erro');
      try {
        const e = { ...entradas[i] };
        if (e.saudeModo === 'auto') {
          const f = parcelasFixas(e, tabela);
          const renda = f.vencimentoBasico + f.gdibgeInstitucional + f.gdibgeIndividual + f.rt + e.funcao;
          const idades = e.idadeTitular == null ? [] : [e.idadeTitular, ...lerIdades(e.idadesDependentes)];
          e.saudeSuplementar = calcularSaude(saude, renda, idades);
        }
        folhas[i] = calcularFolha(e, tabela, parametros, {
          primeiraParcela13: e.primeiraParcela13,
          segundaParcela13: e.segundaParcela13,
          mesesNoAno: e.mesesNoAno,
          mesesDeFuncao: e.funcao ? e.mesesDeFuncao : 0,
          ...(e.adiantamentoPago != null ? { adiantamentoPago: e.adiantamentoPago } : {}),
        });
        mostrarFolha(secao, folhas[i]);
        erro.hidden = true;
      } catch (ex) {
        folhas[i] = null;
        erro.textContent = ex.message;
        erro.hidden = false;
      }
    });
    localStorage.setItem(CHAVE, JSON.stringify(entradas));
    document.getElementById('liq-1').textContent = folhas[0] ? formatarReais(folhas[0].liquido) : '–';
    document.getElementById('liq-2').textContent = folhas[1] ? formatarReais(folhas[1].liquido) : '–';
    const difEl = document.getElementById('dif');
    const pctEl = document.getElementById('dif-pct');
    if (folhas[0] && folhas[1]) {
      const d = comparar(folhas[0], folhas[1]).liquido;
      difEl.textContent = (d > 0 ? '+' : '') + formatarReais(d);
      difEl.className = d > 0 ? 'positivo' : d < 0 ? 'negativo' : '';
      pctEl.textContent = folhas[0].liquido
        ? `${d > 0 ? '+' : ''}${((d / folhas[0].liquido) * 100).toFixed(1).replace('.', ',')}%`
        : '';
    } else {
      difEl.textContent = '–';
      pctEl.textContent = '';
    }
  };

  secoes.forEach((secao, i) => {
    secao.append(modelo.content.cloneNode(true));
    secao.querySelector('.num').textContent = i + 1;
    const outro = i === 0 ? 2 : 1;
    const botao = secao.querySelector('.copiar');
    botao.textContent = `Copiar da simulação ${outro}`;
    botao.addEventListener('click', () => {
      const origem = lerFormulario(secoes[outro - 1].querySelector('form'), funcoes);
      preencherFormulario(secao.querySelector('form'), origem);
      recalcular();
    });

    const select = secao.querySelector('select[name=degrau]');
    for (const g of degraus) {
      const d = tabela.degraus[g];
      const opt = document.createElement('option');
      opt.value = g;
      opt.textContent = `${d.classe} ${d.padrao}`;
      select.append(opt);
    }

    montarFuncoes(secao.querySelector('select[name=funcaoEscolha]'), funcoes);

    const form = secao.querySelector('form');
    preencherFormulario(form, iniciais[i]);
    form.addEventListener('input', recalcular);
    form.addEventListener('change', recalcular);
    form.addEventListener('submit', (ev) => ev.preventDefault());
    for (const nome of CAMPOS_REAIS) {
      form.elements[nome].addEventListener('blur', (ev) => {
        ev.target.value = escreverReais(lerReais(ev.target.value));
      });
    }

    secao.querySelectorAll('[role=tab]').forEach((aba) => {
      aba.addEventListener('click', () => {
        secao.querySelectorAll('[role=tab]').forEach((a) => a.setAttribute('aria-selected', String(a === aba)));
        secao.querySelectorAll('.painel').forEach((p) => { p.hidden = p.dataset.painel !== aba.dataset.aba; });
      });
    });
  });

  recalcular();
}

iniciar().catch((ex) => {
  document.querySelector('main').insertAdjacentHTML('afterbegin', '<p class="erro"></p>');
  document.querySelector('main .erro').textContent = `Erro ao iniciar: ${ex.message}`;
});
