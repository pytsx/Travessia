# Física corporal experimental

A base é a main c5d7366 com a #258. Os testes usam Rapier JS 0.19.3 e
Three r186. O [contrato de integração](../../engine/ARTICULATED-BODY.md)
separa a autoridade do KCC, a simulação articulada e a apresentação.

## Selva Escura

Captura do jogo offline, região 0, seed 234896, posição pedida
(25,5 m, 35 m), yaw 2,8 rad. Mesma malha do jogador, amostra de movimento,
iluminação, câmera e terreno. A imagem A usa a pose nativa. B aplica
o serviço sobre aquela amostra, sem avançar o relógio. A comparação mede
os vértices com peso de pé e dedos acima de 75% no chão visível e, em
separado, a distância da esfera de apoio no colisor Rapier do KCC.
Valores negativos indicam penetração. [Dados e matriz da câmera](native.json).

| Métrica | A | B |
| --- | ---: | ---: |
| Folga mínima da malha direita | +22,6 mm | +1,6 mm |
| Folga mínima da malha esquerda | −141,2 mm | +4,0 mm |
| Desvio máximo do plano de flexão | 61,5° | 12,6° |
| Deslocamento vertical da pelve | 0 | −78,9 mm |
| Margem estimada da base | sem apoio aceito | +50,2 mm |

**A · Original**

![Apoio original na encosta](before.jpg)

**B · Contatos e pelve**

![Apoios após o ajuste conjunto](after.jpg)

Na rota jogável de teste, a posição, o dano e o inventário continuam
sob responsabilidade do jogo. A opção `?articulated=1` só existe no
build de testes. O ensaio de 90 amostras cobre repouso, caminhada,
corrida e giro. Defesa, ataque, 1P e voo devolvem imediatamente a pose
nativa. O retorno ao chão reativa o piloto. O ensaio mede a chamada
completa de apresentação do herói. A [última execução](route.json) teve
mediana de 2,1 ms e p95 de 4,3 ms no Chromium com SwiftShader. O p95
variou até 21,8 ms em outra execução da consulta local. Esses tempos
não medem FPS nem isolam o custo do solver. A suíte de espada verifica
separadamente o fluxo sem piloto.
A/B não prova equivalência durante combate.

## Studio · Corpo inteiro → Impacto físico

A mesma receita serializável aparece no editor de corpo existente.
O impulso é aplicado uma vez a 0,6 s. A câmera do painel 1P acompanha
a cabeça. Em 3P o amarelo mostra centro de massa e pressão, o azul
indica segmentos e os contatos mudam para vermelho se há erro.
Os marcadores mostram aproximações físicas. O preview A mantém
o clipe base. B entrega o rig ao host rígido durante a perturbação.

| Apoio | Tentativa de passo |
| --- | --- |
| ![Apoios](impact-1.jpg) | ![Passo](impact-2.jpg) |
| Queda | Repouso |
| ![Queda](impact-3.jpg) | ![Repouso](impact-4.jpg) |

O centro de massa foi de 0,952 m a 0,157 m. A repetição por busca na
linha do tempo retornou os mesmos [diagnósticos](studio.json). A queda
resulta de impulso, gravidade, contatos e juntas. O piloto recupera
perturbações leves antes da queda. Não há transição automática de um
corpo já caído para a posição em pé.

## Custo e escolha de juntas

Windows, Node 24.16, WASM local. Ensaio passivo com 5 corpos por cadeia,
240 passos, 30 de aquecimento, 8 iterações, mesma carga e geometrias.
Medianas em ms por passo de mundo. O erro é o pico da separação de
âncoras em 48 cadeias. Os números variam com carga e aquecimento.

| Juntas | 1 cadeia | 16 | 48 | Erro máximo |
| --- | ---: | ---: | ---: | ---: |
| Impulse | 0,072 | 0,620 | 1,804 | 2,75 mm |
| Multibody | 0,030 | 1,714 | 4,640 | 0,0042 mm |

