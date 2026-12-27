# Movimento corporal · crítica e revisão A/B

**Estado de revisão artística.** As receitas antigas continuam em A. B é um estudo solicitado explicitamente no documento de corpo. A experiência de jogo permanece como estava. A queda ainda apresenta interpenetração transitória e a retomada assistida merece outro passe. Não há aprovação visual automática.

## Como assistir

- [Gestos](gestos.mp4) · 0–5,37 s em corpo inteiro, sem nomes dos gestos. Tente identificá-los antes do segundo plano. Depois, detalhe a partir de 5,37 s, rig feminino e lado esquerdo a 70% a partir de 10,73 s e braços em primeira pessoa a partir de 16,1 s.
- [Queda](queda.mp4) · pedido de retomada condicionado ao repouso. O segundo trecho começa aos 8,6 s e não pede retomada.
- [Demais ensaios](catalogo.mp4) · posturas, equilíbrio, agachamento em duas amplitudes, apoio e força, e transporte. O exercício é uma combinação nova de clipes existentes. Nos dois lados a partitura é a mesma.
- [Documento do Studio](social-tab.jpg) · na aba **Corpo inteiro**, selecione o rig e o ensaio. Use **Fixar A**, marque um instante na linha do tempo e mude **A · Atual** para **B · Estudo**. **A / B** alterna com a referência sem perder o instante. Há reprodução, pausa, repetição, busca temporal e as duas câmeras do mesmo esqueleto. Um novo ensaio volta à interpretação original.
- [Divina no jogo real](divina.jpg) · A à esquerda, B à direita. São dois registros do mesmo quadro da mão livre, com o personagem vestido. [Pose e apoios](social.json), [espada e mãos](actions.json) e [medidas do catálogo](metrics.json).

Filmes de 1000 × 600 a 30 quadros/s. Cada metade vem do canvas WebGL nativo, com a mesma câmera, rig, relógio a 60 Hz, sequência e impulso em A e B. A câmera de comparação em terceira pessoa fica fixa. A câmera de braços acompanha o corpo. A captura usa a entrada de testes do Studio com a mesma cena e o mesmo compositor do documento. A faixa de diagnóstico físico é ocultada para ler a silhueta. O FFmpeg recorta e justapõe os quadros, sem retimar. Os tempos dos dois fluxos são comparados antes de codificar. A velocidade de reprodução do vídeo não mede a capacidade do dispositivo.

## Observação antes da intervenção

Revisei primeiro os ensaios originais, inclusive os intervalos entre ações, no manequim vestido. A escala a seguir é um juízo visual de quem implementou, sem teste cego com espectadores. **1** significa que a intenção se perde, **2** que a ação é reconhecível mas mecânica, **3** que é legível com ressalvas e **4** que é candidata a avaliação artística. Nenhuma nota equivale a aprovação. Na coluna de direção, cada linha percorre preparação, execução, desaceleração, acomodação e saída.

