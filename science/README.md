# Biblioteca científica da Gênese

O pacote externo `insumos-cientificos-v1.zip` tem SHA-256 `050475ed2f04e4bf3760b8e991549718abf55a90296ae67a51f7c556afae7083`. A pasta original de trabalho é `Travessia-Genese-Dataset-Cientifico-v0.1`, irmã do repositório. O ZIP reúne os insumos usados aqui, incluindo os acréscimos em `originais-piloto-v1/` e `ambiente-v1/`. A coleção ampla permanece fora do Git. Não extraia o ZIP no projeto.

## Compilar e verificar

Python 3.10+ com biblioteca padrão, sem rede. Use o diretório externo existente ou a raiz extraída. `--check` refaz os cálculos e compara os bytes dos perfis e manifestos. Omita a opção para gerar os arquivos. O build do jogo e a suíte Node usam só os artefatos versionados.

```powershell
$dados = '..\Travessia-Genese-Dataset-Cientifico-v0.1'
python -B science/compile_oaks.py $dados --check
python -B science/compile_environment.py $dados --check
python -B science/test_profiles.py
node --import ./tools/test-physics.mjs --test tests/natural-oaks.test.mjs tests/natural-site.test.mjs
```

Cada pasta de domínio tem três arquivos.

* `sources.json` registra as fontes aceitas, o escopo, a atribuição, a evidência da licença, o caminho relativo e o SHA-256 dos bytes efetivamente lidos. Os nomes de madeira e as autoridades taxonômicas têm correspondência explícita em `oaks/sources.json`.
* `schema.json` declara versão, domínio e campos no formato `[unidade, método, quantidade, mínimo, máximo]`. Os limites são verificações de plausibilidade do recorte. O compilador específico também verifica colunas, identidade, estados e unidades de origem. `profiles.py` valida os campos da saída, rejeita caminhos externos ao conjunto informado e usa uma lista de licenças por fonte.
* `manifest.json` associa cada derivado a tamanho, hash, amostras e incerteza disponíveis. Os hashes de schema e fontes usam a serialização canônica de `profiles.encode`. A saída `engine/src/<domínio>-profiles.json` contém apenas versão, domínio e parâmetros. UTF-8, LF, chaves ordenadas, sem relógio, geolocalização ou observações individuais.

Ao ampliar a biblioteca, revise as condições de uso, os aliases, o método e a unidade. Gere nova versão para qualquer mudança dos dados ou de sua interpretação. Preserve versões antigas de receitas e caches persistentes que dependam dos valores físicos. Os perfis do piloto caracterizam a apresentação na admissão e não alteram os grids persistidos.

## Evidência e atribuição

