# FI × CO · referência anatômica do apoio

Reserva em `engine/src/locomotion.js`, testes e documentação próprios. Base `b9d8e6aa6d322d4584cf5066bbec7dd70fd00546`. A avaliação de KCC × RIG (linha 1200, 52%) citou integração estática e testes de marcha. RIGID × RIG (1172, 35%) citou somente a importação de utilitários em humans.js. As duas pedem prova causal e negativa. A reserva de humans.js foi liberada com a integração da #521. Políticas R5/R6 (#505) e controlador físico preservados.

**Hipótese** — Construir a marcha com o ator já posicionado altera a geometria de apoio. Um pé de um rig feminino ancorado em (7, 2,45, −7), escala 1,2, rotação de 0,42 rad, recebe uma referência de calcanhar a 8,51 m do tornozelo. A mesma anatomia montada na origem produz 0,081 m. A ordem de atualização da cena afeta o resultado. Manter a mesma referência local com e sem atualização prévia, em ambos os modelos. Exigir a mesma marcha com os mesmos dados físicos, nenhuma consulta de apoio em voo e nenhum deslocamento simulado introduzido pela apresentação.

## Resultado da rodada

Base sincronizada f1dab418e304109512cb19b9fd644629026ebcea e candidato a9c1debb82c358f2d1f3a9ff4fc72c41c952d25c. As duas células permanecem na faixa de integração parcial. Aguardam CI e homologação. Nenhuma reclassificação.

| Par | Inicial → proposta | Ganho | Diferença fechada | Pendente |
| --- | ---: | ---: | ---: | --- |
| 1172 RIGID × RIG | 35 → 60% | +25 p.p. | 38,46% | Apoio móvel e oblíquo, outras anatomias e deslocamento lateral sob carga |
| 1200 KCC × RIG | 52 → 68% | +16 p.p. | 33,33% | Aferir escorregamento na retomada física, câmera e choque durante degraus |

Separadamente esta rodada soma 41 pontos em 12 pares FI × CO avaliados. Média 50,92 → 54,33%. Sobre 88 pares FI, 62,55 → 63,01%. Sobre 42 CO, 56,55 → 57,52%. Sem pares internos, 61,90 → 62,41% em FI e 52,49 → 53,59% em CO. Contagem por relação única. A base inclui #518 homologada. A #524 é independente.

## Prova e limite

A origem da cena entrava na inversa do calcanhar e da ponta. O repouso do tornozelo também dependia de quais ossos tinham matrixWorld atualizada. Agora o cálculo compõe as transformações locais em cada perna uma vez ao construir footPlacement. Antes da primeira animação, uma montagem já posicionada tem de coincidir com a montagem em origem. Usamos a mesma trajetória e um corpo congelado para ambas as leituras de cada passo. Nenhuma mudança na posição ou colisão física.

[Recibos A/B](recibos.json). Máximo da distância entre posições de oito articulações nas duas ordens de construção, em milímetros. É uma prova de invariância de montagem. Ela não mede penetração de colisor nem acusa o fluxo normal de deslocar o personagem por essa distância.

| Ensaio a 60 Hz | A | B | Resultado |
| --- | ---: | ---: | --- |
| Veredas 4175, regional-v1, recarga, 132 passos | 877,46 | 0 | 58 em voo, 74 em apoio. Raio máximo de consulta 4,545 → 0,464 m |
| Selva 234890, calçado padrão antes da propagação | 0 | 0 | Controle preservado |
| Mesma Selva, calçado em coordenadas ósseas via sole após propagação | 1.197,86 | 0 | 50 passos em voo e 82 em apoio. Raio 43,356 → 0,659 m |
| Rapier, rampa de 8%, obstáculo de 0,20 m, escala 0,82 | 593,20 | 0 | Topo detectado. Raio 5,880 → 0,443 m |
| Mesmo degrau, escala 1,20 | 671,90 | 0 | Topo detectado. Raio 6,105 → 0,690 m |
| Selva, calçado padrão após propagação completa | 1.286,53 | 0 | Correção isolada da segunda leitura após #521 |

Aceite dos casos suportados abaixo de 0,01 mm de diferença, variação de comprimento abaixo de 0,1 mm, sem consulta de chão em voo, alcance de amostragem inferior a 1,6 m. O teste de construção usa os dois modelos e verifica também a atualização parcial. O passo é fixo e a correção acontece antes da primeira pose. Nenhuma mudança no limite de 4 mm dos ensaios de ART.

A primeira correção isolada em footPlacement ainda deixava 268,84 mm com o calçado padrão. [Dependência comunicada na #521](https://github.com/pytsx/Travessia/pull/521#issuecomment-8270340595). Depois da integração, [reserva da alteração em solePoints](https://github.com/pytsx/Travessia/pull/525#issuecomment-8270488871). A segunda leitura passou a usar as matrizes inversas que o esqueleto já captura na origem. A contraprova tornou-se obrigatória no teste, com desvio final zero nas duas modalidades de calçado. A prova da Brasa passou em Chromium com árvore, alvenaria, dois lançamentos e nenhuma requisição externa.

## Reprodução e custo

- `node --import ./tools/test-physics.mjs --test tests/fi-co-foot-bind.test.mjs` sobre os dois diretórios, copiando o mesmo teste para A. Resultado 1/6 → 5/6 na mudança isolada → 6/6 na solução final. Para a amostra de A em 1,20, inverter a ordem das duas escalas, pois a primeira asserção já falha.
- `node tools/fi-co-bind-bench.mjs` em ordem AB/BA/AB. CPU por construção em Node 24, mediana de três repetições com 150 lotes de 160 após aquecimento. p50 0,00132 → 0,00163 ms e p95 0,00287 → 0,00267 ms. Sem trabalho novo por passo.
- Build de produção e de testes, suíte completa 2.208/2.208 após #521. Chromium offline em três hosts. Na primeira revisão, Veredas coleta, cancela e reabre. Studio valida JSON, preensão física, equilíbrio, primeira e terceira pessoa contra o palco nativo em 289 e 155 passos. Comando `node tools/studio-body-browser.mjs`. Após #521, na Selva, o roteiro WebGL da #524 confirma 288, 244 e 244 chamadas, 465.885, 359.081 e 347.611 triângulos, 100 geometrias e 61 texturas idênticas nos três quadros. SwiftShader, sem inferir VRAM, tempo de GPU ou FPS da Arc.
