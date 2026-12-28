# Vigília — O Marco da Madrugada

**Documento de autoria de uma experiência de exploração**, não um novo
jogo programado. Caminho de terra entre árvores, neblina antes do nascer
do sol, abrigo de pedra com telhado inclinado, lanternas de bronze
e um arco de saída. O jogador é a vigia recém-
chegada, encarregada de confirmar um marco e manter a observação antes
de atravessar o limite do posto. É uma composição visual e jogável
distinta da Estação 07.

## Jornada

1. Partida no caminho sul, olhando para o norte; siga o caminho e use
   **E** diante do marco (alvo sólido à direita).
2. Continue pela trilha até a área de observação indicada. Permaneça
   por **2 segundos de simulação** com os pés apoiados. O progresso
   volta a zero se sair ou saltar.
3. Passe pelo vão real do arco de pedra e alcance a área de saída.

**WASD** movimentam, **Shift** corre, **Espaço** salta, **V** alterna
as câmeras e **Esc** retorna da prévia para edição. A HUD de objetivos existente comunica etapa, alvo e permanência; a HUD
autorada apresenta o título da experiência, objetivo atual, percentual
de etapas concluídas e controles, todos por fontes nativas; um painel de autoria
permite editar a configuração sem escrever código.

A jornada só é considerada concluída após o switch aceito pelo host,
120 ticks consecutivos elegíveis e entrada física na área de extração.
A visão do NPC vigia altera uma postura estacionária quando o jogador
se aproxima e volta a repouso após perder o alvo; não é uma patrulha,
perseguição, conversa ou combate. A água lateral é uma bacia rasa
nativa, não um rio ou obstáculo obrigatório. O som de zona usa ruído
local existente, sem música e sem efeito no sucesso da missão.

## Autoria e reprodução

Importe `vigilia-marco-da-madrugada.json` no Travessia Studio; a
receita v2 depende do suporte a permanência contínua (#304) e da HUD declarativa (#309). O
documento usa exclusivamente contratos atuais: terreno procedural
64 m jogáveis + margem 8 m, caminhos, ambiente de neblina (05:45,
HDR), vegetação de catálogo, chão florestal mapeado e superfícies PBR, arquitetura procedural
com colisores reais, bacia rasa, NPC de postura contextual, operações
de mundo e áudio espacial de zona. Quatro instâncias decorativas da
mesma lanterna GLB original (34 KiB, bronze e vidro emissivo; não
emite iluminação dinâmica nem aciona objetivos) enquadram os pontos
do percurso. Não embute um motor, script, shader, catálogo novo ou
assets externos.

`generate.py` é uma receita de conteúdo determinística, útil para
reproduzir a configuração. Não roda no jogo. `verify.mjs` usa a
engine real para inspecionar/atravessar essa mesma configuração,
sem simular um progresso falso:

```sh
python examples/vigilia/generate.py
node --import ./tools/test-physics.mjs examples/vigilia/verify.mjs
```

### Evidência e limites atuais

- Documento 70 entidades, 6 elementos de construção / 48 descritores
  físicos, 118 entradas no orçamento combinado de autoria (limite
  120), terreno de 25.921 vértices; três etapas.
- CPU nativa: 935 ticks, switch real aceito uma vez, saiu/retornou
  e saltou com reinício da permanência, 119/120 não conclui, 120/120
  conclui, visão central livre e lateral bloqueada pelo arco, KCC
  atravessou fisicamente até (aprox. -0,002; -11,244), guard
  retornou a idle, documento preservado.
- Na primeira prova real, a HUD e a edição/save/reopen funcionaram,
  o checkpoint foi aceito, e o áudio nativo estava ativo com pico
  de amplitude maior que zero. A caminhada longa em renderização
  por software percorreu 8,64 m em 35 s, ainda em movimento normal
  e sem bloqueio da física, mas a fixture encerrou antes da zona.
  A primeira composição também mostrava chão demasiado escuro,
  pouco contraste da trilha e cobertura plana simples. A versão
  refinada antecipa luz de amanhecer ainda com sol abaixo do
  horizonte, utiliza textura mapeada nativa, telhado inclinado,
  e lanternas originais. O caminho físico e os objetivos não mudaram;
  a prova seguinte usa o Shift real no trecho longo, sem ampliar
  tolerâncias.
- **Prova nativa concluída na versão refinada**: Studio cumulativo de
  autoria (candidata #309 antes da sincronização dos últimos arquivos
  Max #306), Chromium 141, HUD alterada pelo inspector e restaurada,
  save/reopen com o mesmo conteúdo e bytes do GLB, objetivos 0/3 → 3/3
  por teclado real no Studio e no HTML exportado (7.017.966 bytes).
  Salto reiniciou 45 → 0 → 8 e 40 → 0 → 9, dez frames no ar em cada
  visita, sem sair da zona. A reação de visão do vigia ocorreu, e
  retornou a idle ao perder o alvo. O arco foi cruzado fisicamente
  até z=-12,6596 e z=-12,6635. Áudio nativo ativo, pico > 0, sem
  pedidos HTTP ou erros JS/WebGL. O arquivo exportado é o realmente
  testado, não reconstrução posterior.
- O documento usa a mesma autoria, operações, HUD e topologia que
  entraram em #309 (main `28ceb351`), mas o HTML de evidência foi
  produzido antes da sincronização final do controlador corporal
  #306. As 19 fontes de autoria/física de mundo, HUD, terreno,
  interação, construção e assets consultadas são idênticas; os
  três arquivos compartilham alterações condicionais de Max em
  KCC/locomoção/humano. A rota padrão não envia descent/plantPhase/
  plannedSupport e não ativa o piloto corporal. Não afirmamos
  identidade byte a byte do HTML com toda a main pós-Max; uma prova
  de export na revisão mais nova pode ser repetida separadamente.
- Visual real melhorou com as lanternas quentes, telhado inclinado,
  fundo de neblina e arco enquadrando a saída. É uma experiência
  pequena para mostrar capacidades, não um jogo comercial
  acabado. O HUD de apresentação funciona, mas o export conserva
  o painel diagnóstico do Studio, as metas usam círculos de
  marcação e o alvo nativo é uma geometria simples.
- Não há narrativa ramificada, inventário, combate, perseguição,
  save de progresso da partida ou sequência cinematográfica. A
  limitação de comportamento estacionário não é escondida.

A rota de corrida/soltura da segunda prova também passou pelo perfil
de movimento de produção, com aceleração/desaceleração nativas:
704 ticks no total; checkpoint z=15,798, fim de corrida z=6,530,
fim da aproximação a pé z=4,515 (dentro do raio 1,3), aproximação
do arco z=-4,400, saída z=-12,471 e um único commit aceito.
O salto físico volta a zerar o contador. Ambos os verificadores
passaram também contra a fonte cumulativa de Studio com topologia/HUD.

Para repetir a prova do HTML na revisão atual:

```sh
npm run build
CHROME_BIN=/caminho/do/chrome node examples/vigilia/proof.mjs
```

`evidence.json` guarda os recibos reais das duas visitas e os hashes dos
artefatos produzidos. HTML e capturas completos são entregas separadas, não
serão versionados neste repositório.
