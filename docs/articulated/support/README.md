# Recuperar o apoio depois de um impacto em marcha

Revisão optativa sobre [#291](https://github.com/pytsx/Travessia/pull/291), referência `3d248f5056d179b5bbb7260b8f4a0f805408a613`. Um humanoide, pele masculina nativa, perfil do Studio, gravidade e passo de 1/60 s do mundo. O catálogo, o combate e a habilitação de NPCs na Divina permanecem intactos. A avaliação visual cabe ao autor.

## O que falhava

1. **A passada virava postura de chegada.** Na aquisição da física em marcha, os dois joelhos mediam 0,896 e 0,294 rad. O zero do motor era relativo à orientação naquele instante. Voltar a zero durante a extensão significava restaurar a passada interrompida. Na rodada de diagnóstico do impacto traseiro plano, a velocidade longitudinal do centro de massa passou de 0,67 a 1,37 m/s em dez passos já durante a extensão. A pelve ultrapassava a base e a tentativa terminava no chão.
2. **Os braços saíam antes da transferência.** A direção fixa de ombro ignorava a inclinação do tórax e o balanço começava por tempo mesmo com a mão carregada. Na queda oblíqua do HTML anterior, compare as palmas entre os passos 270 e 345. A revisão expressa a gravidade no referencial do tórax, usa a cadeia medida do ombro à palma e atrasa a liberação de cada braço proporcionalmente à carga filtrada. O cotovelo pode ceder. A mão continua sendo o colisor do perfil, sem solda ao piso, IK concorrente ou força de translação.
3. **Proximidade e pressão divergiam.** Um ponto previsto pelo solver pode ter impulso nulo. A indexação de pontos do solver também não equivale à dos contatos geométricos do manifold. A nova leitura soma uma única vez os impulsos normais externos positivos multiplicados pela componente vertical da normal, com normal Y ≥ 0,55 e distância ≤ 2 mm. Durante a recuperação é preciso também um ponto de solver do mesmo segmento a ≤ 2 mm. Carga do passo vem do último avanço concluído. O sensor de aproximação da proteção durante a queda permanece separado.
4. **O degrau confundia o teste de espaço.** Com o centro sobre o espelho, o volume vertical podia estar bloqueado embora os pés tivessem outra superfície. A mesma varredura do tronco e teste dos volumes em pé agora examina também o centro dos apoios carregados e cada apoio alcançável. Se os calcanhares ficam altos em relação à pelve sentada, o quadril cede e o tornozelo desenrola antes. Quando um pé perde carga, o joelho procura o chão. A extensão ainda exige duas solas carregadas, massa em transferência, velocidade e inclinação admissíveis.
5. **A volta para o KCC podia perder altura ou direção.** Uma descida de cerca de 38 cm na rampa deixava a cápsula fora do alcance da aderência normal. A adoção consulta os dois pisos e verifica o caminho horizontal com a cápsula real do KCC antes da descida. Uma superfície contínua requer mesma identidade, normais concordantes, tangente compatível a 2 mm e ângulo de até 45°. Degraus continuam limitados por `maxStep`. Uma única chamada de movimento, aterrissagem obrigatória e erro horizontal máximo de 12 mm. Em duas oblíquas planas, mesmo depois de recuperar, os pés se cruzavam ao impor a antiga direção. A medição acusou até 119,965 mm de sobreposição persistente. O host recebe o giro do corpo recuperado antes de reexpressar a raiz no novo referencial.

## Controle e fronteiras

- Para uma base defasada longitudinalmente mais de meia sola, a postura de apoio é recalculada a partir dos comprimentos, flexão observada e normal de cada sola. A projeção do centro de massa e a velocidade regulam a inclinação durante a passagem. Com a flexão esgotada de bruços e a massa à frente dos dedos, o tronco reabre progressivamente. Se o tronco volta ao chão ou a pelve perde o apoio, o controlador pode ler a nova orientação, medir as articulações e recomeçar pela pressão. Em estabilização sem margem suficiente, a correção de equilíbrio continua. Cada ação de recuperação compartilha o teto original de oito segundos.
- A força vem dos contatos e dos motores Rapier existentes. Há **assistência angular externa** declarada no piloto. Seu teto continua dependente da soma dos orçamentos das articulações carregadas e de 45% do peso vezes a altura da raiz, limitado a 40% na extensão e estabilização. A fase sentada começa em 32%. Os limites do comando PD não são uma medição do torque interno efetivo do solver. O vídeo exibe o momento externo comandado e a pressão média vertical no passo.
- Critérios de saída preservados por 12 passos consecutivos, agora sobre base com carga na recuperação. Exigem margem ≥ −20 mm na escala da prova, inclinação < 0,18 rad, velocidade < 0,16 m/s e rotação < 2,5 rad/s. A tentativa pode falhar. Não há extensão do relógio, reposicionamento forçado, novo impacto ou ciclo infinito de força.
- Contrato aditivo. `frame.reactions[]` expõe `{id, ns}` por manifold, em N·s. `control` inclui `split`, `edge`, `recenter`, `balance` e `restarts`. Ao aceitar a troca, `place(body, headingDelta)` pode receber o delta de guinada em radianos. O host que controla a direção deve aplicá-lo uma vez antes de a raiz ser reexpressa. O Studio livre já consome o delta. Quem ignora o segundo argumento mantém a política anterior de orientação. O contrato de `character.step` ganha as opções de adoção `descent` e `ramp`, inativas por padrão. Documentos permanecem na mesma versão.

## Provas e limites

[Vídeo A/B no Studio](./Travessia-Apoios-AB.mp4) · [Telemetria resumida](./medidas.json) · [CPU](./cpu.json)

O filme usa dois checkouts, câmera fixa por tomada, o mesmo perfil e os mesmos comandos. A montagem compara cada documento e matriz de câmera antes de compor o quadro. Os marcadores na parte lenta mostram o centro de massa em amarelo e os contatos com carga em verde. Há um quadro por passo físico a 0,5×, sem interpolação. O registro da #291 lê os mesmos manifolds com uma sonda passiva, sem alterar as decisões. No instante 24,4 s do vídeo, passo 315, a mão de B ainda recebe carga. A já descarregou os braços. Na tomada oblíqua, a soma de impulso vertical nas mãos e antebraços durante a recuperação passou de 82,774 para 310,902 N·s. O número de passos de transferência acima de 10 N passou de 6 para 64. A soma é vertical e considera os dois braços. Não mede trabalho muscular.

| Protocolo CPU | #291 | Revisão |
|---|---:|---:|
| Parado, plano, frente, moderado e forte | 414 / 408 | 400 / 423 |
| Parado, plano, costas | 525 / 483 | 485 / 485 |
| Parado, 10°, frente | 461 / 419 | 452 / 443 |
| Parado, 10°, costas | 481 / 492 | 495 / 450 |
| Marcha, plano, 180°, 150°, −150° | 0 de 3 | 539 / 449 / 406 |
| Marcha, 19,615°, 180°, 150°, −150° | 0 de 3 | 571 / 542 / 434 |
| Degraus, incluindo impacto lateral | 2 de 8 | 8 de 8 |

Os números de passo indicam o primeiro retorno, começando em zero. A matriz de oito continua idêntica nos comandos (40 e 140), com dois impulsos e um retorno por caso. As seis tomadas novas começam em marcha de 1,55 m/s no passo 1 e aplicam apenas 110,56 N·s no passo 40. As 14 duram 1.000 passos. Na escada entram duas quedas de frente sem marcha, três de costas a diferentes alturas, duas de frente depois de subir e uma de lado. No Studio em Chromium, as oito da escada também retomaram o controle, contra duas na base. Os relógios não coincidem necessariamente entre ambientes. Na queda de costas do filme, a primeira amostra já devolvida é 658 no navegador (um quadro a cada dois passos) e o retorno em Node é 639. A prova de CPU não é uma previsão de FPS.

### Interpenetração e apoios

- Na #291 as cápsulas de coxa e perna do Rapier terminavam a um raio de distância das pontas. A #258 usa raio ajustado à pele e outra fração de recorte. Agora as cadeias de apoio optativas usam essa calibração no próprio Rapier, preservam o raio mínimo definido pelo autor e abrem o eixo de flexão do quadril para seu lado dentro do cone existente. Sem projeção de ossos depois do avanço físico.
- Máximo de sobreposição das pernas no período Rapier por cápsulas da #258, em mm. Repouso 29,514 → 15,186. Escada 12,780 → 2,595. Oblíqua do filme 13,443 → 4,771. Dois impulsos precoces 39,486 → 0. Na nova matriz em marcha houve piora de 0 para 1,397 mm. Maior sequência acima de 0,01 mm na escada, 907 → 110 passos. Esses volumes são aproximações da pele, sem prova de interseção triângulo a triângulo.
- Pior penetração instantânea do solver, também em mm. Repouso 20,462 → 20,194. Marcha 16,841 → 11,598. Escada 17,995 → 17,686. Há regressões locais, por exemplo na dupla precoce 6,043 → 14,235. O envelope de tronco e antebraço ainda difere do colisor nativo. Em marcha o pior par fora das pernas passou de 99,579 para 69,635 mm, ainda visível como risco perto da axila.
- O rastreamento de sola segue o mesmo vértice material durante carga sobre a mesma superfície. Na marcha e na escada novas, o p99 máximo foi respectivamente 0,001 e 0,004 mm por passo válido no KCC. Erro máximo do alvo plantado 4,752 e 6,118 mm. As três rampas íngremes tiveram um passo sem confirmação de sola na leitura de passagem. No lateral foram quatro durante a transição e no percurso com parada 92 foram dois antes do impacto, também observados na #291. Não somamos proximidade como carga para encobrir essas lacunas. Após o fim da interpolação, nenhuma das 14 tomadas novas teve perda total de apoio ou cruzamento detectado. No conjunto antigo restam dois passos de sobreposição acima de 0,01 mm após a interpolação na queda frontal moderada em rampa.

### Aqueronte

`tools/body-bank-audit.mjs` usa o relevo do capítulo 1, a partir de (−7,2, 8,8), marcha natural do KCC e impulso oposto ou com o vetor seco informado, sem deslocar o personagem para escolher o pouso. Usa o rig do Studio e uma aplicação autorizada, sem armadura, projétil, câmera de combate ou código de NPC real. Os índices abaixo são locais à sonda.

| Seed e direção do observador | #291 | Revisão |
|---|---:|---:|
| 234891, (+3,5, −4), impulso proporcional a (−0,263715, +0,321730) | falhou | 505 |
| 234891, mesma marcha, golpe exatamente oposto | falhou | 555 |
| 234898, (+3,5, +4), golpe oposto | falhou | 581 |
| 234891, (+3,5, +4), entrada no leito | falhou | falhou |

O primeiro caso mediu 2,432 m/s antes do impulso. O registro do Guarda informa 2,4465 m/s. É um controle causal próximo. Falta a homologação da integração real. O leito chegou a 0,723 m de profundidade no ensaio B. A leitura de água é exclusivamente observacional. O mundo de sólidos não calcula flutuação, arrasto ou natação e não reprojeta a pessoa para terra. A autorização de levantar em meio aquático continua uma questão do ambiente.

### Custo e descarte

Node 24.16.0, Core Ultra 9 285H. Duas sequências em ordem inversa, com aquecimento e três rodadas medidas de oito tomadas por execução. Um ator por vez. A primeira sequência compartilhou a máquina com outras atividades. Cada linha inclui 19.326 passos. Tempos de parede em ms para simulação em CPU, sem renderização.

| Ordem | Versão | p50 | p95 | p99 | p95 levantando | Maior passo | Acima de 16,67 ms |
|---|---|---:|---:|---:|---:|---:|---:|
| 1 | #291 | 1,147 | 1,986 | 3,037 | 2,295 | 60,552 | 14 |
| 2 | Revisão | 0,946 | 2,138 | 3,103 | 2,615 | 97,253 | 7 |
| 3 | Revisão | 0,999 | 2,190 | 3,045 | 2,771 | 110,759 | 8 |
| 4 | #291 | 1,239 | 2,297 | 3,251 | 2,620 | 48,132 | 7 |

A distribuição de estados mudou com a duração da recuperação. A revisão custou mais no p95 de levantar em ambas as comparações. Os picos na escada merecem perfil isolado. O contador de tempo de thread tem resolução insuficiente para atribuí-los ao motor. O orçamento de quadro completo continua em aberto. Cada execução alocou no máximo 15 corpos e 14 juntas, com 24 descartes verificados e zero recursos articulares restantes.

## Reproduzir

Na raiz da revisão, com as dependências da Travessia, execute os dois scripts fornecidos, o diagnóstico e os testes. O diretório de saída da auditoria recebe documentos e leituras por passo com autoridade, pressão, centro, força nos braços, assistência, tônus e esforço dos motores.

```sh
node tools/Max-matriz-recuperacao-8-casos.mjs
node tools/Max-recuperacao-impacto-em-marcha.mjs
node tools/body-bank-audit.mjs
node tools/body-load-audit.mjs dist/apoios --support
node tools/body-response-cost.mjs --free
node --import ./tools/test-physics.mjs --test tests/npc-contact-response.test.mjs
```

Para A, use um segundo checkout em `3d248f5`. Copie apenas os scripts de diagnóstico que ele ainda não tem e a versão nova de `body-load-audit.mjs`. Acrescente `--base` na auditoria de A. A leitura de carga comparável do filme usa instrumentação passiva nos dois checkouts. Configure `CHROME_BIN` e tenha FFmpeg no PATH.

```sh
node tools/body-motion-capture.mjs ../base291 dist/A flat-strike:0:680:2 flat-press:0:574:1 steps-brace:0:516:1 steps-back:72:810:2
node tools/body-motion-capture.mjs . dist/B flat-strike:0:680:2 flat-press:0:574:1 steps-brace:0:516:1 steps-back:72:810:2
node tools/body-motion-film.mjs dist/A dist/B dist/filmes --arms
```

Contexto biomecânico usado na escolha da estratégia de apoio, sem copiar trajetórias ou importar dependências. [VanSant, padrões ao levantar a partir de decúbito dorsal](https://pubmed.ncbi.nlm.nih.gov/3340655/) e [estudo da transferência de peso pelo braço de apoio](https://www.s-ahs.org/jahs/JAHS%20vol12%282%29%20005.pdf#page=10). Os ganhos são parâmetros de controle do piloto e não valores clínicos.
