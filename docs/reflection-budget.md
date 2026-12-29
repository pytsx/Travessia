# Custo de reflexos da água por cena

Comparação com `f66fb68` na mesma máquina. A referência é a campanha da Divina. O Titanic exercita a via direta do renderer e o Studio exercita edição, Play e publicação. As medições são locais em Chromium, WebGL 2 e ANGLE SwiftShader. Não há medição de placa de vídeo física.

## Resultado do experimento

Em 216 quadros por lado, o número de capturas caiu de 97 para 60. O tempo amortizado do reflexo variou −45,4% na mediana das nove situações e −28,4% no conjunto. A meta de redução de 40% foi atingida para esse indicador em software. O custo p50 por captura executada aumentou 20,0% na rodada final, de 346,28 para 415,46 ms. A economia vem principalmente das atualizações evitadas.

O p95 do desenho sincronizado variou −14,4% no agregado. Houve piora em 3 de 9 situações (Selva · Chuva, Titanic · Céu limpo, Titanic · Chuva). A comparação não permite projetar ganhos de FPS ou aprovar o desempenho em hardware.

O p95 de submissão CPU subiu de 68,6 para 71,2 ms. O tempo total sincronizado inclui também a espera pela conclusão do trabalho. A composição dos quadros com captura mudou, especialmente perto da margem. O temporizador em software não isola o custo de hardware.

| Jogo | Capturas | Reflexo amortizado em ms | Variação | Quadro p95 em ms | Variação |
| --- | ---: | ---: | ---: | ---: | ---: |
| Divina Comédia | 66 → 44 | 236,30 → 171,38 | −27,5% | 3.034,4 → 2.592,3 | −14,6% |
| Titanic | 31 → 16 | 28,64 → 16,02 | −44,1% | 781,2 → 749,3 | −4,1% |

| Cena | Capturas A → B | Reflexo por quadro em ms A → B | Variação | Quadro p95 em ms A → B | Variação | Erro RGB p50 / p99 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Selva · Céu limpo | 12 → 6 | 252,64 → 91,33 | −63,8% | 3.060,8 → 1.818,4 | −40,6% | 0,029 / 0,142 |
| Selva · Chuva | 13 → 12 | 247,06 → 313,99 | +27,1% | 2.466,0 → 3.247,9 | +31,7% | 0,287 / 0,470 |
| Selva · Tempestade | 8 → 4 | 220,10 → 64,35 | −70,8% | 3.089,0 → 1.972,2 | −36,2% | 0,011 / 0,024 |
| Jardim · Céu limpo | 12 → 6 | 250,70 → 136,78 | −45,4% | 2.707,9 → 2.620,6 | −3,2% | 0,030 / 0,126 |
| Jardim · Chuva | 13 → 12 | 292,16 → 327,23 | +12,0% | 3.211,9 → 3.039,3 | −5,4% | 0,967 / 1,140 |
| Jardim · Tempestade | 8 → 4 | 155,15 → 94,60 | −39,0% | 2.695,2 → 1.921,5 | −28,7% | 0,027 / 0,218 |
| Titanic · Céu limpo | 12 → 6 | 31,25 → 24,58 | −21,3% | 579,2 → 656,2 | +13,3% | 0,000 / 0,018 |
| Titanic · Chuva | 11 → 6 | 31,33 → 16,72 | −46,6% | 660,8 → 796,6 | +20,6% | 0,442 / 0,878 |
| Titanic · Tempestade | 8 → 4 | 23,32 → 6,75 | −71,1% | 1.157,7 → 522,4 | −54,9% | 0,008 / 0,036 |

| Acumulado | A · referência | B · orçamento |
| --- | ---: | ---: |
| Quadro p50 / p95 / p99 em ms | 973,6 / 2.846,6 / 3.365,1 | 833,8 / 2.436,9 / 3.247,9 |
| Submissão p50 / p95 / p99 em ms | 16,8 / 68,6 / 103,2 | 14,7 / 71,2 / 132,3 |
| Pixels planares | 14.303.232 | 8.847.360 |
| Draws planares | 6.990 | 4.254 |
| Triângulos planares | 11.891.599 | 7.799.183 |
| Draws totais | 62.157 | 59.421 |
| Triângulos totais | 47.954.960 | 43.862.544 |