| Recorte | Fonte e uso permitido | Tratamento |
| --- | --- | --- |
| Estrutura dos carvalhos | Jucker et al. (2022), [artigo](https://doi.org/10.1111/gcb.16302), [Tallo v1.0.0](https://doi.org/10.5281/zenodo.6637599), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), [declaração dos autores](https://pmc.ncbi.nlm.nih.gov/articles/PMC9542605/) | Travessia selecionou cinco espécies, converteu cm em m e ajustou distribuições e regressões. Os identificadores dos estudos originais constam do manifesto e a tabela de referências está no conjunto externo. A atribuição acompanha o código distribuído. |
| Sombra, seca e encharcamento | Niinemets e Valladares, [apêndice A](https://doi.org/10.6084/m9.figshare.3565671.v1), [metadados CC0](https://api.figshare.com/v2/articles/3565671) | Síntese de especialistas. Ordem dos escores e erros padrão nessa sequência. Ausência de erro é `null`, distinta de erro zero. |
| Solo, crescimento, precipitação e frio | USDA NRCS [PLANTS](https://plants.sc.egov.usda.gov/DocumentLibrary/Pdf/PLANTS_Help_Document.pdf#page=3), informação vegetal de uso livre, [snapshot CC0](https://huggingface.co/datasets/lakerguy16/plant-data-sheets) | Descritores de adequação convertidos de polegadas, pés e °F. Altura máxima aos 20 anos e altura adulta não formam uma curva de crescimento. |
| Madeira | D. E. Kretschmann, USDA Forest Products Laboratory, [Wood Handbook, tabela 5-3a](https://research.fs.usda.gov/treesearch/download/37427.pdf#page=6) | Transcrição numérica externa. Densidade básica = gravidade específica × 1.000, massa seca por volume verde. MOE de flexão estática de corpos de prova verdes sem defeitos. Sem dados de dispersão individual. |
| Geologia | W. L. Emerick, D. D. Dickey e F. A. McKeown, USGS, [tabela 4](https://pubs.usgs.gov/of/1962/0041/report.pdf#page=16) | 15 de 16 amostras do tufo da subunidade F com todos os ensaios. Conversão de psi a MPa e g/cm³ a kg/m³. Mínimo, mediana, máximo e três correlações. Não atribuir ao cascalho fraturado do catálogo. |
| Textura e água | USDA ARS [ROSETTA](https://www.ars.usda.gov/pacific-west-area/riverside-ca/agricultural-water-efficiency-and-salinity-research-unit/docs/model/rosetta-class-average-hydraulic-parameters/), [equação de van Genuchten](https://www.ars.usda.gov/ARSUserFiles/20360500/software/141/rosetta.pdf) | Parâmetros publicados por classe. Os desvios padrão preservam a escala original, inclusive log10. Retenção volumétrica a 15.000, 330 e 100 cm de sucção. Condutividade saturada em m/dia difere de permeabilidade intrínseca. Saturação hídrica difere de porosidade total. |
| Clima | McCabe e Markstrom, USGS, [OFR 2007-1088, equações 7 e 8](https://pubs.usgs.gov/of/2007/1088/pdf/of07-1088_508.pdf#page=9) | Modelo mensal de Hamon. Tabela de 0 a 40 °C com passo de 1 °C. Multiplicar pelos dias e pelo quadrado da duração diurna em unidades de 12 h. Saldo climático = precipitação menos evapotranspiração potencial. Sem modelar neve, escoamento ou retirada de água do solo. |

Os recortes federais usam valores numéricos publicados por agências dos EUA, conforme [17 USC §105](https://www.copyright.gov/title17/92chap1.html#105) e [créditos do USGS](https://www.usgs.gov/information-policies-and-instructions/copyrights-and-credits). Os quatro insumos de madeira, rocha, hidráulica e clima são transcrições numéricas. Os hashes autenticam as transcrições locais. O acesso direto aos documentos originais para arquivamento retornou HTTP 403. Não incluímos fotos, código de terceiros, dados climáticos WorldClim, registros CIRAD sob CC BY-SA ou conteúdo das fontes não obtidas.

## Limites botânicos

A evidência para os cinco táxons é desigual. Há 346 árvores completas de *Q. alba*, 48 de *Q. macrocarpa*, 65 de *Q. nigra*, 475 de *Q. rubra* e 106 de *Q. velutina*. Uma árvore não representa um sítio independente. O piloto usa a distribuição conjunta dentro de cada espécie. A [revisão de Q. nigra](https://research.fs.usda.gov/feis/species-reviews/quenig) documenta respostas à inundação e à luz que dependem da fase de desenvolvimento.

A [síntese sobre Q. rubra](https://doi.org/10.1111/1365-2745.13375) descreve arquitetura e índice de área foliar. O [estudo de copa na Alemanha](https://www.nw-fva.de/fileadmin/nwfva/publikationen/pdf/nagel_2024_wachstum_und_waldbauliche_behandlung_der_roteiche_quercus.pdf#page=379) depende do povoamento e da competição. A [base urbana USDA](https://research.fs.usda.gov/treesearch/52933) cobre contextos de manejo diferentes. O [GAFAM](https://zenodo.org/records/14422003) mede macieiras jovens. Nenhuma dessas fontes foi usada para transferir ângulos, profundidade da copa, número ou tamanho das folhas aos cinco carvalhos. Os ramos, a textura foliar e a resposta à luz e ao vento continuam autorais. Altitude influencia a temperatura pelo modelo regional já existente. Faltam calibração local, idade individual, resposta à elevação absoluta e validação de campo independente.

Consulte a [integração e as provas](../docs/genese-perfis-naturais.md).
