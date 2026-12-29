# Travessia — homologação integrada (commit 8)
**Baseline**: main 11ad4bca5b3ecd916a1e7b0fe1900c137052842e, tree e41e5cfd83af2c376e4c62962613e3e0e4a8ec7d.
**Candidato homologado**: árvore cumulativa de produto bf03d2dbcea098de56224d4f0b3a5618b18a3f36, contendo #379/#380/#381. Integrada na main 2f2020e3d020e1e0ff5d236cb797f77a20a9d3ea (árvore fd6358d1f0471bbc0608630ce83874a55836505d), verificada após o merge: os 19 blobs da #380 coincidem com a composição exata; a diferença em relação à árvore de produto homologada são exclusivamente quatro arquivos de testes de autoria (sem mudança no runtime).
Production HTML baseline SHA256 e265bd0194b0b3f68c84da7bc98ed352e12867749990221d516cc41c74191006, candidate bf89b5bc89a33b2a00275fdbf23d18759f3523196c694dde4208d7fa10cea707.

## Método
- Navegador Chromium real offline, ANGLE SwiftShader por software, HTML de produção, sem query ou `window.lab`, controles reais. Mesma resolução/configuração por cenário, sem captura de tela/vídeo durante as medições. Diagnóstico F9 padrão e rAF independente, dados brutos preservados.
- Duas alternâncias baseline/candidato da rota normal, uma do voxel e uma da ponte. A curta duração de cada contato real não permite 300 amostras por fase; mostramos n e não inventamos percentis (n=0, nulo). Uma experiência inicial de 300 frames parados foi descartada por avançar naturalmente o clima e perder a frente espacial.
- Os números são intervalos de apresentação e tempos CPU/driver no ambiente software; **não** são FPS da máquina Intel Arc do proprietário, tempo de GPU isolado ou promessa de desempenho. Heap JS não é RAM total/VRAM.

## Portas funcionais
| Cenário real de produção | Baseline | Candidato |
|---|---|---|
| Selva normal seed41/t52, atravessa frente de chuva e lança Brasa | PASS, ~30 m, chuva0 com origem .847 | PASS duas vezes, ~29–30m, chuva0 com origem .843–.847 |
| Umidade regional no save real | não disponível | origem .8213 contra destino .1939; 144 células, tick físico avança; reabertura .831 na origem |
| Brasa única paga + reabertura normal | PASS, 1 feitiço preservado | PASS, 1 feitiço preservado; estado regional e relógios preservados |
| Selva voxel24: 5 contatos e material genérico | PASS | PASS, ledger agora usa umidade atual; revisão2 |
| Viajar/sair/retornar, reconstrução e reabrir voxel | PASS | PASS, snapshot exatamente igual, sem chaves de campanha normal |
| Ponte real Selva→Aqueronte: entrada e reabertura | PASS | PASS, checkpoint uncleared sem duplicar vitórias; dois receptores regionais e 360 células ativas após atualização |
| CPU Rapier: carga, edição, lease, restauração, conservação | PASS | PASS, mesmo hash de superfície, restauração exata, backlog0, ≤12 residentes e ≤2 cargas por atualização |

A Brasa 500J remobiliza terra, não pedra; Meteoro 6000J remobiliza a mesma pedra. No candidato o ledger real registra umidade de terra=.01147 e pedra=.27144; o limiar da pedra passa de 1493.6J no baseline para 1664.58J no contato candidato. Os valores variam com o contato real e o estado local, não são um script do feitiço. Na campanha clássica o terreno continua heightfield não editável; a edição é no menu Selva24 existente, sem substituição escondida. O save clássico retoma o ponto inicial do capítulo, não a posição arbitrária. A ponte prova entrada/reabertura, não declara vitória do combate nesta prova.

## Desempenho — quantis F9 em ms (software)
| Cenário | n baseline→candidato | p50 | p95 | p99 |
|---|---|---|---|---|
| Normal, mediana dos quantis de 2 runs | 119,107→124,115 | 99.95→75.00 | 1074.90→1158.25 | 1316.60→1799.95 |
| Voxel24, 1 par | 376→379 | 266.6→266.7 | 983.2→916.7 | 1733.3→1433.2 |
| Ponte, 1 par | 108→110 | 666.6→583.3 | 2816.6→1050.0 | 5149.7→1616.7 |

Normal, por execução: p50/p95/p99 83.3/1116.6/1416.5→66.6/1249.9/1866.6; depois 116.6/1033.2/1216.7→83.4/1066.6/1733.3. Callback CPU médio 38.78→51.42 e 28.26→36.05 ms/frame. O p99 piorou nas duas execuções normais; não declarar ganho geral de desempenho. Em ambas, a diferença se concentra em reflexão e desenho do mundo HDR, não nos novos sistemas: etapa de clima +.316/+ .268 ms/frame e vegetação +.416/+ .180 ms/frame; etapa HDR mundo +4.998/+4.571; reflexão +5.018/+2.310. O próprio baseline teve reflexão 10.455 vs .623 ms/frame, uma grande variação de driver/software. A hipótese de custo do céu precisa da prova A/B separada.

