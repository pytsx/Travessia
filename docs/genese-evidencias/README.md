# A árvore e o talude

Na Divina Comédia, abra **Campanha**, informe um nome novo, clique em **Usar semente 234890 · 100 mil anos** e inicie. Para repetir a segunda viagem, troque a idade por **200000**. Depois de chegar à Selva, feche e reabra o mesmo HTML, no mesmo navegador, e use **Continuar**. Para autoria, abra [Vale.json](Vale.json) no Studio e entre em **Ambiente → Gênese de mundos vivos**. O [contrato](../genese-mundos-vivos.md) descreve campos, pintura, histórico, publicação e limites de cada anfitrião.

A base do A/B é `eaa5e15b7ae7eacc6f565c98e405df2bdd583094` (#509). A recuperação de `d580bf3a3d08ce86565e302738b8d5310976f085`, sobre o trabalho da #486, reproduziu a árvore Git `abca660818338c7a51974bdfba3dbc9b450f8137` antes da composição. Os commits publicados têm novas identidades. A revisão também incorpora a atualização posterior da main em `f0fbfa4289a12116cb650f140b38d77d3b9fad0f` (#506). A composição mantém o receptor de água da cena no material estrutural e aplica o crescimento à mesma geometria. Os tempos, as duas viagens, as capturas e as medições geométricas deste comparativo foram coletados sobre #509 antes da sincronização de materiais.

## Controle de geometria

| Referência da main | Crescimento direcional |
| --- | --- |
| ![Galho entra no talude](encosta-antes.jpg) | ![Galho cresce junto à encosta](encosta-depois.jpg) |

A câmera observa a árvore em x = −43,277 e z = 13,951. Os dois quadros vêm da cena nativa, ao meio-dia, com a mesma câmera e fase de vento. O controle mantém a floresta original, sem a etapa de envelhecimento em ambos os lados. O terceiro caso usa a mesma semente com sucessão habilitada. Ele muda a ocupação e serve para medir o resultado da formação.

| LOD 0 em repouso, semente 234890 | Main | Mesmas árvores com correção | 100.000 anos |
| --- | ---: | ---: | ---: |
| Árvores no manifesto | 194 | 194 | 141 |
| Com vértice aéreo mais de 5 cm abaixo do solo | 24 | 0 | 0 |
| Com triângulo aéreo de sinais opostos | 24 | 0 | 0 |
| Vértices de raiz abaixo da superfície | 100.945 | 100.945 | 72.340 |

Os [resultados](galhos.json) usam a visita real após preparar a transição de capítulo. O controle compara posição, escala, rotação, variante, folhas e presença de obstáculo. São 516.787 vértices e 608.917 faces de madeira aérea nas duas versões em LOD 0. A menor altura relativa de vértice passou de −8,599 m para +0,441 m. A cobertura na Selva formada mantém a espécie e deixa a ocupação responder à história.

A contagem inicial comunicada era 23 árvores com cruzamento. Este verificador encontrou 24 na base usando um vértice estritamente acima e outro estritamente abaixo por face. A causa da diferença de uma árvore permanece aberta. São contados vértices com `limbGroups > 0` e faces com três vértices aéreos. Troncos, transições mistas, raízes e folhas ficam fora desse critério. A raiz tem contagem própria.

O segundo teste calcula a menor folga no recorte entre cada face aérea e a triangulação do terreno. Além dos vértices de madeira, examina interseções das arestas com linhas da grade, diagonais e vértices do terreno dentro da projeção da face. Conta inclusive faces inteiramente enterradas. A tolerância é 0,01 mm. A menor folga **de vértice** não é uma cota para a distância de todas as faces.

- A referência usa a main e os candidatos cobrem 234890 no controle, 100 mil e 200 mil anos, 234891 aos 100 anos, 234898 aos 100 mil e 60135 aos 200 mil.
- Cada caso tem três níveis de detalhe e quatro poses. Repouso e vento de intensidade 2,6 nos instantes 2,7 s, 6,2 s e 11,9 s. Foram 882 instâncias somadas entre os seis candidatos. As 72 avaliações retornaram zero faces penetrantes, sem troca de método de ancoragem de raízes nem déficit residual acima de 1 mm.
- [WebGL2](webgl.json) executou o trecho real do shader por transform feedback. Entre 81.261 pontos, o maior erro em relação à CPU ficou abaixo de 0,0000024 nas coordenadas locais do modelo. Isso confere a etapa de crescimento anterior à pose. A auditoria de vento usa a pose canônica da CPU. O teste de contato consulta a madeira deformada na fase estreita e confere se a busca espacial inclui a face atingida.
- As imagens usam Chromium com SwiftShader. Os ramos mais verticais ainda podem parecer finos e retos. A avaliação visual e o custo em uma Intel Arc 140T continuam em aberto. As amostras não dão garantia para toda espécie, semente, rajada ou colisão extrema.

## Do carregamento ao último capítulo

O [registro do HTML distribuído](campanha.json) foi obtido sem rede pelo botão da campanha. Foram 17 estados até o ano 100.000 e nenhum estado de formação repetido no retorno ao perfil. Um teste separado força a restauração fria, compara todos os campos com a origem e recusa dados corrompidos ou vinculados a outra idade ou vento.

| Semente inicial 234890, origem de fogo | Capítulos | Passos a 60 Hz | Vitórias do jogador | Vitórias dos guias |
| --- | ---: | ---: | ---: | ---: |
| 100 mil anos | 8 | 27.836 | 85 | 2 |
| 200 mil anos | 8 | 28.133 | 91 | 3 |

O piloto inicial mirava em linha reta e entrava na correnteza de uma curva antes da marca da Preguiça. A encosta já existia no mapa sem formação. Em rotas com subida direta maior que um metro por metro, o ensaio opcional de Gênese usa a margem seca e o corredor do jogo como pontos de passagem. O ajuste afeta apenas os comandos do piloto de teste. A campanha mantém dano, controles, limite de tempo, movimento, barca, combates e interações. Esta prova usa a simulação do jogo sem renderizar cada quadro.

O navegador também verificou o save v4 de Veredas e a contagem de árvores no retorno. A reabertura recompõe os campos regionais da receita em fatias, sem publicar anos intermediários. O teste automatizado confere a retirada da árvore, a cerca, os lotes de escavação, a colisão e a vegetação rasteira após descarte e retorno. O Studio gerou por pintura um vale com 199 árvores e 4.349 pontos totais, desfez e refez a operação, publicou e reabriu o jogo com uma pedra carregada. O editor empacotado reabriu a receita e o mapa. O teste de bordas compara todas as matrizes de quatro domínios independentes com uma solução maior, incluindo os cantos. A evolução no presente continua limitada aos sistemas descritos no contrato.

## Custo de preparação

Tempos em ms de CPU medidos com o relógio monotônico do Node 24.24.0 em host compartilhado AMD EPYC 9V74. As amostras brutas ficam em [Divina](cpu-divina.json) e [região e Studio](cpu-regiao.json). Incluem variação de carga do host e coleta de memória. A medição exclui renderização, leitura do IndexedDB, geração da malha voxel fina e espera pelo navegador. As linhas de custo têm escopos distintos.

| Trabalho medido | Mediana | P95 |
| --- | ---: | ---: |
| Divina, montagem do mapa original | 87,224 | 98,573 |
| Divina, montagem aos 100 mil anos com estados | 252,538 | 297,698 |
| Divina, montagem com campos já lidos | 143,676 | 279,654 |
| Crescimento das 194 copas com envoltórias aquecidas | 12,844 | 22,734 |
| Veredas, 96 × 96 m aos 240 anos | 42,887 | 70,480 |
| Mesma janela experimental aos 100 mil anos | 49,770 | 71,249 |
| Mesma janela experimental aos 200 mil anos | 50,432 | 380,097 |
| 400 consultas em 16 páginas de 6 × 6 m na região residente | 0,139 | 0,465 |
| Studio, montagem do vale sem formação | 19,997 | 34,488 |
| Studio, mesma pintura com formação | 55,187 | 104,178 |

A Divina usou três aquecimentos e 11 medições por condição. As regiões e o Studio usaram cinco e 21. A montagem de região com históricos retidos é bem mais cara que a consulta residente. O pico de 380 ms merece atenção se uma consulta fria precisar concluir o trabalho no mesmo quadro. O streaming antecipa regiões por etapas. O custo total por quadro em GPU permanece por medir.

## Reprodução

Instale as dependências com `npm ci` na raiz e defina `CHROME_BIN` para o Chromium disponível. Para reproduzir somente o controle, copie o verificador sem alterações para uma árvore de trabalho da main indicada, com as respectivas dependências instaladas. O sinalizador `REFERENCE` permite guardar as violações esperadas da base.

```sh
mkdir -p dist/proofs
git worktree add --detach ../genese-ref eaa5e15b7ae7eacc6f565c98e405df2bdd583094
cp tools/genesis-crown-audit.mjs ../genese-ref/tools/
out="$PWD/dist/proofs"
(cd ../genese-ref && npm ci && REFERENCE=1 node --import ./tools/test-physics.mjs tools/genesis-crown-audit.mjs "$out/antes.json" && node tools/build.mjs --test divina-comedia)
node --import ./tools/test-physics.mjs tools/genesis-crown-audit.mjs dist/proofs/depois.json
AGE=100000 node --import ./tools/test-physics.mjs tools/genesis-crown-audit.mjs dist/proofs/formacao.json
for pair in 234890-200000 234891-100 234898-100000 60135-200000; do
  SEED=${pair%-*} AGE=${pair#*-} node --import ./tools/test-physics.mjs tools/genesis-crown-audit.mjs "dist/proofs/ensaio-$pair.json"
done
node tools/genesis-compare.mjs
npm run build
node tools/build.mjs --test divina-comedia veredas
node tools/genesis-crown-browser.mjs ../genese-ref/dist/test-index.html dist/antes
node tools/genesis-crown-browser.mjs dist/test-index.html dist/depois
AGE=100000 node tools/genesis-crown-browser.mjs dist/test-index.html dist/formacao
node tools/genesis-divina-browser.mjs
node --import ./tools/test-physics.mjs tools/genesis-crown-gpu.mjs
for age in 100000 200000; do
  GENESIS_AGE=$age node --import ./tools/test-physics.mjs --test --test-name-pattern=fire games/divina-comedia/tests/travessia.test.mjs
done
node studio/workspace/genesis-browser.mjs
node tools/genesis-browser.mjs
node tools/genesis-benchmark.mjs docs/genese-evidencias/Vale.json
node --import ./tools/test-physics.mjs tools/genesis-crown-benchmark.mjs
npm test
```
