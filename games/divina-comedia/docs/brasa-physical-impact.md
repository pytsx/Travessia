# Brasa: piloto de reação física ao impacto

## Ativação intencional

O comportamento normal permanece o mesmo. Abra o jogo compilado com
`?brasa-impact=1` no final da URL (inclusive offline, por exemplo
`file:///.../dist/index.html?brasa-impact=1`). A opção é transitória,
não uma preferência persistida no save. Entre no modo livre ou na
campanha com Brasa, lance a magia contra uma sombra comum que sobreviva
ao golpe. Compare sem o parâmetro. Um guardião, alvo protegido, morto,
ou já sendo deslocado por outro efeito não deve sofrer o recuo extra.
Não há mudança de partículas, armas, dano, custo, recarga ou explosão.

## Autoridade

O primeiro contato continua vindo do CCD existente do projétil.
O efeito declarativo `brasa-impact` aplica o dano normal; o recuo só
é emitido se houve perda real de HP e o alvo continua vivo. O objeto do
projétil é consumido antes do despacho da ação, impedindo dano/recuo
repetido pelo mesmo contato. O impulso usa a direção horizontal de
voo no impacto, não a posição atual do lançador. A área de explosão
continua usando o dano original, sem impulso extra.

`combat-effects.js` valida os perfis de contato e oferece uma operação
reutilizável `impact`: momentum, duração, velocidade e distância máximas,
massa e resistência do alvo, ancoragem e proteção. O jogo declara as
classes e valores; o motor não conhece Brasa. O momentum/massa é um
**modelo de recuo de cápsula cinemática**, não a alegação de que o NPC
se tornou um rigidbody dinâmico. O cálculo apenas produz um pedido
limitado de deslocamento. O mesmo `shove` existente agrega o pedido
à movimentação do NPC em seu tick fixo, e o **Rapier existente** resolve
o contato, solo, limites e obstáculos. Durante o recuo experimental,
novas intenções de caminhada não anulam a reação; os timers continuam
e o NPC volta à IA normal no final. Nenhum segundo solver, teleport,
impulso acumulativo indiscriminado ou ragdoll foi introduzido.

Configuração piloto: momentum 150, duração .26s, limite 3m/s e .65m.
Guarda comum (massa efetiva 75, resistência .2) pede .416m; as classes
de fera têm respostas diferentes; guardião ancorado não se desloca.

## Evidência medida localmente

Na Selva original, seed 234890, com lançamento real pelo comando Brasa,
trajetória CCD, dano original 36 e a cápsula Rapier real:

- espaço livre: recuo .416136m, após 16 ticks de 1/60s, alvo ainda vivo;
- atrás de um cilindro alto de teste, no mesmo terreno: recuo .084898m,
  separação final .015102m, sem transpor o colisor;
- a IA retoma perseguição após o intervalo; quando desligado, o alvo
  continua seu comportamento anterior;
- um projétil referenciado duas vezes causa apenas um dano;
- guardião verdadeiro conserva a regra de dano, não recebe recuo;
- alvo protegido, morto ou já em deslocamento não recebe impulso extra;
- parede antes do alvo continua bloqueando o projétil; mover o lançador
  depois do disparo não altera sua direção de impacto.

Reproduzir os testes reais sem renderização:

```bash
npm ci
node --import ./tools/test-physics.mjs --test tests/combat-effects.test.mjs games/divina-comedia/tests/brasa-impact.test.mjs
npm run test:divina
npm run build:divina
```

A validação local do solver não prova a qualidade de animação ou da
renderização no hardware do usuário. A tentativa de iniciar Chromium
local foi bloqueada pelo ambiente de execução. O piloto segue
experimental até inspeção visual do jogo real.

Prova visual opcional, usando o build de homologação e o Chromium
instalado no Windows/host. Registra deslocamento do NPC real e posição
do modelo renderizado, compara ligado/desligado e não muda o dano.
`BRASA_SCREENSHOTS` opcional indica pasta local de imagens. O script
foi verificado sintaticamente, mas não executado neste ambiente:

```bash
node tools/build.mjs --test divina-comedia
CHROME_BIN="/path/to/chrome" BRASA_SCREENSHOTS="./brasa-prova" node games/divina-comedia/tests/brasa-impact-browser.mjs
```