As multibody preservaram melhor as âncoras. Nesta instalação apenas
RevoluteImpulseJoint expõe setLimits, configureMotor, controle de posição
e velocidade e escolha do modelo. Não existe setMotorMaxForce no binding
testado. Os ganhos diminuem segundo o torque solicitado. Isso não garante
um teto rígido de torque no solver. O controlador limita também o momento
de estabilização por contato. Não aplica esse momento em voo.
Referências oficiais de [juntas](https://rapier.rs/docs/user_guides/javascript/joints/),
[restrições](https://rapier.rs/docs/user_guides/javascript/joint_constraints/),
[massa](https://rapier.rs/docs/user_guides/javascript/rigid_bodies/) e
[impulsos](https://rapier.rs/docs/user_guides/javascript/rigid_body_forces_and_impulses/).
O [CCDIK](https://threejs.org/docs/pages/CCDIKSolver.html) não foi necessário.

Ensaio separado com a anatomia quadrúpede nativa e motores ativos,
40 passos de aquecimento, 180 medidos, 60 adicionais com amostragem de
alocações do V8. Variações de heap/RSS incluem GC e WASM do processo.
A amostragem de alocações é estimativa. Não é memória retida por ator.

| Animais | Corpos / juntas | p50 / p95 (ms) | Δ heap / RSS (MiB) | KiB amostrados por passo |
| ---: | ---: | ---: | ---: | ---: |
| 1 | 14 / 13 | 0,42 / 0,89 | 2,84 / 15,11 | 147 |
| 4 | 56 / 52 | 1,59 / 2,37 | 4,33 / 14,14 | 455 |
| 8 | 112 / 104 | 2,61 / 3,65 | 15,98 / 5,02 | 843 |

Os oito recuperaram controle. Pico de separação das juntas abaixo de
0,14 mm na janela medida. O custo de alocações ainda é alto. Os limites
de residência são 120 segmentos articulados no host, 24 por receita,
8 apoios, uma junta por segmento não raiz e 6 iterações adicionais por
ilha ativa. A ativação física é sob demanda. O LOD reduz diagnósticos,
mantém os contatos e não remove juntas em movimento. Há reuso dos buffers
de pose e do host. Os objetos nativos são retirados no fim da concessão.
Ainda não há reciclagem integral dos objetos JS de cada quadro.

## Limites da evidência

- Quadrúpede nativo, impulsos (0,25, 0, 1), (6, 0, 24) e (20, 0, 80)
  em N·s. Respectivamente recuperou controle, tentou passo e recuperou,
  caiu e repousou. O terceiro teve 14 observações de pares internos e
  repetição idêntica. Um impulso inverso alterou a direção da queda.
  O pior contato de solver transitório das três corridas chegou a
  29,1 mm. Não se garante ausência de penetração.
- No teste combinado de cócoras, alerta, giro e galope da anatomia de
  braços longos, o pico de sobreposição dos volumes internos passou
  de 136,8 para 58,7 mm. A restrição de velocidade do corretor da #258
  admite erro residual. As provas dessas duas anatomias são de rig nativo
  em Node. As capturas de navegador são do humanoide.
- O suporte calcula distribuição estática e intervalos de alcance.
  A fase aérea, a base insuficiente e o alvo impossível são observáveis.
  A fase dinâmica usa manifolds reais. O modelo de dobradiças ainda
  simplifica ombro, pelve e tronco. A equivalência de trajetória e
  hitboxes com física ativa não foi homologada. Saves, morte de campanha,
  projéteis e câmera jogável permanecem nas rotas anteriores.

## Reprodução na raiz

```sh
npm ci
node --import ./tools/test-physics.mjs --test tests/articulated*.test.mjs
node tools/articulated-benchmark.mjs
node tools/articulated-scale.mjs
node tools/build.mjs --test --trials --voice-fixture divina-comedia
node tools/articulated-browser.mjs
node tools/articulated-browser.mjs --live
node tools/combat-contact-browser.mjs --divina-only
node tools/build.mjs --test titanic
node tools/build-studio.mjs --test
node tools/articulated-studio-browser.mjs
```

Defina CHROME_BIN para o Chromium local. O build de teste usa a voz de
fixture disponível no projeto. Os ensaios escrevem em dist/articulated.
