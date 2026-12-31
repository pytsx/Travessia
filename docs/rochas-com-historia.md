# Afloramentos da Selva

Candidata de pesquisa sobre a main `3d5aeff` (#511). A visita expõe a mesma semente e o mesmo ponto de partida em quatro leituras. O menu de pesquisa fica em **Opções → Rochas · experimental**. A expedição começa ao meio-dia e dispensa o save e a ponte de capítulos. A campanha comum, o código da casca e as preferências de ativação continuam independentes.

Use o HTML de pesquisa com `?matter=2&relations=1` para reproduzir as opções da #506. Em **Histórico geológico**, abra o arquivo exportado pela ferramenta abaixo. O mundo da main pode ser visitado sem arquivo. Nesse caso, se o terreno não fornecer Gênese, a formação nasce sem perda histórica e o habitat usa o clima regional disponível. Marcar **Chuva** seleciona a frente existente. Desmarcar **Colônias de musgo** isola o revestimento. Desmarcar **Erosão estrutural do histórico** zera as perdas e a meteorização só na formação, mantendo idade, água, sedimento e transferência óptica.

## Autoridade e custo

* `rockHistoryAt` lê o substrato, a competência mineral, a idade e as cargas confirmadas no ponto. Uma reserva integral impede o corte. O adaptador para observações portáteis exige o mesmo capítulo, semente e conjunto exato de posições. Um campo nativo de Gênese tem precedência. O arquivo não substitui a topografia ou o relógio.
* `rockFormation` versão 1 usa uma densidade volumétrica contínua na vizinhança das juntas, com descontinuidades de estratificação. O perfil da receita PBR orienta clivagem, pontas salientes, recessão do topo e vazios que abrem na crosta. Água corrente escava o pé, chuva ataca ombros expostos e vento atua na face de incidência. A exposição das faces é uma aproximação local. Não há novo simulador de erosão ou balanço de transporte.
* A componente mineral ligada ao núcleo é materializada uma vez com Dual Contouring. Ar conectado ao exterior conserva as cavidades. Vértices de sela coincidentes são soldados por igualdade exata. Posição e índice são os próprios buffers usados para desenhar, caminhar e varrer projéteis. As lascas ficam presas. A visita não minera, cria itens, transfere massa, edita terreno nem altera a rocha durante uma sessão.
* Os dez maiores blocos elegíveis recebem resolução fixa de 30 células por eixo. A seleção preserva a identidade, o giro e a distribuição dos descritores, sem consumir números da sequência da floresta. Planejamento e bloqueio lógico de linha de visão ainda usam o contorno conservador legado do cenário. Os 40 elementos inacessíveis da borda mantêm o papel visual, em setores, com 13 células por eixo. A serra azul distante e a malha de solo permanecem originais.
* A projeção triplanar usa metros, o mesmo plano geológico deformado e normais reorientadas. A área projetada determina a contribuição de duas correções de paralaxe, normal fina e microvesículas. Não há troca de malha na corrida. O musgo usa o atlas e a transferência física existentes. Não há textura por instância, novo passe, atributo de tangente ou colisor de poro.
* A paleta compartilha albedo, normal, ORM com altura e atlas de colônia. O pool aceita o worker e libera mapas na saída. O LRU de 8 MiB mantém somente os mapas base da sessão. A carga original da Divina é síncrona e ainda paga extração e atlas. Veredas usa a fila assíncrona já fornecida pela vista.
* Em Veredas os três fragmentos representam um único recurso coletável preexistente. A retirada descarrega os materiais e mantém a autoridade do inventário. No Studio, os dois GLBs são estudos visuais com três mapas embarcados. A exportação rasteriza o receptor sem iluminação em cartas UV, sem paralaxe dependente de vista. O Studio suporta edição de posição, escala e rotação. A colisão fica desativada nos modelos, pois o contrato GLB disponível admite primitivas e perderia as cavidades. A física de malha e o revestimento vivo ficam na expedição.

## Reprodução

Execute na raiz com Node 24, dependências instaladas e `CHROME_BIN` apontando para Chromium com suporte WebGL2. Para ler a revisão de Gênese, use um checkout separado no commit `ba3d0d8497b753d4d2ad45717529727b53a1cfa2` com dependências próprias. A ferramenta recebe o caminho desse checkout como argumento. Nenhuma alteração precisa ser aplicada nele.

```sh
mkdir -p temp/rochas
npm ci
npm run build
npm run build:research
node tools/build-studio.mjs
node tools/build.mjs --test divina-comedia veredas
node tools/rock-history.mjs ../genese-510 temp/rochas/Selva.json 234890
export ROCK_PROJECT=temp/rochas/Selva.json
node tools/rock-menu.mjs "$ROCK_PROJECT" temp/rochas/menu
node --import ./tools/test-physics.mjs tools/rock-run.mjs "$ROCK_PROJECT" temp/rochas/motion.json
node tools/rock-studio.mjs "$ROCK_PROJECT" temp/rochas/studio
node tools/rock-veredas.mjs temp/rochas/veredas
node tools/rock-native.mjs reference temp/rochas dist/test-index.html 30
node tools/rock-native.mjs shale temp/rochas dist/test-index.html 30
node tools/rock-native.mjs tuff temp/rochas dist/test-index.html 30
node tools/rock-native.mjs tuff temp/rochas/bare dist/test-index.html 0 --bare
node tools/rock-native.mjs tuff temp/rochas/intact dist/test-index.html 0 --intact
node tools/rock-audit.mjs temp/rochas
npm test
```

O ensaio desenha a cena real após o carregamento e mantém o relógio fixo na trajetória óptica. O percurso cobre 6 m em 30 posições. A corrida com o controlador usa outros 90 ticks a 60 Hz. Os contatos mudam a trajetória natural. A tomada molhada observa o material após 32 s de chuva seguidos de 4 s de abertura. O ângulo solar avança nesse intervalo. A comparação entre A e B em cada tomada exige a mesma câmera, luz, hora, chuva e umidade. A tomada vespertina mantém a umidade da chuva anterior.

O custo de submissão por passe mede tempo de CPU em chamadas externas de renderização. A leitura síncrona de um pixel fecha o tempo total de cada quadro. Captura PNG e gravação ficam de fora. O resultado inclui sincronização e não representa a taxa de apresentação em monitor. Os bytes de RAM dos mapas e da malha são calculados pelos buffers. As cadeias de mip e os buffers de desenho fornecem um orçamento de VRAM sem medir o driver, o custo nativo do Rapier ou o pico de memória temporária da extração.

## Resultado de revisão

Da esquerda para a direita, referência, folhelho e tufo. As linhas mostram a face, o detalhe e os maciços da borda. A [amostra de 630 anos](rochas/Selva-630-anos.json) permite repetir a visita sem um segundo checkout. As [medidas completas](rochas/audit.json) registram o dispositivo, as etapas e os controles.

![Aproximação e horizonte na mesma Selva](rochas/selva.jpg)

No folhelho aparecem lâminas com ressaltos e juntas que interrompem a face. No tufo o perfil é mais arredondado e as reentrâncias abrem entre as pontas. A geometria nova também muda quais faces recebem sol. As fotos da serra mostram a borda ornamental atrás do terreno original. A aproximação ainda expõe algumas arestas angulares e o contraste alto do musgo na sombra. A referência original tem outra resposta à luz. Para separar as causas, use os controles sobre o próprio tufo.

A semente 234890 foi renderizada em Chromium 141 Linux, WebGL2, ANGLE SwiftShader, 800 × 500, qualidade 2, escala 1, pós ligado, desfoques de lente e movimento desligados em ambos os lados. Cada quadro fecha com leitura síncrona. A média de chamadas e triângulos inclui os passes ativos de toda a cena. O p99 aqui coincide com o máximo. A distância nominal indica a posição de câmera. No enquadramento de 0,35 m o raio central encontra a referência a 0,517 m, o folhelho a 0,398 m e o tufo a 0,338 m.

| Aproximação de 30 quadros | Original | Folhelho | Tufo |
|---|---:|---:|---:|
| Média por quadro em ms | 1.326,6 | 1.904,6 | 1.835,3 |
| p50 / p95 / p99 em ms | 1.260 / 1.692 / 1.936 | 1.956 / 2.491 / 2.697 | 1.858 / 2.420 / 2.634 |
| Quadros por segundo, 1.000 / média | 0,754 | 0,525 | 0,545 |
| Chamadas / triângulos por quadro | 117,5 / 461.168 | 134,8 / 603.822 | 134,9 / 609.606 |
| Texturas / geometrias no pico | 61 / 88 | 65 / 105 | 65 / 105 |
| Pico observado do heap JS em MiB | 166,3 | 185,9 | 190,7 |
| CPU do mundo, mediana em ms, 30 quadros | 2,1 | 2,4 | 2,3 |
| CPU do reflexo, mediana em ms, 15 quadros | 2,2 | 3,5 | 2,8 |
| CPU da sombra, uma atualização em ms | 1,0 | 1,1 | 1,9 |
| CPU do pós, mediana em ms, 30 quadros | 0,5 | 0,5 | 0,4 |
| Simulação de corrida, p50 / p95 / pico em ms | 0,49 / 1,86 / 10,42 | 2,15 / 10,51 / 11,52 | 0,87 / 2,38 / 2,78 |
| Velocidade máxima em m/s | 7,79 | 7,36 | 7,72 |
| Distância final do centro em m | 2,35 | 1,87 | 2,21 |

Os dez blocos usam 83.396 / 85.740 triângulos em folhelho / tufo. A borda soma 47.116 / 48.368 em oito setores. Na amostra de tufo a remoção óptica de musgo conserva os 85.740. Suprimir erosão e meteorização produz 87.882. O sinal de umidade do primeiro ponto vai de 0,12 a 0,603 após a chuva. As perdas lidas ali são 49,53 mm de chuva, 90,26 mm de fluxo e 0,17 mm de vento.

A extração local levou 1.391 / 1.294 ms e a borda 581 / 616 ms. A paleta de uma família custou 594 / 583 ms na visita. Em Node, uma preparação fria de mapas com atlas levou 460 / 399 ms. A mediana de três preparações quentes foi 167 / 209 ms, com pico de 568 ms no tufo. O atlas ainda é refeito. A malha consome até 3,98 / 4,09 MiB por cópia em CPU ou GPU. A paleta usa 4 MiB de mapas em CPU, com 3 MiB contabilizados no cache, e até 5,33 MiB de texturas com mip em GPU. Não somar a ocupação de cache ao heap. O programa ligado usou 8 samplers totais e 3 atributos. Os números de uma família não representam o modo misto.

Em Veredas, oito desenhos sincronizados de cada versão no recurso da semente 4172 deram medianas de 269,4 / 722,0 ms, com 229 chamadas e nove colisores em ambas. O custo aumentou de 103.600 para 133.188 triângulos. No Studio, sete desenhos dos dois GLBs a 1.000 × 600 deram mediana de 170,1 ms, 4 chamadas e 32.125 triângulos. As três cenas têm cargas diferentes.

A aproximação teve acréscimo médio de 43,6% no folhelho e 38,3% no tufo. O custo de contato no folhelho e o tempo de carga precisam de atenção. Essas medidas de software não homologam a Intel Arc, nem permitem estimar seu FPS ou o tempo de GPU por passe. A expedição continua experimental.
