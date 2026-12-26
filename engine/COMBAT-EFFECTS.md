# Motor declarativo de efeitos (API v1)

O manifesto `gameSpec.combat` é opcional. `defineGame` valida e congela a
definição antes que cenas, áudio ou mundos nativos sejam criados. O motor
`combatEffects` copia/valida a definição e liga exclusivamente portas
implementadas pelo jogo. Um JSON não pode escolher uma propriedade arbitrária
do ator nem executar funções. Os únicos comandos são:

- `damage(amount, channel)`: o motor executa a porta de dano aprovada; o jogo
  pode aplicar regras próprias (escudos, etapas de guardião, crédito de vitória).
- `heal(amount)`: recuperação de HP limitada ao máximo.
- `status(status, amount, merge:set|max)` e `clear(status)`: porta de estado
  explícita, com relógio de simulação; nenhum nome de dom no motor.
- `resource(resource, amount)`: porta explícita para o recurso.
- `impulse(distance, duration, maxSpeed)`: intenção finita de deslocamento,
  limitada à velocidade declarada; não altera um corpo físico diretamente.

Cada ação tem uma janela fechada `[abertura, fechamento]` em segundos de
simulação. `begin(nome, tempo, origem)` fornece uma instância: `hit(alvo,
tempo, parâmetros, contexto)` só pode acertar cada objeto uma vez dentro da
janela. `apply` é a conveniência para uma ação instantânea. Todos os
parâmetros numéricos são resolvidos antes da primeira mutação. O jogo pode
declarar tags `blockedBy`; a porta de tags é responsável pela resistência do
alvo. Uma combinação descreve o estado exigido, se consome esse estado e o
multiplicador; o motor resolve o estado e a janela. Não há efeitos globais
entre visitas. Eventos síncronos de efeito/resistência incluem ação, ID
local da instância, alvo, origem e tempo; os de combinação incluem nome,
alvo, multiplicador e tempo. São sinais internos (não registros persistidos
nem instruções ao renderizador). O receptor pode usar os sinais para adaptar
animação, som e VFX.

## Integração real: Divina Comédia

`games/divina-comedia/game.js` declara `combat` em `src/combat.js`.
`Game.load` monta um registro por visita. `Game.action` e `castGift` usam
o executor para espada, dano de projétil, Geada, Laço, cura, escudo, condução,
dreno e Vendaval. Os campos antigos de tempo (`frozenUntil`, `stun`,
`boundUntil`, `wardUntil` etc.) são acessados somente pelas portas
explicitamente mapeadas. Guardião, regras de ritual, seleção de alvo,
custos, recarga, recompensas e efeitos visuais/sonoros existentes permanecem
no jogo. `changeHealth` limita o dano normal e a cura. O motor usa a mesma
configuração em outros jogos sem precisar conhecer o catálogo de Divina.

O impulso de Vendaval conserva `0.32 s` e o alcance original (máximo 9 m
em nível 3); a tag `anchored` mantém chefes imunes ao deslocamento. A
porta de impulso produz a intenção tradicional `push`: `Game.ai` captura
a posição, soma as intenções, restaura a posição inicial e a cápsula
Rapier resolve o deslocamento final contra os sólidos. Não se introduz um
segundo mundo físico, nem se afirma que isso é uma força de corpo rígido
com massa/tombamento. A colisão é autoridade da controladora existente.

**Limite explicitamente preservado:** a espada ainda inicia o contato na
mesma chamada de entrada do jogo (janela 0–0,39 s, acerto inicial em 0). O
executor já impede acerto repetido por alvo dentro de uma ação, mas a
sincronização com um marcador real da animação e o volume de contato
contínuo da lâmina exigem próxima fatia, medição do rig e teste de parede/
entrada/saída. Não inventamos um atraso para fazer o teste passar.
A apresentação ainda usa os eventos históricos; `onCombatEffect` é uma
porta real exercitada nos testes, não a alegação de que todo som/VFX já usa
o envelope comum. Outros efeitos específicos dos guardiões permanecem no
jogo até serem migrados com prova de paridade.

## Provas

`node --import ./tools/test-physics.mjs --test tests/combat-effects.test.mjs games/divina-comedia/tests/combate.test.mjs`
exercita definição inválida, coerção rejeitada, limite físico, janela,
deduplicação, estado por entidade, combinação/consumo e eventos observados
pela chamada real do jogo. `npm test` inclui as três jornadas completas de
origens Brasa/Geada/Laço de oito regiões, partidas a pé e de barca. `npm run
build` gera os jogos offline e Studio. Prova em Chrome é gate adicional,
não substituída por testes Node.
