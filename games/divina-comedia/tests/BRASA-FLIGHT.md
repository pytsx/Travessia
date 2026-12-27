# Brasa — voo declarativo no jogo

Recorte aprovado: a apresentação do projétil **já aceito** de Brasa do jogador
usa exclusivamente a receita C da oficina VFX. Não muda a carga, o gesto de
mão, os efeitos originais de impacto, o projétil físico, dano, custo, cooldown,
colisão, proficiência ou save. Projéteis de outras magias e inimigos permanecem
na apresentação anterior. O laboratório A conserva a referência histórica
por um argumento de código confiável, exclusivamente no seu próprio host;
não há seleção de apresentação legada por URL ou configuração do jogo.

A receita do jogo em `src/vfx/brasa-flight.json` provém da atual receita C
`family('fire',true).recipes.flight` da oficina. As únicas adaptações são:
duração suficiente para os 3,5 s do projétil real, canal ganho de emissão
já usado pelo jogo e ausência de uma segunda luz (a luz mundial única já
escolhe o projétil/impacto mais próximo). O runtime público `compileVfx` /
`createVfx` resolve os efeitos; nenhuma outra física ou draw pipeline.

Por identidade de projétil, um único handle. Começo/fim são fatos do host.
Os endpoints preservam a projeção do socket e o alcance de rastro existentes
(0,075 s / 0,15 s), depois a posição física real. A troca V entre câmeras
não reinicia o handle. Retirada no mesmo tick de vários projéteis cancela
cada handle, sem reapresentar a emissão antiga. Rebase desloca âncoras e
histórico uma vez. O pool segue o batch de efeitos real durante a transição
de região; reset/descarte encerram a vida útil.

Capacidade 16 voos (o cooldown mínimo existente é 0,31 s, vida 3,5 s, até
12 disparos normais simultâneos, além das liberações especiais); 192/384/768
partículas e 512/1024/1536 segmentos por qualidade. Saturação recusa somente
a apresentação adicional do voo, contabiliza a recusa uma vez e não interfere
no projétil físico. Não há uma trajetória adicional de fallback. A atualização
em repouso sem voos não chama o pool. Os diagnósticos somam segmentos e quedas
dos dois lotes de apresentação, enquanto a inspeção separada distingue o VFX
novo; não interpretar segmentos como número de partículas físicas ou VRAM.

## Provas

```sh
node --import ./tools/test-physics.mjs --test games/divina-comedia/tests/brasa-flight.test.mjs
# Construir a revisão anterior agregada #240, com --test --voice-fixture
# e copiar seu dist/test-index.html para dist/stock-flight.html. Construir
# então a revisão candidata com os mesmos comandos.
CHROME_BIN=/path/to/chrome node tools/brasa-flight-browser.mjs
```

Testes focados exercitam a API da engine, o renderer real `magicEffects`
(0 cápsulas legadas para o voo próprio; outras famílias permanecem),
duas identidades simultâneas, saturação, pausa, rebase, dois términos no mesmo
tick, repetição sem replay, liberação de recursos e trajetória/custo/dano do
Game nativo em teste determinístico. A prova Chromium usa o jogo completo,
Selva seed 234890, entrada real de mouse (toque/carga) e V, sem query de modo.
Comparação de todas as 70 amostras de jogo e save **exatos**; posição de
câmera exata, tolerância de rotação 1e-12 exclusivamente para arredondamento
IEEE754 (erro medido 3,47e-18 na primeira captura). A onça real (56 HP)
recebeu o dano normal 36 e carregado 59,4 conforme as regras existentes.
Pico 47 partículas / 131 segmentos, sem descarte. O vídeo é apenas o voo
normal, desacelerado para inspeção; a carga/impacto permanecem visualmente
iguais e não alegamos demonstração visual do voo pesado nessa primeira captura.
