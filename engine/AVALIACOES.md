# Ensaios de visibilidade, movimento, pose e composição

## Procedimento

No Node 24, após npm ci, defina CHROME_BIN para o Chrome ou Chromium. Comandos para shell compatível com Bash.

```sh
npm test
node tools/benchmark-adapters.mjs
node tools/build.mjs --test --trials
export PAIR=dist WEATHER=storm
CONTROL=grid TRIAL=rapier node tools/benchmark-world.mjs /tmp/fisica-
TRIAL=ccd node tools/benchmark-world.mjs /tmp/pose-
CONTROL=post TRIAL=composer node tools/benchmark-world.mjs /tmp/efeitos-
STABILITY=1 CONTROL=post TRIAL=composer node tools/benchmark-world.mjs
```

O arquivo de teste traz os dois caminhos. A query trial escolhe o candidato no laboratório. O build comum ignora essa opção. Os jogos de produção seguem com a grade, o AnimationMixer, a solução analítica e o modo direto. Os ensaios usam Three.js r180 (MIT) e Rapier 0.19.3 (Apache-2.0), este último apenas como dependência de desenvolvimento. Os ensaios acrescentam cerca de 2,19 MiB ao HTML de teste. Não distribuir esse pacote como produto.

Chromium sem rede, SwiftShader, 480 × 270, tempestade, câmera em movimento, RNG 131, seed 234890 no Éden e 1912 no Titanic. Quatro quadros de aquecimento e 48 por variante, ordem intercalada, leitura síncrona de pixel. PNG nos quadros 7, 23 e 47. A duração inclui o trabalho gráfico. Cada linha é uma comparação independente, sujeita à carga do executor. Não comparar tempos absolutos entre linhas. Em todas as linhas, **48/48** quadros de cada lado excederam 33,33 ms. Nenhuma conclusão sobre FPS em GPU física.

| Controle → candidato | Mapa | p95 em ms | Máximo em ms | Maior diferença RGB de 0 a 255 |
|---|---|---:|---:|---:|
| Hi-Z corrigido → frustum padrão | Éden | 623,1 → 600,5 | 759 → 612,3 | 0 |
| Hi-Z corrigido → frustum padrão | Titanic | 242,9 → 234 | 374,7 → 357,3 | 0 |
| Grade → Rapier | Éden | 639,9 → 655,1 | 836,4 → 798 | 0 |
| Grade → Rapier | Titanic | 210,6 → 232,2 | 301,9 → 247,4 | 0 |
| Analítico → CCD | Éden | 708 → 756,9 | 2445,9 → 1166,9 | 79 |
| Analítico → CCD | Titanic | 359,9 → 431,9 | 523,5 → 492,8 | 0 |
| Post opcional → Composer | Éden | 471,9 → 647 | 620,5 → 664,8 | 233 |
| Post opcional → Composer | Titanic | 192,5 → 285,3 | 198 → 315,4 | 243 |

## Decisões e reversão

**#62.** A [rodada de visibilidade](https://github.com/pytsx/Travessia/pull/69#issuecomment-8077796658) partiu da correção 732b774. Frustum/Box3 e profundidade WebGL2 são o padrão. Triângulos adicionais de 0,003% e 1,21% respectivamente. O teste inclui um giro junto ao plano próximo, restauração entre vistas, escalas e frestas. Para repetir o pré-filtro, use ?hiz=1.

**#66.** A física continua no plano XZ, com altura, ondas, gravidade, deriva e resgate a cargo dos sistemas atuais. O controlador cinemático recebe cilindros fixos e um sensor esférico. A câmera usa uma varredura de esfera e preserva a verificação de terreno. O ensaio visual movimenta uma cópia do corpo e consulta a câmera com o conjunto real de obstáculos a cada quadro para fixar a trajetória de referência. Os testes de contrato exercitam deslizamento, degraus, terreno e limites. Tempos para WASM + criação do mundo de 23,3 + 16,7 ms e 28,4 + 12,4 ms. Uma consulta de movimento e câmera junto aos obstáculos levou medianas de 0,66 → 31,58 µs e 1,06 → 448,32 µs no Node local. O custo depende da distribuição dos obstáculos e inclui a ponte JS/WASM. Preservar a grade. Reindexar ou chamar bindQueries(obstaculos, null) libera o mundo. O protótipo não substitui a física completa de corpos livres.