### Memória/custos observados
- Normal: 212MB heap JS em ambos no primeiro par, 130 geometrias, 60 programas, 59→60 texturas (mapa espacial), HDR7; ponte 133 geometrias, 83 programas, mesma única textura adicional; voxel 97 geometrias, 38 texturas, 45 programas, HDR7 sem mudança.
- Voxel: 9–12 residentes, 72 regiões com cobertura, máximo idêntico 27.826 triângulos distantes e 921.304 bytes; zero duplicata/stale visível/inflight nos checkpoints. Fila de refinamento pendente 0–10→0–11 com cobertura integral e um resultado desatualizado descartado (não é dívida física).
- SDF CPU n50 por variante: impulso p50/95/99 26.511/34.862/44.957→25.821/30.811/37.091ms; restauração 25.691/33.746/125.896→24.691/30.066/55.187; lease temporária 26.915/54.675/105.952→25.769/94.777/165.631; brush 26.126/34.598/43.735→26.382/39.217/159.709. Medianas próximas e tails instáveis; restauração e conservação corretas, nenhuma promessa de aumento de FPS.
- Selva streaming CPU n500: 9.124/14.259/24.306→8.518/16.688/33.541ms. O limite de cargas/residentes foi verificado deterministicamente.

### Isolamento causal do céu (diagnóstico, não gameplay/timing de produção)
No candidato exato, mesma campanha/seed e câmera natural após andar ao rio (z24.12), 780×500, chuva .2508. Congelou-se apenas a apresentação diagnóstica; nenhuma simulação, clima ou material foi modificado. Alternância da uniform existente original/direcional/direcional/original, 20 frames medidos em cada bloco após aquecimento, sem screenshots/compressão. Mesma assinatura exata de alvos/draws/triângulos em ambos os modos (2 assinaturas), 20 capturas de reflexão por ramo, mesmos recursos 128/60/59.
- Original n40, render+gl.finish software p50/p95/p99 3.3/4.9/14.7 ms.
- Direcional n40, 3.6/8.5/12.9 ms.
- Blocos sequenciais: original 3.3/4.9/14.7; direcional 3.8/5.8/7.3; direcional 3.4/9.5/12.9; original 3.2/4.9/6.6.
- Estado real de mundo/câmera intacto. gl.finish neste backend se aproximou do tempo de submissão; não é timer GPU. Não reproduziu aumento sustentado de ~5 ms no p50 do shader isolado, embora p95 varie. A piora de cauda da jornada normal continua registrada; não atribua causalmente todo o custo ao céu nem declare desempenho aprovado em hardware.

## Prova suplementar na mesma campanha (PASS)
HTML de teste do candidato exato, diagnóstico exclusivamente de leitura, seed234890. Após caminhar com controles nativos, pressionou cinco regiões de grama e o tronco real t:130, deflexão 3,10 cm; voltou a 1,56 mm ao cessar contato. Salto: pressão zero. Em seguida, sem mudar pose programaticamente, efetuou Brasa com mira calculada a partir da posição real e controles de teclado/mouse; acertou t:130 na primeira tentativa paga. Ledger: 500 J alocados, 2 J efetivamente aplicados, 498 J não aplicados (limite da resposta elástica), deflexão 4,03 cm. As matrizes reais de madeira/copa compartilham a mesma pose, o conjunto de recursos vegetais não mudou. Vento avançou, 29.589 linhas de grama e 21.760 bytes de estado do solver.

Na mesma sessão, segunda Brasa paga atingiu a caixa real crate:0:234890, sob chuva 0 e umidade local .143. Recibo térmico único dante-thermal-0/2:0: entrada600J = retidos600J + rejeitados0J, ΔT5 K, tick820. Caixa acendeu (heat0→1); persistência do receptor 595,98J medidos após resfriamento natural e 561,00J ao reabrir a campanha com o relógio avançado, ainda acesa. Duas conjurações pagas preservadas, sem novas vitórias; nenhuma exceção JS, GL ou rede. Fotos e gravação real separadas das medições. A tentativa inicial falhou porque o roteiro reutilizava mira anterior após caminhar; a prova final apenas corrige os controles reais do teste, não altera o runtime.

## Reproduzir e entender os limites
As seis ferramentas em `tools/commit8-*.mjs` reproduzem campanha, voxel, ponte, comparação de dados, contato integrado e isolamento do céu. Use instalação/build usuais da revisão relevante (`dist/index.html` de produção; `dist/test-index.html` somente para leitura diagnóstica suplementar), navegador offline e mesmo backend/resolução/seed. As ferramentas de navegação aceitam `SNAP_DIR`; a comparação aceita os caminhos dos dois conjuntos de execuções, arquivo de saída e contagens. Execute serialmente; preserve o JSON bruto e não capture vídeo durante as medições. O relatório comprova funcionalidade e limites invariantes, não certifica hardware nem o p99 da jornada normal, que piorou no ambiente software. O motor clássico ainda não produz edição de terreno; esta continua disponível no modo Selva24 explicitamente escolhido, e não é motivo para substituir o mapa normal silenciosamente.

```sh
npm run build:divina
node tools/build.mjs --test divina-comedia
# Execute em cada revisão isolada, sem HOMOLOGATION_FRAMES ou HOMOLOGATION_PHOTOS.
SNAP_DIR=dist/commit8/run/1/campaign node tools/commit8-campaign-homologation.mjs
SNAP_DIR=dist/commit8/run/1/voxel node tools/commit8-voxel-homologation.mjs
SNAP_DIR=dist/commit8/run/1/bridge node tools/commit8-bridge-homologation.mjs
SNAP_DIR=dist/commit8/run/2/campaign node tools/commit8-campaign-homologation.mjs
# No candidato; fora das medições de produção:
VEGETATION_VIDEO=1 node tools/commit8-integrated-contact-homologation.mjs
node tools/commit8-sky-cost-isolation.mjs
# Comparar duas árvores de evidência, 2/1/1 execuções por cenário:
node tools/commit8-compare-homologation.mjs BASELINE_RUN_DIR CANDIDATE_RUN_DIR dist/commit8-comparison.json 2,1,1
```
