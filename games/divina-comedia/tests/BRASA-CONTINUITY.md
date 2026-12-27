# Brasa — uma identidade da formação até o projétil aceito

A apresentação de voo aprovada no #243 permanece no mesmo pool público
`compileVfx`/`createVfx`. A mesma receita declarativa combina núcleo, coração
e brasas comuns, preparação C (manto e filamentos de convergência nas palmas)
e voo C. Os canais `flight`, `projection`, `headScale`, `whiteScale` e
`cinderScale` mudam valores live do mesmo handle; não encerrar a formação e
reproduzir outro efeito. O grafo tem 16 layers, não um segundo renderer.

O `Loadout.hold` do Game automaticamente gasta a ação ao completar 0,85 s,
reinicia charge e marca spent; input solto antes do limiar cancela. A receita
finita cobre preparação + 3,5 s de vida de projétil real + margem de clock.
Não há relógio de combate adicional e nenhum novo efeito no Game. Só um
projétil paid heavy novo, com token real e idade desde o último sample,
pode adotar a formação; tap, ritual sem projétil, rank grant e cancelamento
não adotam um handle anterior. A fase de apresentação interpola o foco
entre as palmas para a trajetória existente nos primeiros 0,15 s; depois
exatamente o tamanho/trajetória aprovados. Fading charge filaments continuam
presos às palmas atuais. O efeito de impacto/ruptura ainda não é migrado
neste recorte. Vinheta `previewHands` de Brasa usa o mesmo grafo em overlay separado, pré-alocado e amostrado somente pelo `sourceTime` da cerimônia. Nunca entrega projétil, reinicia/dá ganho ao Game ou avança o handle live; os sete outros dons preservam o desenho anterior.

A posição visível usa os sockets do rig já posado e a câmera existente. Na
primeira pessoa, o foco e os dois pontos físicos são projetados da câmera
viewmodel para a câmera world; uma referência lateral de 1 cm determina a
escala óptica. Não move personagem, câmera ou ponto físico de lançamento.
O efeito do meio das palmas não duplica o batch histórico quando aceito;
se a capacidade for recusada, não há segunda reserva em cada quadro.

Lifecycle: mesmo pool limitado #243 (16 handles, qualidade 192/384/768
partículas e 512/1024/1536 segmentos), sem nova luz, release/cancel/rebase/
reset/dispose, identidade de projétil real, zero execução de dano/replay. O
historicalFlight confiável é apenas da oficina antiga A, não um modo público.

Prova focada em `brasa-flight.test.mjs`: 8 testes, incluindo Game real por
input secundário até auto-release, cancelamento antes do limiar sem gasto,
V entre os dois rigs, idade contínua, um handle, ausência de segmento
legado nos quadros de carga, duas terminais independentes, saturação e rebase.
`tools/brasa-continuity-browser.mjs` compara dois HTML nativos offline,
mouse real, visão/terreno/chapter seed idênticos, V antes e durante a emissão;
verifica foco projetado entre palmas (NDC), identidade, time, save e gameplay.

## Prova nativa 70 quadros (20 fps)

Selva seed 234890, posição seca −19,6 / 8,8, onça real a 16 m (HP56).
Dois HTML nativos, entrada real do mouse, V real no quadro 34 durante a
carga e no 42 durante o voo aceito, sem alterar alvo/vida/regras. Toque usa
36 de dano, pesado 59,4; mana 100→89,44, dois casts aceitos. Todo estado
Game/camera/save em 70/70 amostras idêntico. A formação ocupa 16 amostras
com ID2, ambas as câmeras; foco no segmento das palmas projetadas com erro
máximo 3,83e−15 NDC. O mesmo ID2 começa o voo no 41, avança sem reiniciar
idade e termina ao contato no 57. A interpolação live progride 0,034 / 0,417 /
0,874 / 1 nos quadros 41–44. Pico 70 partículas, 347 segmentos e 2 efeitos
simultâneos (outro disparo normal), zero drops, GL/JS/HTTP. A antiga
explosão circular de soltura/impacto aparece igualmente nos dois HTMLs e
não integra a formação/voo novo: permanece no escopo seguinte. O vídeo
comparativo usa 26 quadros nativos, desacelerados 3×, sem áudio.

O gate completo inicialmente revelou que o teste de vinheta exigia que
formação live e preview usassem o mesmo renderer. Em vez de retirar essa
asserção, a vinheta Brasa foi ligada ao **mesmo grafo** numa instância overlay
isolada. O teste compara todas as 12 componentes Float32 de cada segmento
real submetido e o foco/escala exatos em sockets/câmera iguais; ambos batches
legados permanecem vazios. Os outros sete dons conservam suas comparações
originais, e o relógio de cerimônia continua sem projétil/área. A prova nativa
70 acima precedeu esta integração isolada da vinheta; a trajetória/carga
do jogo não foi reescrita. O CI nativo da vinheta continua gate obrigatório.
