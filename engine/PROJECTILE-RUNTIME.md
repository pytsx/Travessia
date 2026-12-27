# Projéteis e volumes de contato

O contrato opcional `projectiles` é JSON validado em `defineGame`.
As aplicações escolhem velocidades, gravidade (fixa ou intervalo de
aceleração), duração, relógio (tempo restante ou idade), limites de
mundo, grupos ordenados do sweep, raios e volumes horizontais.
A engine não conhece feitiços, HP, mana, facções específicas ou
regras de defesa. O grupo/facção é uma identificação fornecida pelo host.

`projectileRuntime(spec)` usa o mesmo objeto de projétil que o host e
o renderer já leem, sem duplicação de posição/velocidade ou de simulação.
O estado auxiliar é fraco e local à visita: ID, geração, perfil,
proprietário e a passagem de simulação. `launch` valida a velocidade
real; `beginPass` delimita o tick e `begin` protege contra referência
aliased. A adoção de objetos legados finitos permite as provas existentes
de tunneling sem alterar o limite de lançamento normal. `sweep` usa
`castDisc`, slabs e ordem autoral; empate exato mantém o grupo anterior.
O heightfield é uma opção com busca delimitada pela primeira colisão
e orçamento de amostras. `volume` itera a região horizontal na ordem
original, consultando elegibilidade e LOS do host antes de cada efeito.

`commitPosition` e `advanceClock` só podem ocorrer uma vez por
frame, na ordem escolhida pelo consumidor. `finish` diferencia
continuação, término e reflexão. A reflexão mantém o objeto/ID,
muda a geração, e recebe o novo perfil e proprietário do host.
Um contorno geométrico não autoriza dano nem ricochete por si:
o host decide o resultado e explicita se é contato aceito ou mero
término (expiração, limite etc.). O envelope tem ID de contato
único por geração, coordenada imutável e referências vivas ao
projétil, proprietário e alvo; não é um payload persistente.
A apresentação consome o envelope retornado sem reaplicar efeito.

**Divina:** Brasa, disparos hostis, retorno e ajuda usam perfis autorais
23/9 m/s e 3,5s, os mesmos raios e cobertura. Vida restante e
solo no endpoint precedem ator; o caso do caixote continua antes
disso. Aparo e Véu permanecem regras do jogo. Os volumes de 3,5/5m
da Brasa preservam alcance estrito, ordem, dano e LOS. O efeito
de término usa a referência do projétil no envelope (incluindo
origem, altura e flags existentes); nenhuma partícula ou som extra.

**Studio:** gravidade precede trajetória, a colisão de terreno é
varrida até a primeira colisão com corpo; contato precede idade
e limites. O envelope identifica corpo ou superfície e alimenta
a ação de contato de #98, deixando a integração de corpos ao Rapier.

Esta etapa depende do contrato de #98; não modifica geometria/alcance
da espada, telegraph/áreas de chefões ou regras da progressão.
Os adaptadores de telegraph terrain/water e avisos temporizados
permanecem uma etapa posterior de #143. Não afirma física de malha,
multiplayer, ou alteração de velocidade/dano.

Comparação replay real: `tools/verify-projectile-runtime.mjs` e
`tools/verify-combat-contact.mjs` com
`node --import ./tools/test-physics.mjs <fixture>` na baseline e
no candidato. O primeiro cobre parede, alvo, expiração, solo,
retorno, cobertura, guarda tardia, dois volumes, balística e
limites/idade do Studio; o segundo cobre o contato anterior de
Divina e Studio no mesmo seed/clock.

Prova offline Chromium: `CHROME_BIN=<chromium> node tools/projectile-runtime-browser.mjs`
usa a sessão real capítulo 6 em modo livre, entrada confiável de mouse para
Brasa e guarda, e UI real do Studio. Baseline com `PROJECTILE_BUILD=<dist>
--baseline`. Mesma arena e entrada: Brasa 36 de dano, parede e expiração
0, retorno de aparo 10 de dano no atacante, jogador 100 HP, um aparo.
Vetores de lançamento idênticos; diferença máxima do endpoint entre
processos de navegador menor que 1 micrômetro. Partícula recebe objeto
original, sem substituição. Candidato expira sem contactId, parede/alvo
um contato, retorno preserva ID e gera contatos 4:0/4:1. Studio 1/1
impacto nativo em esfera e reset 0/0. O helper reaproveita também
a sessão já aberta de CI da Divina; nenhuma startup extra no CI.