| Passe efetivamente emitido | CPU A · p50 / p95 / p99 | CPU B | Timer WebGL A · p50 / p95 / p99 | Timer WebGL B |
| --- | ---: | ---: | ---: | ---: |
| lighting | 0,50 / 7,30 / 24,20 | 0,50 / 5,90 / 13,30 | 4,09 / 67,43 / 184,75 | 3,40 / 64,32 / 129,60 |
| reflection | 5,30 / 20,40 / 47,70 | 5,50 / 18,80 / 59,50 | 346,28 / 927,21 / 2.367,48 | 415,46 / 950,06 / 1.370,91 |
| world | 4,30 / 18,70 / 29,50 | 4,00 / 14,50 / 41,00 | 576,00 / 1.535,64 / 2.263,87 | 549,82 / 1.130,20 / 1.553,26 |
| hands | 3,40 / 12,40 / 18,70 | 3,00 / 15,30 / 24,10 | 33,69 / 91,15 / 141,53 | 30,20 / 101,38 / 189,85 |
| hdrAO | 0,10 / 0,50 / 1,80 | 0,10 / 0,80 / 3,00 | 2,81 / 8,98 / 40,23 | 2,44 / 9,04 / 12,23 |
| hdrMeterBloom | 0,10 / 1,60 / 6,00 | 0,10 / 0,50 / 9,40 | 1,41 / 12,55 / 31,94 | 1,25 / 9,55 / 25,43 |
| hdrTemporal | 0,00 / 0,20 / 3,40 | 0,00 / 0,20 / 1,10 | 16,34 / 41,17 / 70,79 | 15,90 / 39,50 / 48,44 |
| hdrFinish | 0,10 / 1,10 / 3,70 | 0,10 / 0,80 / 4,90 | 14,75 / 42,74 / 71,67 | 13,55 / 33,10 / 50,23 |

Tempos por passe em ms. O custo de submissão da fase de reflexão em todos os quadros, incluindo os pulados, foi 0,10 / 13,80 / 23,60 → 0,10 / 10,60 / 21,50 ms (p50 / p95 / p99). O alvo planar ocupa nominalmente 1,125 MiB incluindo profundidade. Alvos observados na Selva, Jardim e Titanic, respectivamente, em MiB, A → B, 14,33 → 14,33 · 14,33 → 14,33 · 5,66 → 5,66. Nenhuma liberação de alvo durante cada série. A estimativa exclui alocações internas do driver, buffers do canvas e recursos não observados. A confiança da água permaneceu em 1 em todos os pares medidos.

Durante o ajuste inicial, a luminária refletida do Jardim se deslocava com a câmera em movimento. O limite de paralaxe conserva mais atualizações nesse caso. Na região do Jardim com chuva, o erro médio RGB no pior quadro passou de 1,821 para 1,140. O p95 do erro temporal passou de 2,503 para 1,839 com 6 e 12 capturas, respectivamente. Na Selva com chuva, o erro médio RGB no pior quadro passou de 0,644 para 0,470. O p95 do erro temporal passou de 0,937 para 0,571 com 6 e 12 capturas, respectivamente. Os dados da tabela já incluem a correção. A comparação entre rodadas trata apenas de qualidade e quantidade de capturas. Os tempos foram calculados exclusivamente dentro da rodada final. A imagem de referência do quadro 12 do Jardim é idêntica nas duas rodadas. A nova cadência reduz o deslocamento do reflexo da luminária, com pequenas diferenças residuais durante o giro.

Validação local na base ensaiada com 1.467 testes aprovados, builds dos jogos e Studio, controles WebGL de iluminação, captura, F9, jogo de distribuição offline, água rasa, travessia e exportação do Studio.

## Onde o trabalho acontece

