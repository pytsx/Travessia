# Material espacial · terreno estruturado de Veredas

A apresentação candidata continua opt-in por `?matter=2`. O jogo padrão
e os mundos sem climatologia regional conservam seus caminhos anteriores.
Nenhuma versão de save, receita física, célula, malha, colisor, cultivo,
inventário ou catálogo foi migrada. O código da fábrica para receitas v1
e v2 salvas continua aceitando e produzindo os mesmos mapas.

## Autoridades

- A climatologia regional existente é amostrada em coordenadas globais,
  nos centros da mesma grade de 10 m usada pelo estado regional de
  matéria. Um campo de 11 × 11 células, alinhado globalmente e com halo,
  cobre os setores residentes e o alcance visual. Uma visita nova
  produz a mesma predisposição; nenhuma região adquire outra receita
  porque foi visitada em um horário ou ordem diferente.
- Musgo nasce do campo de constituintes, fissuras e folhas da fábrica
  2.0. A umidade/precipitação habitual e exposição determinam a
  oportunidade de formação, que desloca a borda real do agrupamento.
  Não é uma tinta verde uniforme ou uma nova camada de ruído. A
  espessura aparente usa a mesma altura de substrato/folha; rugosidade e
  normal participam da iluminação padrão. A aproximação dinâmica de
  normal por gradiente e rugosidade média da colônia não é um bake
  independente idêntico ao original; precisa de homologação visual.
- A umidade **atual** de solo é a mesma consulta `moistureAt` que
  os contatos de escavação já utilizam em Veredas. Ela é lida em um
  tick absoluto capturado, sem escrever no solo, sem introduzir um
  inventário de água e sem histórico meteorológico adicional. A
  umidade muda a cor e a rugosidade do substrato, não a identidade
  da matéria ou a formação habitual de musgo. Canteiros irrigados
  continuam regidos pelo estado próprio já existente; esta projeção é
  do solo ambiental, não uma simulação de irrigação.
- A apresentação amostra até três células a cada quatro passos fixos.
  A publicação é atômica, com uma consulta de umidade a cada três
  segundos simulados e atraso explícito de processamento de até 164
  ticks. Durante movimento a grade pode se recentrar conservando a
  parte estática comum. Nenhuma amostra do futuro ou mosaico de
  diferentes ticks entra no shader. Fora da cobertura a amostra
  usa o baseline declarado, não clima clamped da borda. Uma falha
  mantém a última publicação e o host suspende a projeção com
  diagnóstico; não muda a simulação. Reabrir um save recompõe o
  campo derivável a partir de seu tick e coordenada, sem serializar
  texturas ou fila óptica.

## Orçamento

Três receitas base em 512² (12.582.900 bytes com mipmaps), mais um
sampler de array de sinais de duas camadas (2.796.200 bytes) e um
sampler RG8 de 242 bytes para o clima/solo. Mesmo incluindo a receita
de madeira 128² já usada pela cena: 15.641.482 bytes. São mapas de
textura, não um orçamento da GPU inteira. Não há mapas de PBR
adicionais por região, nem passe adicional, nem cópia de física.
O worker original continua produzindo cada base; os sinais de
moss são compilados cooperativamente uma vez no carregamento.
Antes de promover o efeito, verificar contagem de samplers ativos e
custo de quadro na GPU real.

Na medição CPU isolada, sem navegador, a geração cooperativa dos três
mapas base e atlas levou 1,460 s de parede; a inicialização de 121
células (incluindo yields) levou 222 ms. A atualização em 98 lotes de
até três consultas mediu mediana 0,852 ms, p95 1,161 ms, p99 1,692 ms,
máximo 2,076 ms. Estes números são do computador de prova, não FPS.
A memória, as consultas e a reconstrução não crescem com a extensão
explorada do mundo.

## Prova

A seed 4172 com perfil regional-v1 possui `dry-loam` real nos dois
pontos (-595,-595) e (365,5). No mesmo algoritmo e receita de material,
a oportunidade habitual é 0 e 0,73413 respectivamente. A fixture
reabre os dois saves de entrada, preparados com a física native, e
registra o terreno do jogo, a umidade da mesma autoridade, os samplers
ativos, o custo de desenho e a persistência. Ela não alega que o
trajeto de centenas de metros foi percorrido pelo jogador.

```sh
node --import ./tools/test-physics.mjs --test tests/spatial-material.test.mjs tests/pbr-morphology.test.mjs
node tools/build.mjs --test veredas
VEREDAS_PROOF=dist/spatial-material-proof node --import ./tools/test-physics.mjs games/veredas/tests/material-spatial-browser.mjs
```

A evolução lenta da cobertura de musgo já implementada nos troncos
permanece separada; esta mudança não atribui crescimento temporal
inobservado ao terreno. A Divina pode reutilizar o atlas e a projeção
genéricos depois de verificar seu contrato de coordenadas da ponte e
orçamento de samplers (incluindo depósitos), sem duplicar a autoridade.