**#67.** O AnimationMixer amostra os clipes compartilhados. O motor reaproveita a lista de ações em cada atualização. Gait controla fase, frenagem e pesos. footPlacement ancora calcanhar e ponta no piso. pose-layer aplica compensação de ondas e queda. upper-body distribui o olhar e ajusta a pegada. Só os contatos de duas articulações mudam no ensaio. Em nove cadeias sintéticas por rodada, mediana de 21,83 → 74,54 µs. No alvo móvel alcançável com reinício da pose, erro máximo inferior a 0,00001 contra 0,188 unidade após oito iterações. No Éden, diferença RGB média de 0,0037. Manter a solução analítica, com testes de rampas, convés, mãos e transições. Sem trial=ccd a fábrica alternativa não é instalada.

**#68.** EffectComposer recebe o mundo em HDR. GTAOPass exige uma geometria adicional, UnrealBloomPass espalha altas luzes e OutputPass finaliza com ACES. Texturas WebGL alocadas ao fim da rota, indicador de memória sem estimativa de VRAM em bytes, de 37 → 46 e 26 → 35. Chamadas médias de 245 → 386 e 244 → 371.

Com câmera e relógio fixos, depois de oito quadros de acomodação, sobre oito leituras RGB, a luminância média em escala 0–255 caiu de 126,92 para 103,00 e de 85,13 para 54,24. A mudança média absoluta entre quadros caiu de 0,78 e 0,55 para menos de 0,001. A diferença segunda horizontal absoluta média subiu de 3,31 para 8,70 e de 3,73 para 5,66. É uma medida indireta de bordas de alta frequência, também afetada pelo contraste. A imagem mais estável em repouso perdeu a adaptação de exposição e a reconstrução temporal. Não há equivalência visual nem ganho de custo. Manter post.js como opção e o modo direto como padrão. Remover a query experimental ou reconstruir normalmente para sair dos ensaios.

## #73 — Composição da profundidade das sombras sem consultas síncronas

O diagnóstico exportado da Divina Comédia (2.564 quadros, 106 acima de 33,33 ms) atribuiu o maior estágio de CPU a `sombras: cópia de profundidade` em 94 dos 106 quadros atrasados. A etapa mede submissão e espera pelo driver, não tempo de GPU isolado. O caminho genérico de Three.js copiava a profundidade com um blit na GPU, mas consultava cinco estados UNPACK durante a operação. Substituímos esse caminho por um triângulo de tela, que sem filtragem inicializa a profundidade dinâmica com o cache estático antes de desenhar os oclusores móveis. Mantemos a mesma resolução, a mesma câmera, o mesmo teste de profundidade e o mesmo PCF; a volumetria continua a ler a textura combinada. Sem oclusores estáticos a engine simplesmente limpa a profundidade, como antes.

```sh
node tools/build.mjs --test
PAIR=dist WEATHER=storm SHADOW_CONTROL=blit SHADOW_PROFILE=1 node tools/benchmark-world.mjs /tmp/sombras-
node tools/daylight-browser.mjs
```

No ensaio intercalado de 48 quadros por modo, 480 × 270 em Chromium/SwiftShader, o custo médio **de submissão da composição** no Éden caiu de 1,744 para 0,129 ms (-92,6%); 240 consultas de estado passaram a zero. A composição nova acrescenta um draw de um triângulo em cada atualização com cache estático. A comparação inclui a chamada de cópia anterior ou o draw novo, mas não atribui separadamente a duração da execução no GPU.

| Jogo | p95 quadro completo (ms), controle → novo | Máximo (ms) | FPS médio | Maior diferença RGB |
|---|---:|---:|---:|---:|
| Divina Comédia — Éden | 684,5 → 701,2 | 827,7 → 779,3 | 2,179 → 2,180 | 0 |
| Titanic — mar | 242,3 → 255,9 | 280,6 → 281,8 | 5,782 → 5,891 | 0 |

No Titanic dessa rota não havia cache de objetos estáticos na captura de sombras, portanto não houve composições em nenhuma variante. Os seis PNGs dos jogos ficaram idênticos byte a byte entre as variantes. O teste isolado cobre as três resoluções, folhagem recortada por alfa, oclusores sobrepostos, movimento da luz e da câmera, remoção do oclusor estático e volumetria. A diferença máxima observada foi zero neste executor. Não há prova de ganho de FPS no pior quadro em GPU física, e o p95 do quadro completo oscilou para cima no ensaio; não confundir a redução do estágio alvo com a meta de 30 FPS. Validar no Windows com o monitor ligado (`?fps=1` e referência `?fps=1&shadowBlit=1`), exportando o diagnóstico após a mesma rota. Procurar a nova etapa `sombras: composição GPU` e conferir também o estágio seguinte: uma espera pode migrar para outra chamada ao driver.
