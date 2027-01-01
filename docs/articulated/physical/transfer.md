# Das mãos aos pés no Aqueronte

Na [#567](https://github.com/pytsx/Travessia/pull/567), o guarda se levantou do chão e retomou a perseguição em uma tomada de desenvolvimento com a campanha completa. Foram 5,62 s entre a aquisição física e a devolução ao KCC, com assistência externa de postura e elevação igual a zero. O padrão continua selecionado. Há falhas de recuperação, interpenetração e generalização que impedem a promoção.

Veja a [versão anterior e a atual](subida.mp4) e compare o [padrão com a candidata](padrao.mp4). As duas gravações são do jogo e mostram a mesma candidata à direita.

[![Apoio, elevação e marcha na versão anterior e na atual](subida.jpg)](subida.mp4)

O [registro da prova](transfer.json) separa a tomada filmada, as nove visitas originais e as quatro novas entradas de verificação. A [auditoria anterior](README.md) documenta a autoridade, a calibração, o Studio e as pesquisas preservadas.

## Onde o movimento parava

A tentativa frontal da versão `64d7b1de` exigia uma inclinação da pelve abaixo de 1,31 rad para recolher as pernas. No passo 201 da visita `frente`, ainda havia 1,539 rad. Mãos e antebraços recebiam 338 N e os pés, 0 N. Com o alvo inicial de aproximadamente 1,72 rad nos joelhos, a sola permanecia longe do chão. A extensão esperava duas solas carregadas. Faltava uma etapa que levasse as pernas para baixo da pelve enquanto os braços ainda sustentavam o corpo.

A correção usa os motores, as juntas, os limites e os contatos do mesmo corpo. Em `rise-feedback.js`, a orientação do tronco seleciona a tentativa ventral. O apoio real nos braços, acima de 15% do peso, a baixa velocidade vertical e a flexão dos cotovelos permitem recolher as pernas. A flexão medida dos joelhos e uma reação nas pernas permitem girar a pelve. Um pé pode então receber peso antes do outro. O controlador corrige quadris, joelhos e tornozelos pelo deslocamento projetado do centro de massa. A extensão exige as duas solas, carga suficiente, reserva de atrito e alinhamento. O terreno informa a orientação final dos tornozelos.

As taxas limitam a variação dos comandos. O relógio sozinho não libera a próxima etapa. A oposição estática com pouca carga nas solas devolve o controle à tentativa diagonal existente. Ainda há falhas quando um único pé sustenta parte do peso e o corpo recai sobre o braço. O limite de segurança preexistente pode encerrar uma tentativa sem permitir a marcha.

## Mesma entrada e sequência observada

A seed de desenvolvimento foi `234903`, com 21 passos de preparação e o jogador 5,65 m ao lado do guarda. A preparação posiciona o jogador uma vez, antes do disparo. O guarda entra pela campanha. O observador ajusta a câmera, dispara uma Brasa de 12 de mana e pede corrida ao jogador nos passos 30 a 239. O ataque causa 36 de dano, reduz a vida de 90 para 54 e fornece 110,56 N·s ao corpo no passo 11. O guia causa outros 14 de dano no passo 52. Não há intervenção na posição ou na pose do guarda pelo ensaio.

| Configuração | Início da subida | Retorno KCC | Passos em marcha | Pico na subida | Pico integral |
| --- | ---: | ---: | ---: | ---: | ---: |
| Padrão com assistência | 161 | 410 | 531 | 3,650 mm | 3,650 mm |
| #567 anterior | 134 | — | 0 | 1,725 mm | 3,517 mm |
| Nova transferência com precisão anterior | 134 | 359 | 605 | 5,824 mm | 5,824 mm |
| Nova transferência com precisão localizada | 134 | 348 | 617 | 2,460 mm | 3,517 mm |

Os dois ramos da candidata filmados têm os mesmos estados e leituras de contato até o passo 133. A troca de estratégia motora permitiu a retomada mesmo antes da alteração do solver. O custo foi uma compressão excessiva sob o pé direito. Durante a transferência, o piloto pede erro linear permitido zero e frequência natural de contato até 240 Hz. O passo do mundo continua em 1/60 s. O ajuste requer frequência já configurada, uma única cadeia ativa e ausência de outros corpos rígidos no mundo. Os parâmetros voltam aos valores anteriores ao fim de cada passo, inclusive em caso de erro. O mundo compartilhado com outros corpos fica fora dessa intervenção.

| Passo | Observação da candidata no navegador |
| ---: | --- |
| 180 | As mãos recebem 532 N no total. As solas não têm carga. |
| 200 | As duas coxas recebem a carga, sem apoio das mãos. |
| 235 | O pé direito recebe 693 N. |
| 271 | As solas recebem juntas 792 N. O comando de extensão vem no passo seguinte. |
| 336–347 | Doze passos consecutivos estáveis, somente sobre as duas solas. |
| 348 | Uma consulta de adoção, zero deslocamentos pelo KCC e zero juntas remanescentes. |
| 349–1019 | A intenção do jogo produz 7,32 m em marcha, com até 231 passos consecutivos em movimento. |

As cargas são impulsos verticais do solver divididos por 1/60 s. A identificação de coxa ou canela não localiza o ponto anatômico exato do joelho. As 14 juntas permaneceram sob Rapier, sem movimento simultâneo do KCC. A assistência externa de postura na referência atingiu 246,38 N·m. A candidata registrou zero. Seu pico de demanda PD foi 161,5 N·m por junta. O solver não expõe o torque instantâneo efetivo.

A primeira referência de marcha do jogo retirava uma inclinação de dano num ancestral da malha. Isso deslocava a pelve em 87,055 mm depois de uma adoção já aceita. A candidata agora reexpressa a mesma pose mundial da pelve sob o ancestral atualizado, antes do IK. O desvio na troca ficou abaixo de 0,001 mm e de 0,00001 rad. A velocidade tangencial foi preservada. A correção não movimenta um corpo Rapier.

## Limites e contraprovas

- Nas nove visitas originais, o padrão retomou em 6/9, a candidata anterior em 0/9 e a atual em 1/9. Na frontal `234891`, a atual retomou no passo 406, com 559 passos de marcha e 1,670 mm na subida. O pico de 5,399 mm entre o pé esquerdo e o piso já ocorreu no passo 29. Resultado integral da candidata em 0/9. O limite permanece 4 mm.
- Em cópias descartáveis, antecipar a precisão ao prever compressão no impacto inicial reduziu o pico anterior à subida, mas mudou a queda. O pico integral subiu para 13,793 mm só com a mudança de tolerância e 23,047 mm com a frequência maior. Ambas foram descartadas.
- Quatro novas seeds com os mesmos 21 passos de preparação produziram uma retomada no padrão e zero na candidata. Nenhuma das duas versões passou integralmente. Na `410267`, a candidata ficou no pé direito com o braço direito no chão. Na `518843`, a interpenetração chegou a 38,86 mm. As visitas secas isoladas do navegador em `234891` e `234898` tampouco retomaram em 1.000 passos, com 6,258 e 5,521 mm.
- No Studio, 45 das 60 entradas adquiriram a cadeia. Houve quatro retornos da candidata antes da queda e nenhum do chão. Os degraus ficaram em 0/8. O pico integral passou de 36,716 para 33,765 mm. A carga na cabeça passou de 30 episódios e 8.939 passos para 31 episódios e 8.208 passos. A candidata retomou em 1/6 nos terrenos irregulares reservados.
- A execução WebGL em Chromium com SwiftShader gerou 174 quadros a 20 imagens por segundo. A simulação gravou 1.020 passos. Em execuções separadas, o Cast real recebeu 510, 1.020 e 2.448 apresentações virtuais a 30, 60 e 144 Hz. As trajetórias físicas registradas coincidiram durante a posse e os desvios máximos de posição do ator e do centro após a adoção foram zero. Não houve medição de taxa gráfica sustentada em GPU Intel Arc.
- Os tempos do navegador no registro são observações de uma máquina compartilhada, com gravação e outros testes concorrentes. A mediana e o p95 da candidata foram 3,9 e 33,1 ms, contra 2,1 e 6,5 ms na anterior. A duração dos episódios físicos difere. O resultado de renderização continua em aberto. A naturalidade da transição, da espada e da marcha ainda exige revisão visual.
- Em quatro execuções sequenciais da campanha sem renderização na ordem padrão, candidata, candidata, padrão, medi o custo `stepMs` do piloto na janela comum dos passos 11 a 347. As 674 amostras por configuração deram mediana e p95 de 1,526 e 12,161 ms no padrão e de 1,593 e 12,727 ms na candidata. Essa amostra não demonstra ganho de desempenho.

## Verificação de integração

O relatório das 46 tomadas aprovadas coincidiu byte a byte com o original. A suíte passou em 2.849 testes ao longo da rodada. Na versão final, a bateria focal passou em 20 testes, incluindo perseguição com Brasa, apoio e continuidade. A aplicação local das mudanças de motor sobre a árvore da main `202a8bdc` passou em 40 testes de integração. A alteração compartilhada de FI em `rigid-bodies.js` se restringe à integração de contatos. A correção de CO na adoção está em `articulation/controller.js`. O piloto, o Studio e as ferramentas de aprendizado continuam com os mesmos contratos.

## Reprodução

Use o ambiente da [auditoria](README.md). Compile também o teste da versão anterior `64d7b1de` em outra árvore com o mesmo lockfile e aponte `OLD_BUILD` para seu `dist/test-index.html`. O adaptador de captura é sempre o desta revisão. `CHROME_BIN` identifica o Chromium local.

```sh
node --import ./tools/test-physics.mjs --test tests/body-press-game.test.mjs
node tools/build.mjs --test divina-comedia
for side in A B
do
  active=0
  if [ "$side" = B ]; then active=1; fi
  ACTIVE=$active OUT=dist/checked/game/$side node tools/physical/game.mjs
  ACTIVE=$active OUT=dist/checked/game/$side node tools/physical/game.mjs campaign
  ACTIVE=$active OUT=dist/checked/fresh/$side node tools/physical/game.mjs field-410267 field-518843 field-632149 field-785071
done
export CASE=campaign EVERY=3 FILM=522 TICKS=1020
PRIOR=1 PAIR=A BUILD="$OLD_BUILD" OUT=dist/take node tools/physical/browser.mjs
PAIR=B OUT=dist/take node tools/physical/browser.mjs
PAIR=A OUT=dist/take/production node tools/physical/browser.mjs
for hz in 30 60 144
do
  PAIR=B OUT=dist/take/hz$hz EVERY=30 FILM=0 PRESENT=$hz node tools/physical/browser.mjs
done
export OUT=dist/take/campaign
node tools/physical/film.mjs dist/take/subida.mp4
REFERENCE=dist/take/production/campaign/A node tools/physical/film.mjs dist/take/padrao.mp4
node tools/physical/transfer-evidence.mjs dist/take/subida.mp4 dist/checked/game/A/campaign.json.gz dist/take/subida.html dist/take/padrao.mp4
```

A ablação usa o mesmo código de motores com a integração de contato de `d12bc796`. Execute `tools/physical/game.mjs campaign frente` com `ACTIVE=1` em uma cópia isolada e o adaptador desta revisão. O arquivo de resultados inclui somente as séries finais e a referência anterior filmada. A distribuição das provas inclui as trilhas de ablação em separado.
