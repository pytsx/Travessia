# Varredura literal de ferramenta (piloto de #98)

Capacidade opcional, não substitui o alcance autoral de nenhum jogo.
`beginToolSweep({window:[início,fim],radius},start,initialPose)` recebe
do host relógio de simulação, poses reais `{base,tip}` em coordenadas
mundiais e janela de marcador. A cada amostra, recorta o intervalo
à janela, varre esferas nativas ao longo do eixo da ferramenta, deduplica
IDs de alvo e encerra em primeira obstrução; no empate, parede ganha.
O ponto exposto é o centro da esfera no TOI, explicitamente
`pointKind:'sweep-center'`, não um ponto de malha inventado.
A aproximação é discreta ao longo do eixo e linear entre poses de ticks:
não é colisão contínua da malha giratória. Raio 1–50cm, até 128
subdivisões; exceder orçamento falha antes de consultar.

A consulta não avança relógio, animação, física, vida ou efeitos.
`rigidWorld.toolQuery(ids)` usa `World.castShape` no mesmo mundo
Rapier após pelo menos um passo real (broadphase nativo já atualizado);
não dispara passo oculto. Consulta alvo e bloqueio separadamente para
garantir precedência. Sensores e corpos não-sólidos não bloqueiam.
`characterWorld.toolOcclusion` usa a mesma cena de terreno/colisores
existentes. A consulta de cilindros para atores lógicos usa
`Shape.castShape`, não outro mundo de simulação. Host decide quais
IDs são alvos; o evento é diagnóstico até que o host aceite uma ação.

## Studio: ferramenta neutra
Crie um alvo/esfera e bloco, execute um passo real e pause. Selecione o
objeto que será o alvo, e no comando informe:
`probe X Y Z X Y Z [altura] [raio]` (base inicial e final da ferramenta
vertical de diagnóstico, altura padrão 0,8m e raio 0,05m).
O status mostra primeiro contato/obstrução e fração do percurso.
Sem dano, impulso, contagem de disparos ou gravação do documento. Se a
cena ainda não avançou, o comando pede um passo real; se alvo não for
sólido, não fabrica colisão.

## Divina: decisão de alcance, não migração silenciosa
A prova `games/divina-comedia/tests/blade-world-rig.test.mjs` usa
o rig original montado em coordenadas mundiais, 24 amostras da mesma
animação e janela ativa de corte existente. O alcance radial medido
da ponta é 1,493m e altura ativa 2,042–2,221m, enquanto o envelope de
gameplay autoral é 2,85m (mais raio do alvo). Consultas nativas
independentes confirmam contato com alvo em pé, não com baixo e distante.
Extrapolar somente a lâmina no eixo atual, hilt fixo, exige fator
2,687× para atingir 2,85m; e a altura da ponta passa a 2,745–3,315m,
ainda sem contato baixo/distante. Uma configuração sintética ilustrativa
de 3× o comprimento e pitch descendente −30° alcança 3,043m e os quatro
alvos de teste (inclusive centro no limite autoral 3,27m). Não é
animação recomendada ou prova de equivalência em todos os golpes:
serve para mostrar a diferença anatômica/visual. Uma espada 3× maior
ou mudança no gesto/estocada/corpo são alterações deliberadas de arte
e equilíbrio, não correção invisível.

Opções de produto: manter o atual volume autoral explícito com visual
adequado, adotar contato literal e rebalancear alcance, ou redesenhar
animação/projeção visual com aprovação do usuário. Este piloto conserva
100% da regra, janela, dano e alcance atuais. A ligação a efeito
autoritativo/contrato de contato permanece etapa posterior aprovada
(e não está implícita no diagnóstico).
