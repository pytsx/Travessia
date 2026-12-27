# Contato e efeitos de simulação

`defineGame` valida o registro `combat` de cada aplicação; o executor
`combatEffects` usa somente os comandos finitos e as portas fornecidas
pelo host. O relógio é de simulação, o ID de ação é local à instância
e uma ação aceita no máximo um contato por objeto dentro da janela.
Nenhum campo arbitrário ou regra de jogo entra no motor.

Cada contato aceito (após validar comandos, janela e resistência de
alvo) tem um envelope imutável: `{type:'contact', action, actionId,
target, source, time}`. As referências a atores são vivas, não snapshots
ou dados serializáveis; o envelope não deve ser retido após a visita.
As portas de dano e de impulso físico recebem o mesmo envelope que os
eventos de comando (`effect` ou `resisted`). O callback opcional
`onContact(contact, context)` ocorre uma vez após os comandos;
um contato geométrico pode existir mesmo se a mutação física for
recusada. Uma janela encerrada, alvo repetido ou bloqueio geral não
publica um contato. A apresentação nunca aplica novamente o efeito.

O comando `physical-impulse` possui componentes horizontais finitos,
com sinal, e limite declarativo de magnitude. Exige a porta
`physicalImpulse(target, x, z, context, contact)`. A porta retorna
`true` somente se o solver nativo aceitou o impulso. Os campos de
status/recurso/dano/cura não são exigidos de uma aplicação que não os usa.
A operação é distinta de `impulse` (deslocamento cinemático durante um
intervalo) e de `impact` (resposta configurada a dano real).
A engine não calcula massa, velocidade ou posição de um corpo dinâmico
por sua conta. O host Rapier continua integrando os corpos.

**Divina:** o dano via registro, incluindo o golpe no intervalo de corte
e o projétil, transmite o envelope à emissão de partículas de contato
já existente e à origem do som de impacto. O contrato semântico de áudio mantém ID/emissor/tempo e posição copiada imutável, sem serializar a referência viva ao ator. A mesma posição do alvo e os mesmos efeitos/ordem são
preservados. Não há duplicação de autorização nem dano. Chamadas legadas
diretas mantêm a apresentação original.

**Studio:** cada disparo real no laboratório cria uma ação com janela
de vida do projétil e chama o mesmo executor ao atingir o primeiro alvo,
bloco ou terreno. O impacto visual e contador usam o envelope recebido;
a porta física aplica exatamente o antigo impulso horizontal
`vx * 0.12, vz * 0.12` no corpo dinâmico Rapier, limitado pela velocidade
máxima do controle do laboratório (250 m/s). Impactos em superfícies
fixas são registrados, sem inventar HP ou mover o corpo estático.
O documento editável não recebe estado de simulação.

**Limites desta fatia (#98):** não troca o alcance/cone autoral da espada
por colisão literal de malha; não generaliza a travessia dos projéteis,
oclusão, reflexão, volumes, animação ou outros eventos sonoros nesta revisão. Esses
consumidores dependem de #143 e etapas seguintes. O evento de contato
não é um barramento adicional nem um relógio de VFX.

A reprodução determinística usa `node --import ./tools/test-physics.mjs tools/verify-combat-contact.mjs` em cada revisão (mesma seed, partição de 60 Hz e RNG fixado apenas no CLI). Compara o estado autoritativo, poses Rapier, eventos de efeitos e dados de partículas/som. O envelope novo não substitui esses dados.