1. Antes da mudança, cada chamada a `mirror` criava um Reflector, um alvo e uma função de atualização. `renderWorld` executava todas. A árvore de matrizes já era atualizada uma vez. O desperdício vinha de repetir seleção, limpeza e renderização do mundo para cada espelho elegível no mesmo quadro, inclusive planos equivalentes. Com uma única água, o custo dominante do reflexo é a cena refletida na cadência escolhida.
2. `pipeline.sceneLighting` liga iluminação, ambiente e clima ao host. `daylight.prepare` trabalha antes dos espelhos, com profundidade estática reaproveitada, composição dinâmica e dispersão. Invalidação de sombras pode reativar três envios ao renderer. `light.main` e seleção da câmera principal continuam ocorrendo após a fase de reflexos. O espelho preserva as sombras preparadas, o recorte oblíquo, a seleção com a câmera refletida e a restauração das instâncias. Ocultar um objeto fora da câmera principal pode destruir seu reflexo.
3. A campanha grava mundo e mãos no alvo linear HDR com profundidade. Na resolução ensaiada, mundo e histórico têm 512 × 288, oclusão 256 × 144, exposição 1 × 1, realces 128 × 72, bloom 64 × 36 e 32 × 18, seguidos da composição para a tela. A água é transparente na campanha. O Titanic conserva o caminho direto próprio. Nenhum desses passes foi desligado. `post` e o histórico temporal continuam pertencendo ao display.
4. `waterSurface` combina o reflexo com `heavens`, atmosfera, inclinação das ondas, Fresnel, absorção, transmissão, cáusticas e as fontes do host. O único peso novo ajusta a parcela da imagem que continua confiável. A alternativa especular usa o céu ao vivo e quatro amostras analíticas compartilhadas em células de oito unidades. Cada uma conserva a direção e radiância da fonte pontual dominante acima da água, sem geometria ou oclusão. Durante degradação, no máximo uma amostra é atualizada a cada dois quadros. Não há câmera, cubemap, leitura da GPU ou textura adicional para essas amostras. `indirect.js` mantém seu LightProbeGridWebGL de luz difusa separado.
5. SSR ficou fora do candidato. A profundidade do mundo é escrita no mesmo alvo que a água usa durante o desenho. Consumir essa textura ali criaria uma dependência de leitura e escrita no mesmo passe. Separar a água, conservar cor e profundidade e calcular confiança acrescentaria trabalho e ainda exigiria uma alternativa para objetos fora da tela. Os controles abaixo medem o caminho existente. Não houve medição de uma implementação SSR.
6. `render-submissions` continua opcional. Com `?profile=1&gpuPasses=1&drawCategories=1`, o F9 inclui as fases, as categorias de draws e, nos registros detalhados dos quadros, `reflexos` e até 16 decisões em `reflexos: superfícies`. Há cobertura, visibilidade, distância, Fresnel estimado, idade, cadência, motivo, confiança, custo CPU da captura, pixels, chamadas e triângulos. O temporizador GPU é da fase de reflexão inteira. A estimativa `reflectionTargets` conta uma vez cada alvo alocado. Fora do diagnóstico detalhado não se criam consultas por superfície.

## Contrato e validade

```js
const reflections = { version: 1, maxCaptures: 1, reuse: 2, specular: true }
sceneLighting(scene, profile, { sky, quality, reflections })
// Em uma troca de coordenadas ou de conteúdo da região
invalidateReflections(scene)
```

Também é possível usar `configureReflections(scene, reflections)` sem recriar a iluminação. O limite de 1 a 8 vale para tentativas em uma chamada de renderização de uma cena, inclusive uma projeção rejeitada. Os três hosts chamam o caminho uma vez por vista apresentada. Sem perfil explícito, o teto é um, o multiplicador é um e as sondas locais ficam desligadas. O perfil de campanha, viagem e exterior do Studio usa teto um e multiplicador máximo dois.

