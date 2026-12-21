# Calculadora IBGE

Simulador de remuneração dos servidores do IBGE, inspirado no [TAES](https://taes.com.br/).

Estado atual: nível superior (Pesquisador, Tecnologista e Analista), tabela vigente desde 01/04/2026.
Duas simulações lado a lado, com a diferença de líquido entre elas, resumo e detalhamento de cada folha.
Cada simulação pode incluir o adicional de 1/3 de férias e a 1ª ou a 2ª parcela do 13º.
Tudo roda no navegador; as entradas ficam salvas só no `localStorage`.

## Estrutura

- `docs/dados/tabela-superior-2026-04.json`: vencimento básico, valor do ponto da GDIBGE e RT por classe e padrão ([fonte](https://www.ibge.gov.br/np_download/novoportal/documentos_institucionais/cnu/CNU_TabelasSalarial_NivelSuperior_ABR2026-v2.pdf)).
- `docs/dados/funcoes-2026-01.json`: valores de FCE e CCE ([fonte](https://www.gov.br/servidor/pt-br/observatorio-de-pessoal-govbr/arquivos-2026/cargo-comissao-98-a-23-cce-fce-fcpe-das-jan26-mtz-1.pdf/@@download/file)). FCE entra integral; CCE para servidor efetivo entra com 100% até o nível 4 e 60% do 5 ao 18 (Lei 14.204/2021, arts. 14 e 15).
- `docs/dados/saude-suplementar-2026-04.json`: per capita da saúde suplementar por faixa de renda e faixa etária ([Portaria MGI 2.778/2026](https://www.in.gov.br/en/web/dou/-/portaria-mgi-n-2.778-de-2-de-abril-de-2026-697395044)).
- `docs/dados/parametros-2026.json`: teto e faixas do PSS, tabela do IRRF, redução da Lei 15.270/2025, auxílio-alimentação.
- `docs/`: tudo o que é publicado. `index.html`, `src/app.js` e `src/estilo.css` formam a página.
- `docs/src/calculo.js`: funções puras, sem dependências, que rodam no navegador e no Node.
- `test/`: testes com servidores fictícios. O motor também foi conferido ao centavo contra contracheques reais, que não fazem parte do repositório.

Todos os valores são inteiros em centavos. O SIAPE trunca cada cálculo nos centavos, e o motor faz o mesmo.
Para incluir outro cargo, basta acrescentar um arquivo de tabela em `docs/dados/`.

## Rodar localmente

A página carrega os JSON com `fetch`, então precisa de um servidor (abrir o arquivo direto não funciona):

```
python3 -m http.server 8000 --directory docs
```

e abra http://localhost:8000.

## Publicação

O site é publicado pelo **GitHub Pages** a partir da pasta `docs/` da branch `main`, no endereço
https://calculadoraibge.cegj.com.br (arquivo `docs/CNAME`). Cada push na `main` publica sozinho.
Só a pasta `docs/` vai para o ar.

Alternativa em servidor próprio: `deploy/nginx.conf` (modelo) e `deploy/atualizar.sh` (atualização por `git pull`).

## Testes

Requer Node 22 ou mais novo.

```
npm test
```

## Regras de férias e 13º

- **1/3 de férias:** um terço de VB + GDIBGE + RT + função. Não tem PSS nem Funpresp. O IR é calculado em separado, deduzindo o maior entre dependentes e o desconto simplificado (R$ 607,20).
- **1ª parcela do 13º:** metade de VB + GDIBGE + RT + função do mês (proporcional aos meses trabalhados), sem descontos.
- **2ª parcela do 13º:** 13º integral (base proporcional + função proporcional aos meses com função) menos a 1ª parcela. PSS, Funpresp e IR são calculados sobre o valor integral, em separado da folha do mês.

Em todo cálculo de IR, a base deduz o maior entre as deduções legais (PSS, Funpresp, dependentes) e o desconto simplificado.

## Limitações conhecidas

- PSS acima do teto para quem está no RPPS sem limite (ingresso antes de 2013, sem migração) ainda não está cadastrado.
- Saúde suplementar: a faixa de renda usa VB + GDIBGE + RT + função do titular. O valor real é limitado ao custo do plano, que o simulador não conhece.
- A parte da substituição no 13º ("GRAT NAT - SUBSTITUICAO") e o IR correspondente não são simulados.
- A redução da Lei 15.270 usa o rendimento tributável do mês; só importa para rendas até R$ 7.350,00.

Os valores simulados podem conter erros e não substituem o contracheque oficial.
