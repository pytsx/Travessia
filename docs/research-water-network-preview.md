# Veredas — rede de bacias finitas, prévia independente

A prévia anterior provava a conservação em uma bacia de coordenadas e seed
predefinidas. Esta versão liga uma rede de domínios ao terreno nativo. É
isolada, com slot `research:water-network:v1:`, build
`node tools/build.mjs veredas --water-network-preview`. O jogo normal
e as duas prévias antigas preservam seus próprios saves e contratos.

## Domínio físico e autoridade

Clique em uma depressão real escavada ou um canteiro seco com a ação
Depositar água. Se não houver domínio já associado, a engine levanta
triângulos da malha **real residente** em quadrados alinhados a 0,75 m,
testando lados 3, 4,5, 6, 9 e 12 m. Seleciona o menor domínio viável.
A borda abaixo do menor ponto nativo menos 1 cm limita a água livre.
O domínio não pode sobrepor o rio de referência (incluindo sua margem
conservadora de cheia), outro domínio, malha grosseira ou região ausente.
O depósito é recusado quando não há depressão abaixo da borda;
irrigação direta em solo real admite domínio sem água superficial.

A água finita de dois domínios não é conectada subitamente por proximidade:
são bacias fechadas, disjuntas, com troca apenas por recipiente medido.
Um domínio tem identidade de centro/raio quantizados, geometria
versionada, recibos de fronteira, estado de superfície, solo e saídas.
O rio existente é fronteira externa validada pela autoridade nativa,
não se torna reserva finita. Clima e chuva normalizados continuam fora
da medida de litros.

## Contrato v4

O solver genérico mantém a versão 3 do modo anterior. O modo v4
`boundaryEnabled:true, soilEnabled:true, cargoCapacityM3:0` não possui
fonte ou recipiente local: registra entrada de depósito/irrigação e
saída de captação por recibo. Uma transação local só pode existir
pareada com o mesmo recibo do único livro global:

```
entrada externa medida = recipiente global
                        + soma de água livre e retida
                        + soma das evaporações, drenagens, absorções
entrada local - saída local = água/sumidouros de uma bacia
```

Uma captação no rio adiciona só a capacidade livre de até 1 L, uma
captação de bacia transfere água livre à custódia global e o depósito
transfere dela à bacia escolhida. A operação é atômica com o save
nativo. O livro global valida sequência, origem, identidade, revisão,
tick, receptores, correspondência exata e soma. Não há entrada de água
invisível em cada nova bacia. Se falhar a gravação, a transferência,
a criação de domínio e o saldo revertem; se mudar a geometria local,
a autoridade de edição revalida o domínio e não perde água.

## Limites deliberados

Até 12 domínios, 1024 operações medidas e até dois serviços de bacia
por tick fixo em rodízio entre os domínios devidos a cada 6 ticks.
Essa fila é o relógio físico conservativo, não um segundo agendador
ambiental aleatório; o scheduler existente continua responsável pelos
demais processos lentos do host. Ao descarregar a geometria, o domínio pausa
e o ledger mantém exatamente o volume e libera triângulos/solver da região descarregada. O mundo não inventa vazão,
evaporação nem absorção nos períodos sem triângulos; retorna com
a malha certificada. O cultivo lê a fração finita de água retida e a
umidade-base normalizada sem duplicar água. Nem a IA nem o KCC entram
no agendador. Sem união automática de bacias sobrepostas, aquífero 3D,
simulação de todo rio ou mundo aberto de água. Edição de mapa/importação
ainda não admitida nesta pesquisa. A prova CPU usa duas seeds e duas
regiões realmente distantes, não um caso único de laboratório.

## Verificação

`node --import ./tools/test-physics.mjs --test tests/surface-basin*.test.mjs games/veredas/tests/conserved-*.test.mjs`
cobre versões anteriores, conservação local/global, solo, transferências,
residência, identidade/rollback e saves. A prova jogável usa
`node tools/build.mjs veredas --water-network-preview --test` e
`node games/veredas/tests/conserved-water-network-browser.mjs`,
com o mesmo motor de input, ferramentas e terreno do jogo, probes somente
de leitura e captação/depósito por clique real. `VEREDAS_RECORD=1` opcional.