- Reutiliza as larguras de 256, 512 e 768 ajustadas ao aspecto e ao canvas, com períodos de 4, 2 e 1 e o quadro adicional de chuva estável. Gelo e superfícies com rugosidade abaixo de 0,22 conservam o período base. Entre superfícies que compartilham o alvo, prevalece a exigência de maior nitidez. Movimento reduz a extensão do intervalo. Quando a translação da câmera multiplicada pela distância focal do alvo e dividida pela profundidade estimada da água atinge cinco texels, a cadência volta à original. É um critério de atualização. A matriz projetiva permanece a da captura.
- O recorte homogêneo da caixa dos setores visíveis estima a fração da tela no plano em repouso. É um limite aproximado e não mede oclusão. O gestor pondera a cobertura, distância, Fresnel estimado da direção de visão, rugosidade, movimento, alterações de luz e clima, idade e espera. A espera crescente evita inanição. Fora do frustum, sem índices, invisível ou com a câmera abaixo do plano não há captura. A contribuição de manchas distantes diminui gradualmente até tamanho subpixel.
- Só compartilha no mesmo registro com plano e distância de recorte idênticos. Identidade da câmera, camadas, projeção, contexto, tempo, pose e tamanho condicionam a validade. A tolerância de escala de lente equivale a até um texel na borda. No primeiro ensaio, comparar a lente bit a bit durante a acomodação da câmera forçava 16 capturas em 16 quadros da Selva. A matriz aplicada à água é sempre a da última imagem efetivamente obtida. Reuso nunca copia a nova matriz da câmera para a imagem antiga.
- Alterações de luz e movimento antecipam a renovação. Sob contenção, idade, tempo, deslocamento e clima reduzem a confiança suavemente. O retorno de uma imagem vencida recupera o peso gradualmente. Uma projeção incompatível, limpeza sem captura válida ou mudança de mundo impede a amostragem imediatamente. O céu cobre a parcela ausente. Em uma descontinuidade real, misturar pixels de outra região produziria uma imagem incorreta.
- Cada material registrado mantém uma referência ao alvo. Descartar o último proprietário libera o alvo e o listener de restauração do contexto. Saída de campo, simples espera ou troca de prioridade preservam recursos. Rebase, reinício, volta do rio e fim de pré-aquecimento descartam a validade da imagem sem liberar uma textura ainda usada.

## Controles causais em WebGL

Cena de controle com HDR, luz e sombras ativas, uma câmera e geometria idêntica. Nos quatro primeiros pares a ordem é A, B, B, A. “Renderizações” conta chamadas ao renderer, enquanto “draws” conta desenhos WebGL. Os dois últimos pares exercitam equivalência e contenção.

| Variável alterada | Renderizações A → B | Draws A → B | Triângulos A → B |
| --- | ---: | ---: | ---: |
| Filtro de instâncias do olho refletido | 10 → 10 | 13 → 13 | 3.864 → 2.040 |
| Invalidar sombras | 10 → 13 | 13 → 16 | 2.040 → 3.973 |
| Reiniciar histórico HDR | 10 → 10 | 13 → 13 | 2.040 → 2.040 |
| Invalidar só o planar | 9 → 10 | 11 → 13 | 1.932 → 2.040 |
| Mudar o recorte de uma das duas águas | 10 → 11 | 14 → 16 | 3.866 → 5.798 |
| Limitar dois planos distintos a uma tentativa | 11 → 10 | 16 → 14 | 5.798 → 3.866 |

O filtro reduziu de 1.932 para 108 os triângulos no alvo refletido com dois draws, sem diferença em nenhum byte RGBA. Esse lote sintético tem 160 instâncias, 152 fora do campo. A habilitação do filtro continua sendo decisão do lote. Essa economia não é atribuída à campanha. O marcador totalmente fora do frustum principal deixou 1.294 pixels vermelhos no reflexo.

Sem água, com mancha distante, em reuso ou após remover o último proprietário houve zero capturas. Uma invalidação induziu uma captura nova. Quatro ciclos de anexação e descarte de um coproprietário mantiveram 7 geometrias, 18 texturas e 14 programas. Os controles validam também restauração do alvo, atualização da árvore e das sombras, contagem das instâncias, matriz retida, propriedade e liberação final.

