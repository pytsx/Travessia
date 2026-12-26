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

**Limite da primeira fatia (PR99):** a espada ainda inicia o contato na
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

## Segunda fatia: contato de espada medido (branch de revisão)

O motor `strike-envelope.js` recebe uma curva de ângulo amostrada na pose
autoral, duração, alcance e meio-cone. A curva monotônica delimita a janela
e a direção da varredura, convertida explicitamente ao meio-cone de jogo.
A instância pertence a uma ação fixa do jogador; aplica no máximo um
impacto por entidade, apenas no intervalo atravessado por cada passo de
simulação. Um desvio da câmera livre não altera a orientação do ator.
Troca de equipamento, esquiva, dano e entrada em barco interrompem a ação
pendente. O som do movimento inicia com o golpe, impacto/efeito e
interação da espada acontecem na janela física. Consultas conservadoras do
plano e a mesma geometria estática do Rapier bloqueiam cobertura; o motor
não depende da malha da câmera.

**Medida real:** `blade-world-rig.test.mjs` monta o modelo de produção
(`personagens.model`, o esqueleto e a espada original em sua mão) e
amostra 24 fases de 0,39s. A parte ativa escolhida é da fase 9/24 à 15/24
(146,25–243,75ms). O pico do comprimento horizontal do tip nessa janela
é 1,493m; o alcance de jogo original é 2,85m, mais o raio do alvo, com
meio-cone 0,96rad. **Não é colisão literal da malha.** O alcance assistido
é deliberadamente preservado para não mudar dificuldade arbitrariamente.
A varredura opcional `strictBladeContacts` testa amostras axiais da
lâmina de mundo contra cilindros verticais e pode encaminhar contatos
a uma consulta de cenário; é aproximação discreta limitada a 128
subdivisões, não solução contínua de triângulos. No mesmo teste físico
de pose, atinge um alvo ereto próximo, mas não o alvo baixo nem o alvo
a 2,5m. Não está ativada no jogo; trocar para alcance literal requer
decisão de balanceamento/pose para bichos baixos.

A interface de teste espera a ação visível terminar antes de trocar
slot e defende golpe anunciado; não há espera artificial no motor.
As três jornadas reais continuam exigindo todas as fases, assinaturas,
ondas, missões e oito saídas. A prova do Chrome permanece gate separado
de revisão. Nenhuma mudança de câmera, áudio ou outros jogos nesta fatia.

O cenário adicional `sword-contact-browser.mjs` roda no modo livre de teste
após todas as verificações anteriores de Chrome. Prepara um alvo e uma
parede descartáveis, usa clique real do canvas e deixa o loop nativo avançar
a janela. A prova exige HP intacto no clique, exatamente um impacto de 34
dentro da janela nas duas câmeras e nenhum impacto pela parede estática.
O mesmo cenário em Node usa o jogo/cápsula reais; Chrome é necessário para
confirmar o caminho de entrada e apresentação, não substituído por Node.