| Ensaio | A → B | Problema observado e direção do movimento |
| --- | --- | --- |
| Acenar | 2 → 3 | A mão cruzava o rosto com o quadril parado. Abrir a clavícula e deslocar a carga antes de elevar a mão. Oscilar o antebraço, atrasar o punho e reduzir o arco ao encaminhar o convite. A base ainda é larga. |
| Chamar | 1 → 3 | A preensão permanecia fechada. Aproximar o tronco, supinar, abrir a mão, trazer dedos em tempos ligeiramente distintos e ceder o punho antes de reabrir. Reservar a extensão seguinte para apontar. Avaliar se a cadência parece insistente. |
| Apontar | 1 → 4 | O alinhamento de uma única direção não fixava o giro da palma. Antecipar com cabeça e tronco, levar o ombro, estender o cotovelo e pronar. Aliviar o alcance após o acento, sustentar o indicador e recolher para o peito. O olhar é sugerido pela cabeça. |
| Cumprimentar | 1 → 3 | O final parecia uma mão pendente. Recolher a mão aberta ao peito, inclinar cabeça e coluna, deter o arco breve e soltar com retorno de peso. É uma saudação respeitosa, sem aperto de mão. |
| Posturas | 2 → 2 | A entrada em cócoras tinha um tranco. Graduar a flexão, assentar, reestender e voltar ao repouso. A sequência de ajoelhar, trabalhar e erguer mantém as fases do clipe e ainda pede revisão do peso no joelho. |
| Equilíbrio | 2 → 2 | A surpresa e os braços muito abertos parecem defensivos. Deslocar o corpo no susto parado, deixar o passo absorver o desequilíbrio, frear e recompor a base. O tropeço em marcha continua dirigido pelo clipe. |
| Apoio e força | 2 → 2 | A mão alcançava o objeto sem preparação visível de carga. Aproximar o peso, carregar a palma, empurrar, inverter para tração e então aliviar. Os alvos e a autorização são os do objeto original. Falta modulação pelo esforço real do objeto. |
| Transporte | 3 → 3 | Levantar da cadeira e caminhar já eram legíveis. A passagem de alcançar para pegar era rápida. Preparar o tronco, receber e estabilizar a carga, mantê-la em marcha, pousar e liberar antes de acenar. A preensão continua curta. |
| Exercício | 2 → 3 | Não havia uma partitura esportiva própria. Aplicar à mesma postura uma descida parcial e uma completa, desacelerar no fundo, sustentar e subir antes da próxima. A variação é de intensidade e duração. Não há avaliação clínica da técnica. |
| Impacto | 1 → 3 | Em A a pelve e o tórax eram uma peça. Perder a base, tentar o passo, recrutar braços se houver tempo, ceder nos contatos e dissipar energia. Sem autorização, continuar sob gravidade e contato. |
| Queda e retomada | 1 → 2 | Em A a cabeça chegava junto ou antes da mão. Distribuir a flexão, absorver o choque e estabilizar. Esperar repouso e autorização antes de carregar os apoios e reassumir a marcha. A extensão final ainda tem aparência assistida. |

### Referências e escolhas