O teste da ponte ativa o vínculo de campanha Selva–Aqueronte e posiciona o jogador em dois pontos da rota. Em dois ciclos de ida e volta, a troca de origem invalida a imagem da região de chegada antes do desenho. O retorno renova o reflexo uma vez no mesmo alvo da Selva, sem descarte prematuro.

## Protocolo e limites

- Chromium offline, WebGL 2, 512 × 288, qualidade 1, escala fixa, sementes 234890, 234895 e 1912. A Divina começa na campanha normal. A câmera é posicionada na margem do rio. O Titanic conserva o barco e a iluminação marítima. Céu limpo e tempestade usam posição fixa com a câmera natural do host. Chuva acrescenta avanço de 0,055 unidade por passo e giro senoidal de amplitude 0,23 radiano. Noite está presente na Selva. Cada par compara as mesmas matrizes de câmera, entradas de luz e clima, índices de água e resolução.
- As duas variantes foram executadas na mesma afinidade de sete CPUs lógicas. Os outros testes usaram as duas restantes. Cada situação aquece seis quadros por variante, depois alterna seis blocos de quatro quadros por braço em ordem AB, BA. São 108 aquecimentos e 432 quadros medidos. O relógio lógico avança 1/60 s por passo. O ensaio usa os builds de teste para controlar pose e relógio. O teste de distribuição separado entra pelos menus, joga com o teclado e exporta o F9 sem acesso a `lab`.
- Quadro mede a chamada de desenho até a leitura síncrona de um pixel, incluindo espera. A submissão CPU mede até o retorno do desenho. Nem uma nem outra representa FPS de jogo ou tempo completo de simulação. Os PNGs são coletados depois da medição. Os intervalos nativos de `EXT_disjoint_timer_query_webgl2` não se sobrepõem. Consulta ausente ou inválida fica nula e nunca é imputada como custo zero. A distribuição por passe considera emissões efetivas.
- Custo amortizado é a soma dos tempos válidos do reflexo dividida por todos os quadros da situação, incluindo os que reaproveitam a captura. A mediana da redução compara os nove percentuais pareados, com o mesmo peso para cada trecho. Também são informados o resultado agregado e o p50 de uma captura emitida. O p95 agregado é calculado com os 216 quadros por variante. Com 24 amostras por situação, o p99 local é o máximo observado. A leitura de temporizadores em software é sensível a concorrência e escalonamento. A aceitação em GPU física e a inspeção na resolução alvo continuam pendentes.
- `summary.json` inclui p50, p95 e p99 por etapa, VRAM nominal dos alvos observados, contadores, motivos e erro absoluto médio RGB entre PNGs. O erro temporal compara as variações entre quadros adjacentes. A metade inferior é uma aproximação espacial, sem segmentação de água. Erro pequeno na média não exclui diferenças locais.

## Reprodução local

A partir da raiz do candidato com Node, FFmpeg e Chromium compatíveis, aponte `CHROME_BIN` para o executável. A referência exige uma cópia isolada em `f66fb68` com dependências instaladas.

```sh
git worktree add --detach ../reference f66fb68
(cd ../reference && npm ci && node tools/build.mjs --test divina-comedia titanic)
npm ci
npm test
npm run build
node tools/build.mjs --test divina-comedia titanic
node tools/build-studio.mjs --test
node tools/reflection-controls-browser.mjs
node tools/reflection-release-browser.mjs
node tools/reflection-regions-browser.mjs
node tools/daylight-browser.mjs
node tools/gpu-pass-profiler-browser.mjs
node tools/draw-submissions-browser.mjs
node tools/studio-water-browser.mjs
node tools/studio-river-crossing-browser.mjs
node tools/reflection-budget-browser.mjs ../reference/dist dist dist/reflections
node tools/reflection-summary.mjs dist/reflections
```

Para homologar com aceleração, rode o comparativo com `NATIVE_GPU=1` e confira o renderer efetivo nos dados. Isso remove a seleção explícita de SwiftShader, sem garantir aceleração. Aumente `WIDTH`, `BLOCK` e `REPEATS` para a resolução e a duração da máquina alvo. Use uma pasta de saída vazia por execução e mantenha os jogos na mesma qualidade.
