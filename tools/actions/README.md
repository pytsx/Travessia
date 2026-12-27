# Ensaio offline de ações

Na raiz da Travessia com Node 24, execute

```sh
npm ci
node --test tests/action-*.test.mjs
node tools/actions/build.mjs
CHROME_BIN=/caminho/para/chrome node tools/actions/check.mjs --record
ffmpeg -framerate 20 -i dist/action-frames/%04d.png -an -c:v libx264 -pix_fmt yuv420p -movflags +faststart dist/Travessia-Acoes.mp4
node --expose-gc tools/actions/bench.mjs
```

Abra dist/Travessia-Acoes.html diretamente. Selecione uma ação. O painel esquerdo
mantém uma referência. O direito começa com menor intensidade. Edite fases e
parâmetros do JSON de B, aplique, exporte e reabra. Promova B a referência para
fixar uma comparação. A lista de trilhas informa a capacidade, o início em ticks
e dependências. Aponte para a faixa para ver sua especificação. Eventos e recursos
mostra os dois históricos. A prévia não recebe um host físico nem emite áudio.
Reabrir ou buscar no tempo sempre reconstrói uma prévia.

Selecione **Física autorizada** e pressione **Executar**. Cada lado recebe um mundo
descartável com a mesma configuração e uma reserva de ator do mesmo perfil. Ambos
avançam em um createWorld. Os efeitos permitidos dependem do cenário selecionado,
independentemente de qual receita foi importada. Pausa preserva o tick. A perda de
foco interrompe uma reprodução em andamento. Para conferir quadro a quadro,
use +3 ticks. O vídeo silencioso registra esse avanço, três passos de 1/60 por
quadro de saída, sem usar o tempo de captura para inferir desempenho.

| Receita | Pedido e decisão |
|---|---|
| hold | Preparação, carga com câmera, gesto, rosto, VFX e áudio. emit no tick 51. |
| tap | Mesma porta no tick zero. Um disparo por acionamento. |
| push | O corpo alcança a caixa. O pedido no tick 28 deve passar por resolve, request e commit de worldInteractions. Só o commit autoriza rigidWorld.impulse. |
| welcome | Aceno, cumprimento sequencial, segunda mão, sorriso e som curto. Nenhuma porta física. |

O projétil usa projectileRuntime e alvo com volume de contato. O cenário neutro
só aceita uma emissão. A origem é do host e a ponta da mão é visual. A caixa
repousa no Rapier. A pose pode indicar menor alcance visual quando se reduz a
intensidade. Essa variação não desloca o colisor. Compare Livre, Negado, Parede
e Fora de alcance em Empurrar. Parede é um sólido consultado por clearSegment.
Nenhum cenário concede progressão. O exemplo não importa código de jogos nem do
Studio. Consulte [o contrato](../../engine/ACTION-COMPOSITION.md).

O benchmark separa compilação pura e tick de prévia com rigs nativos, gestos,
rosto, câmera, VFX e ActorPool. Um processo Node, 20 compilações de aquecimento e
80 medidas por lote. Um lote de 72 ticks de aquecimento e quatro lotes de 72
amostras com update de VFX compartilhado, divididas pelo número de instâncias.
P50/p95 de tempo decorrido em CPU com performance.now, sensíveis a GC e
escalonamento. heapUsed após GC em KiB inclui referências locais, JIT e caches.
Sem extrapolação para FPS. O relatório de navegador mede draws por vista,
partículas e áudio reais das duas vistas. Cotas por vista de 3 efeitos, 96
partículas, 192 segmentos, 8 esferas e uma reserva de rig. As duas vistas
compartilham seis vozes. O som é ruído local filtrado em três envelopes originais.
As licenças do rig, das animações e das dependências estão incorporadas ao HTML.