- [Ajustes posturais antecipatórios do tronco](https://pubmed.ncbi.nlm.nih.gov/29368403/) e [antecipação, sobreposição e acomodação em animação](https://graphics.cs.cmu.edu/nsp/course/15-464/Fall05/papers/lasseter.pdf) orientaram a defasagem entre preparação da base e traço da mão.
- [Acenos observados com captura de movimento](https://digitalcommons.usf.edu/fcrar/2019/may9/11/) e [coordenação entre olhos, cabeça e apontar](https://pubmed.ncbi.nlm.nih.gov/6468552/) motivaram examinar várias articulações. O apontar frontal com a palma para baixo é direção artística deste ensaio. Não foi adicionada animação ocular independente.
- Para o convite adotei a variante de palma para cima. Há variação cultural descrita por Samovar, Porter e McDaniel em *Communication Between Cultures*, 8ª edição, seção *Beckoning Gestures*. A mão no peito também é uma escolha expressiva específica.
- [Reação dos braços em queda frontal provocada](https://pubmed.ncbi.nlm.nih.gov/34923206/) e [observação de quedas em instituições de longa permanência](https://pubmed.ncbi.nlm.nih.gov/36477785/) sustentam avaliar direção, janela de reação e ordem dos contatos. As populações desses trabalhos são específicas. Não se transferiram tempos clínicos para todo personagem. A curva e os ganhos são hipóteses de animação. Nenhum clipe, vídeo ou dado de terceiros foi incorporado.

## O que mudou no mecanismo

- `compileBodyRecipe` aceita `style: "observed"` como escolha explícita em v1. Sem esse campo a partitura original mantém sua interpretação. A variação usa lado, intensidade, tempos e referências de ombro do próprio esqueleto. Os quatro gestos se ligam por rotações locais de duas soluções do mesmo IK. A composição usa o pulso do convite para escalonar os dedos do catálogo, em vez de manter uma preensão fechada. A transferência da pelve refaz os dois apoios com `limbSolver`. A postura social entre traços mantém os antebraços fora das coxas. Liberar a folga cedo demais reintroduziu até 46 mm no fim da partitura feminina durante o desenvolvimento.
- A camada respeita reservas de mão, voo, gesto de arma, ferramenta e pose da câmera. A passada continua com o controlador nativo. Nas interações a intenção de peso entra antes da resolução da palma. O Studio usa o controlador de apoio de #265 e a autocolisão de #258 na sequência social estacionária. O compositor portátil isolado não instancia um mundo nem promete apoio físico sem o adaptador do host.
- Em `protectiveBody`, o perfil humano divide a massa da antiga peça pelve–pescoço entre pelve e tórax sem trocar o comprimento dos ossos. O perfil estabelece eixos e curso de flexão de cotovelo para a configuração física, acrescenta mobilidade aos ombros e define alvos de resposta. A receita base fica intacta. O controlador de Rapier lê direção, velocidade e perda de base. A resposta leva 108 ms para começar, cresce em 245 ms e cede em 240 ms após o contato de mão ou antebraço, ou expira. Na direção contrária fica inativa. Em contato cedo demais não dispara um alcance tardio. São parâmetros do perfil, sem sequência de queda por direção.
- Após o repouso, só há tentativa sob autorização, com a verificação de espaço e o retorno ao KCC de #265. No ensaio com retomada o host espera 24 ticks de repouso. A assistência de subida reparte a correção entre pelve e tórax e usa a pressão nos apoios. O motor de Rapier 0.19.3 recebe ganhos limitados pela demanda de torque. Não há teto rígido de torque garantido pela API JS. A mão detectada é um volume do rig, e o pescoço com esfera é a aproximação da cabeça.
- O arquivo físico experimental continua exportável em JSON. `style` seleciona a derivação do perfil em tempo de execução. O inspetor mantém a receita de origem. A cena jogável só aceita as partituras portáteis que já tinha permissão para receber. O teste da Divina empresta o rig vestido com o jogo congelado, mantém o braço livre esquerdo como emissor e restaura a pose. O terreno fica a cargo de um único adaptador de apoio nessa prova. Projeções duplicadas no teste deixavam a massa até 0,41 m fora da base. Na foto da Divina a espada acompanha a mudança do tronco e seu ângulo também muda. O ensaio social é congelado e não resolve golpes. A equivalência dos extremos foi verificada separadamente, no caminho de combate preservado. A interpretação B fica fora das janelas de combate. A locomoção e a morte do jogo permanecem inalteradas.

## Critérios mensuráveis e limites

Quatro gestos, dois rigs humanos, lados direito e esquerdo. A a 100%, B a 55% e 100%. O eixo frontal é +Z e o vertical é +Y no ensaio. Os cossenos da palma usam a normal local espelhada pelo lado. A abertura dos dedos é o ângulo entre as direções do indicador e do médio. O teste captura os ossos depois da composição, incluindo o fim da partitura. As medidas descrevem o movimento, sem pretensão de serem padrões antropométricos.

| Sequência masculina direita, intensidade 1 | A | B |
| --- | ---: | ---: |
| Excursão lateral da pelve | 7,8 mm | 76,2 mm |
| Normal da palma em direção ao chão no apontar | 0,356 | 0,994 |
| Variação de abertura dos dedos no convite | 0 rad | 0,241 rad |
| Menor altura da mão entre os traços | 0,907 m | 1,188 m |
| Maior velocidade angular entre os ossos observados | 26,22 rad/s | 13,85 rad/s |
| Maior variação da velocidade angular escalar por segundo | 507,5 rad/s² | 146,2 rad/s² |

Em B, os oito percursos mantiveram os dois pés plantados. A menor margem da base foi 28,1 mm e a maior deriva medida foi cerca de 0,004 mm. O erro residual de autocolisão do ensaio social ficou abaixo de 1 mm. Na Divina, seed 234896, os oito registros em encosta tiveram margem de pelo menos 29,75 mm, sem mudar o estado amostrado de posição, suporte, HP, mana, relógio, disparos, contagem de golpes e matriz da câmera. A rota protegida independente confirmou 12 pares de extremos da espada em 1P e 3P com erro máximo abaixo de 10⁻¹² m. Nos testes nativos a parede bloqueou o dano e a conjuração manteve a comparação de 70 quadros por versão.

| Queda frontal, impulso [25, 0, 100] | Mão / cabeça em ticks de 60 Hz | Pico angular | Maior penetração de volumes em todo o ensaio |
| --- | ---: | ---: | ---: |
| Masculino A | 89 / 89 | 26,51 rad/s | 52,36 mm |
| Masculino B | 84 / 113 | 14,96 rad/s | 22,46 mm |
| Feminino A | 90 / 89 | 29,50 rad/s | 63,48 mm |
| Feminino B | 87 / 115 | 17,16 rad/s | 32,19 mm |

O primeiro contato da mão antecedeu o da cabeça em 29 e 28 ticks. O pico masculino de B ocorreu no pé durante a subida. No feminino de B ocorreu na mão. Na queda para trás a proteção frontal ficou inativa e os picos de penetração chegaram a 37,53 e 44,59 mm. O afastamento máximo das âncoras de junta em B ficou em torno de 1 mm. Os dois rigs recuperaram o controle nos dois sentidos. Os volumes físicos não representam cada vértice da pele. Não foi comprovada ausência de interpenetração visual em todas as transições. Os valores impedem promoção automática para o jogo. A próxima revisão deve examinar particularmente as mãos sob carga e a extensão final para levantar.

## Custo local

Windows, Intel Core Ultra 9 285H, Node 24.16.0, um ator, 642 ticks de aquecimento e 1.926 amostras por configuração. Tempos de execução por tick sem renderização. Alocação estimada por amostragem do heap V8 em passagem separada de 642 ticks, incluindo objetos coletados. O JSON inclui variação bruta de heap e RSS. Essas variações dependem do GC. Não estimam memória retida nem alocação interna do WASM.

| Interpretação | p50 | p95 | Estimativa JS por tick |
| --- | ---: | ---: | ---: |
| A · compositor | 0,066 ms | 0,130 ms | 16,5 KiB |
| B · compositor | 0,089 ms | 0,193 ms | 17,0 KiB |
| A · compositor e apoio | 0,291 ms | 1,381 ms | 76,6 KiB |
| B · compositor e apoio | 0,282 ms | 0,624 ms | 74,9 KiB |

A camada expressiva isolada custa mais. A dispersão do teste com apoio não permite concluir ganho de desempenho. Ainda há alocação importante no caminho de apoio. Não extrapolar para FPS ou multidões.

## Reprodução

Use o workspace instalado pelo projeto, Node 24 e `CHROME_BIN` apontando para Chrome. Para a montagem dos filmes use FFmpeg com libx264 e drawtext. Fora do Windows, indique uma fonte local em `MOTION_FONT`. O relatório desta revisão usou Chrome Windows 159.0.8154.113 para o documento e regressões nativas e Chromium headless do Playwright para a gravação. A compilação local do Studio resolveu os exports de `@travessia/engine` diretamente no workspace por restrição a links no ambiente local. O CI mantém a instalação e o build oficiais.

```sh
npm ci
npm run build
node --import ./tools/test-physics.mjs --test tests/body-actions.test.mjs tests/studio-body.test.mjs tests/expressive-motion.test.mjs
node --expose-gc --import ./tools/test-physics.mjs tools/benchmark-expressive.mjs
node tools/articulated-document-browser.mjs
node studio/workspace/authoring-browser.mjs
node studio/workspace/editor-tabs-browser.mjs
node tools/build-studio.mjs --test
node tools/studio-body-browser.mjs
node tools/articulated-studio-browser.mjs
node tools/motion-capture.mjs a recovery,impulse,close,sport,balance,posture,force,load,social
node tools/motion-capture.mjs b recovery,impulse,close,sport,balance,posture,force,load,social
node tools/motion-capture.mjs a left woman
node tools/motion-capture.mjs b left woman
node tools/motion-film.mjs
node tools/build.mjs --test --trials --voice-fixture divina-comedia
node tools/articulated-browser.mjs --motion
node tools/articulated-browser.mjs
node tools/articulated-browser.mjs --live
node tools/combat-contact-browser.mjs --divina-only --articulated
node tools/brasa-continuity-browser.mjs --articulated --no-capture
```

A validação local passou em 885 testes da suíte completa, incluindo 18 testes do recorte corporal. Os builds dos dois jogos, o documento no Studio, a reabertura e exportação offline do projeto, os testes de equipamento e a conjuração passaram. O ensaio de exportação JSON foi repetido com uma pasta temporária gravável após o primeiro download ser cancelado pelo ambiente.

O benchmark grava séries por tick em `dist/motion` com altura e velocidade do centro de massa, margem, giro, contatos, profundidade, ângulos e recrutamento. O gravador gera `samples.json` para cada tomada. O teste do documento mantém o diagnóstico de framebuffer e falha em erro WebGL.
