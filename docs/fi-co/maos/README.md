# FI × CO · mãos e apoio real

Reserva da frente FI/CO sobre `515fbaf9b58cf168f31ac102f12cd1dcaae7bc72` (#518). Células 1174 (RIGID × HANDS, 35%) e 1202 (KCC × HANDS, 35%). Só esta frente altera `engine/src/tool-actions.js`, `engine/src/viewmodel-locomotion.js` e `games/veredas/src/pickup-action.js` nesta proposta. Provas novas em caminhos próprios. Para revisão, preservar as assinaturas de `capture` e `toolPose`, a janela autoral, a origem de admissão e o primeiro contato nativo. #521 continua responsável pelo contato da Brasa. Não há edição de humans.js, do KCC, de água, dos presets neurais ou da planilha.

A evidência de partida nas duas linhas era a importação de utilitários matemáticos e do solver em upper-body.js. Não demonstra contato. A contraprova de Veredas deve reconstituir o centro varrido entre duas poses de palma consecutivas, com deriva do apoio admitida pelo próprio host, erro inferior a 0,1 mm, obstrução sem pagamento, gravação atômica e recarga sem duplicação. A de primeira pessoa deve isolar fase de decolagem, voo e retorno, verificar continuidade das mãos e preservar simulação, relógio e decisão da ação. Candidatas sujeitas a revisão e CI oficial.

## Resultado proposto ao integrador

A rodada usa a fotografia da matriz de 31/12/2026 às 22h38 BRT, com #518 homologada. Em 515 pares únicos, há 118 avaliados, 192 a revisar e 205 N/A. O avanço de ASSET × KCC e VOXELS × KCC pertence à #518. Nenhuma nova classificação ou alteração de nota oficial aqui. Propostas limitadas à faixa de fluxo real com lacunas.

| Interseção | Inicial | Proposta | Ganho | Fração da diferença fechada | Falta para 100% |
| --- | ---: | ---: | ---: | ---: | --- |
| 1174 RIGID × HANDS | 35% | 70% | +35 p.p. | 53,85% | Segundo consumidor da montagem móvel, obstáculos móveis, outras geometrias de preensão e aprovação visual |
| 1202 KCC × HANDS | 35% | 75% | +40 p.p. | 61,54% | Fases individuais piores, degrau em combate, retorno à câmera, controle visual com #521, custo na Arc |

Apenas esta rodada levaria FI × CO de 50,92% para 57,17% em 12 pares avaliados. Incluindo os pares internos uma vez, FI passaria de 62,55% a 63,40% (88/209 aplicáveis avaliados) e CO de 56,55% a 58,33% (42/126). Sem os pares internos, FI iria de 61,90% a 62,83% e CO de 52,49% a 54,51%. Nenhuma célula com queda proposta. Aprovação depende de CI oficial e integrador.

## 1174 · Interrupção física da coleta

Na semente 4172 de Veredas, depois da admissão, uma varredura ainda usava o ponto inicial enquanto a palma acompanhava o KCC. O ensaio aplica 13 incrementos de ±1,2 mm via passo físico, dentro da tolerância de 18 mm e velocidade de apoio do host. É perturbação controlada no motor. Os cliques e o cancelamento por teclado têm prova separada no navegador.

- Em A, a pedra 0:0:1 foi paga mesmo com o ressalto novo atingido pela palma. Em B, zero créditos, matéria e inventário preservados após reabrir. Sem deriva, a mesma geometria continua permitindo uma coleta no passo 20 (333 ms). Saltar revoga o gesto.
- O maior erro entre o centro registrado e o segmento da palma caiu de 16,040 mm para zero. Essa distância mede a coerência do recibo. A superfície nativa fica em contactPoint. Três cadências agrupam os mesmos passos fixos a 60 Hz, com recibos idênticos em 30/60/120.
- Na exploração de três alvos e três deslocamentos, 9 pagamentos viraram 8. No galho 0:0:0 com deriva positiva, o primeiro toque rasante não tem testemunho de superfície válido. O motor consome o gesto e recusa o contato posterior, como exige o contrato existente. Sem deriva, crédito no passo 33. Oportunidade de UX para nova tentativa.
- A opção originAt em beginAimedToolAction preserva a origem de admissão, orientação, janela, raio, validação e o último segmento real. Veredas habilita a leitura após a validação. O padrão dos outros consumidores continua fixo.

## 1202 · Decolagem, voo e pouso

Na Selva, o KCC congela a fase de apoio durante o salto. A vista em primeira pessoa continuava usando essa fase para orientar os braços. A correção atenua só a passada sem contato. O primeiro candidato piorou o pouso, de 65,66/32,61 para 70,74/38,29 mm. O candidato entregue usa o solver de dois segmentos já existente, apenas no retorno dos punhos passivos. A ação e a troca de equipamento ficam fora do amortecimento. Implementação em viewmodel-locomotion, arm-carry e gestures.

A/B em Chromium offline, 880 × 496, SwiftShader, campanha compilada, modo livre, qualidade 0, espada, Selva 234890, início (−3, 24), yaw 0, pitch −0,1. Sem NPCs ou projéteis, estabilização de 90 passos, avanço 0–96, salto 46, 41 passos no ar, 60 Hz. Câmera e avatar a cada passo, três quadros WebGL completos. Mesmos 16 campos observados em 132/132 passos, incluindo apoio, velocidades, recursos e ação. Critério do pouso nos dez primeiros passos com apoio, melhoria dos dois picos e máximo de 45 mm. Picos esquerdo e direito de 65,66 → 37,04 mm e 32,61 → 20,99 mm. Na decolagem (46–64), 27,06 → 28,64 mm e 14,73 → 14,31 mm. A variação de comprimento do antebraço direito ficou abaixo de 0,001 mm.

| Antes · passo 67 | Depois · passo 67 |
| --- | --- |
| ![Voo A](a-flight-67.jpg) | ![Voo B](b-flight-67.jpg) |

[Estados A](a-flight.json) · [Estados B](b-flight.json) · [Contato, CPU, fases e cliques de Veredas](recibos.json). Base A 03e99f2432b5ba6b23c18f267f4baeaf390d7fea. B 4634ecbbde9dbfd0a824a0dd2e01fedf900c10fd. O commit dos recibos acrescenta provas e fixa o início dos relógios inativos no teste.

No replay isolado anterior à sincronização (515fbaf9 → 1af643aa), oito fases × dois modelos × mão em prontidão ou espada × dois lados. Piso neutro, mesma trajetória medida. Dispersão máxima entre fases nos passos 67 e 80 de 423,99 → 35,29 e 456,34 → 32,10 mm (limite 40). Pior delta no retorno 77,52 → 48,29 mm (limite 55). Dos 64 picos, 8 no retorno e 20 na decolagem aumentaram, respectivamente até 12,24 e 4,03 mm. O pico global melhora. A avaliação humana de naturalidade segue pendente.

CPU da pose completa em Node 24, mediana de três passagens por lado, ordem AB/BA/AB, 3.136 amostras por passagem. p50 0,04087 → 0,04109 ms, p95 0,08520 → 0,08731 ms, p99 0,13630 → 0,13168 ms. Nenhuma conclusão de ganho de FPS. No A/B sincronizado, chamadas/triângulos nos passos 45 e 93 ficaram em 288/465.885 e 244/347.611. No 67, 244/359.081 → 246/359.107. Mesmo total de 100 geometrias e 61 texturas, GL sem erro. Tempo de GPU, VRAM e 30 FPS na Arc 140T ainda sem medição.

## Reprodução

Build de produção e de teste concluídos. Suíte local completa com 2.206/2.206 na revisão B. Depois de incluir o galho, o arquivo focal passa de 1/4 em A a 4/4 em B. Veredas no navegador aprova galho, pedra, cancelamento e reabertura. Studio aprova edição, histórico, persistência e oito comparações de pixels com o player independente. Nenhuma promoção neural, edição de regras de recuperação ART ou reivindicação do limiar de penetração de 4 mm a partir destes indicadores de apresentação.

Usar dois diretórios, npm ci e o mesmo Chrome. Compilar A e B em separado. Rodar os scripts da candidata apontando para os dois HTMLs. Para o replay de CPU em A, copiar o script e usar --baseline. Para a contraprova de coleta, copiar o teste focal para o mesmo caminho relativo em A.

```sh
npm run build
node tools/build.mjs --test --voice-fixture divina-comedia veredas titanic
node tools/build-studio.mjs --test
node --import ./tools/test-physics.mjs --test --test-concurrency=4 tests/*.test.mjs games/*/tests/*.test.mjs
GAME_HTML=../A/dist/test-index.html SNAP_DIR=dist/a node games/divina-comedia/tests/fi-co-flight-browser.mjs
COMPARE_FLIGHT=dist/a/flight.json SNAP_DIR=dist/b node games/divina-comedia/tests/fi-co-flight-browser.mjs
node tools/fi-co-flight.mjs dist/a/flight.json
node games/veredas/tests/pickup-browser.mjs
node tools/studio-hands-browser.mjs
```
