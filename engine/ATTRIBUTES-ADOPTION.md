# Adoção proposta · Divina Comédia

A integração de produção fica para o integrador. Ordem de revisão no GitHub
#211 (contrato e fronteiras), #213 (execução e portas), #217 (estação neutra)
e esta proposta. Ao integrar cada antecessora, conferir a base da seguinte,
o delta e o CI correspondente. No repositório inicial apenas o novo subpath
do pacote expõe a capacidade. Os jogos e o Studio mantêm suas entradas e builds.

## Antes e depois de uma eventual adesão

| Domínio | Hoje | Próximo passo proposto e lacuna |
| --- | --- | --- |
| Mana | jogo.js inicia em 100, recupera 6,7 × dt até 100 no ramo normal, soma 7 no golpe de espada, sofre dreno e reposições contextuais. dons.js debita após sucesso. | Adaptador de conferência apenas no ensaio. Receber custo pago e recuperação autorizada do host, inclusive o ramo exato de simulação. Não converter o fluxo contínuo em pulsos arredondados. |
| Energia e controle | Corrida, guarda e repouso mudam p.energy em −10, +2 e +21 por segundo. Esquiva custa 22. energize é uma porta explícita de combatEffects. | Manter regras e ações no jogo. Recurso com saturação e reserva para novas operações. Valor absoluto de energize e debitar até o piso são regras distintas de um débito que recusa saldo insuficiente. |
| Vida e reações | p.hp/max depende de bênção e estrelas. Game.hurt e Game.damage fazem defesa, gatilhos, crédito, memória, morte e reações. changeHealth resolve os limites comuns. | Continuar com as portas existentes inclusive no NPC. Uma redução genérica de recurso perderia a semântica de dano, aceitação, combinações e duelo. |
| Temperatura e movimento | Sem medidor contínuo de temperatura do jogador nesta revisão. Há calor da caixa, clima, chill por 1,6 s com fator 0,58, frozenUntil, stun, boundUntil, wardUntil e demais prazos. | Clima e caixa permanecem na simulação ambiental. Um futuro fator temporário de locomoção exige prova da fase de início/fim e da ordem com piso, peso e mira. Não equiparar os relógios em segundos aos ticks sem comparar as bordas. |
| Efeito periódico | creatures.js liga periodicEffects ao dano aceito. O jogo decide se o alvo continua vivo e se está em partida. | Preservar esse caminho. A nova receita de recuperação não substitui veneno nem processa dano. |
| Custos, recarga, prática | AbilityBook.castTracked, proteção de borda, multiplicador de carga, ceil, cooldown e token de prática. DefeatMastery credita resultados úteis e derrotas. | Manter estas decisões no host. Um token criado após pagamento pode identificar uma conferência. Reservar antes da aplicação requer coordenação transacional com cancelamento da ação. Não há atomicidade automática entre os dois serviços. |
| Alcance e projétil | Game.aim verifica cone, distância e oclusão. projectileRuntime e contatos determinam o primeiro impacto. combatEffects executa comandos e publica eventos. | Associar ID estável de visita e marcador apenas após aprovação. Não usar som, VFX ou onCombatEffect como gatilho de cobrança. |
| Perfil e save | memoria.js usa checkpointStorage em modo legacy. Slots, nomes, proficiência e níveis continuam com as mesmas chaves. | Se aprovado, guardar estado de sessão em escopo separado. Reabrir só a revisão atual com autoridade reconstituída. Nenhuma escrita de migração durante leitura. |

## Primeiro adaptador opt-in

`games/divina-comedia/tests/attributes/shadow.js` recebe a mana inicial, o spec
pago que o host autorizou e deltas explícitos. Ele mantém uma cópia de conferência
isolada e não possui referência ao Game. A receita é do consumidor em
`tests/attributes/mana.json` dentro do jogo. No cenário de um disparo normal, o
ensaio captura o rank antes do comando, confirma o incremento em spells e só então
registra o custo na cópia. Uma segunda entrega do mesmo token é recusada. O
ensaio fornece o delta esperado do ramo normal a cada passo. Uma adoção futura
deve receber o delta do próprio ramo, incluindo exceções. A opção de desligar
o adaptador é simplesmente deixar de instanciá-lo.

Reprodução a partir da raiz com Node 24

```sh
node --import ./tools/test-physics.mjs --test games/divina-comedia/tests/attributes-parity.test.mjs
```

O teste executou o mesmo Game duas vezes com seed 234890 e RNG da engine,
um comando primary de Brasa normal, guarda 99 a 4 m à frente e 0,15 m lateral,
60 passos sem movimento de entrada. Sem alterar defaults. O observador de mira
encaminha os argumentos originais ao método real. Comparação por igualdade exata
de 61 amostras, mira, trajetória, contato, reação, posições de ambos, vida,
energia, mana, cooldown, prática e bytes das gravações produzidas por save()
com armazenamento em memória. Confirmados custo 12, alcance de seleção 38 m,
cone 0,135 rad com teste vertical, recarga 0,4 s e um impacto de 36. Não é uma
medida de alcance máximo balístico. Não extrapolar para carga, rituais, chefes,
drenos, morte, reabertura de campanha ou outras ações.

## Compatibilidade e provas

Em 27/12 a base inicial era 0b305924. A main avançou para 5b7058d5, incluindo
#207. A combinação local de árvores com as três primeiras camadas foi limpa.
Uma prova avulsa com a API pública da #208 em a2351efe, fora do build, ligou
o marcador test:actor:1:pay do compositor real à porta de consumo neutra.
Uma única operação no tick 20, saldo 70 → 50, sem repetição na mesma borda
ou no callback duplicado a 10/30/60/120 Hz. A suíte permanente continua
independente do compositor.

O relatório de CPU, limites e prova offline está em tools/attributes/README.md.
Para reproduzir a validação global use npm ci, npm test, npm run build e
CHROME_BIN apontando para o Chrome local com npm run e2e. O workflow de PR
atual executa engine, Divina e provas comuns no Windows. O caminho completo
com Titanic e Studio depende de workflow_dispatch com full_suite. Conferir o
resultado de cada SHA na PR, inclusive após trocar a base.
