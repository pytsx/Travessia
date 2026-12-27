# Investigação causal de hitches no renderizador da Travessia

Base: main 3b91cd9ebb24b0c85baf338746385f5006e1f13d, renderer WebGL2, Three r186. Este checkpoint melhora a atribuição de diagnóstico; não desliga nem reduz efeitos, qualidade, resolução, animação ou física. A experiência original do usuário não foi reproduzida neste hardware; nenhuma correção de FPS é alegada.

## Sintoma e hipóteses

O diagnóstico anterior agregava várias etapas de preparação/renderização sob
uma única etiqueta. Uma etiqueta predominante em intervalos lentos não prova
causalidade; é necessário separar chamadas, medir denominadores por configuração
e reproduzir o mecanismo num cenário controlado. Nenhum relatório de sessão do
usuário, estatística derivada dele, ou dado do dispositivo é publicado aqui.

| Hipótese | Evidência a favor | Evidência contrária / teste falsificável | Classificação |
|---|---|---|---|
| CPU atualização de árvore lenta | rótulo “matrizes” agrega preparações; cena possui rigs/instâncias | O rótulo antigo incluía operações GL anteriores; medir exclusivamente camera/scene.updateMatrixWorld com desenho idêntico. O cenário de prova deve manter a mesma configuração e distinguir a árvore. | Inconclusivo quanto ao defeito original |
| Atribuição imprecisa | desde marca preparação visual até primeira marca matrizes havia profiler.begin, adaptive resize, óptica, PostProcess.resize, gl.setRenderTarget(world), câmera e árvore | Injetar demora exclusivamente na vinculação de FBO, depois exclusivamente na árvore, mantendo os desenhos reais. Retirar demora e medir retorno. | Confirmado pelo código; prova browser separada |
| HDR sobrecarrega GPU/driver | pipeline HDR possui sete passes e alvos próprios | resolução/configuração/route diferentes; sem tempos GPU e sem todos frames por perfil. Variar só HDR com output/resolução fixa no mesmo hardware, depois restaurar; identificar GL bind vs draw, não retirar qualidade como solução. | Inconclusivo |
| Redimensionamento/recompilação em excesso | HDR alvo realocado quando scale/resolução muda; shaders podem surgir na primeira utilização | A ausência de evento de escala não prova que um alvo não foi recriado; count não indica recompile. Medir mudança de dimensão real por alvo e delta de programas, tempo de preparação/bind. | Parcial como hipótese, não demonstrada |
| Long task/GC, OS/driver scheduling, fila GPU | intervalos sem atribuição; tempos CPU incluem espera | sem fonte de tempo GPU/long tasks no relatório anterior; medir sem readback síncrona adicional, distinguir capacidade ausente. Long task não identifica GC. | Inconclusivo |
| Spawn, chuva, transição de regiões | chuva, NPCs e preparação de ponte podem variar carga | Fixar clima, seed, câmera, posição, conteúdo; variar uma fonte de carga por vez. | Inconclusivo |

## Alteração mínima de diagnóstico

- Display: fronteiras de consulta GPU anterior/final, resolução, resolução de óptica. Registrar qualidade, dimensões de saída e internas, escala, backend, ópticas efetivamente habilitadas, número e delta de programas, geometrias/texturas (contadores públicos Three, não bytes GPU).
- PostProcess: distinguir tempo CPU de redimensionar, preparar frame, vincular alvo mundial, desenho mundo/mãos, preparação/vinculação dos alvos de cada passe, oclusão, exposição/foco, destaques, bloom, temporal, óptica/tonemap e restauração. Registrar contagem de alvos com dimensão realmente alterada e passes efetivamente desenhados. Passes e shaders originais intactos.
- renderWorld: marcar entrada, atualização da câmera e árvore separadamente. Não alterar ordenação de luz, sombras, reflexão, seleção e desenho, nem cache de matriz.
- Monitor desativado: marcação existente retorna imediatamente; metadados condicionados ao active. Sem getError/readPixels/finish/timer query/heap adicionais em produção. “CPU” representa tempo decorrido dentro da chamada, não atividade exclusiva CPU; driver/OS/GC podem ocorrer durante o intervalo. Delta de programas é indício de criação/descarte de programas, não duração de compilação nem detector universal de recompile.

## Reprodução nativa e controle
`tools/stall-attribution-browser.mjs` recebe HTMLs de teste da revisão base e da candidata (produzir `node tools/build.mjs --test divina-comedia` em cada revisão). CHROME_BIN deve apontar ao Chromium. O fixture executa Selva Escura nativa offline, seed234890, q1, HDR fixo, 860×520, câmera e estado/relógio/meteorologia fixos, sem simulação nova durante a medição estática. Não é benchmark de gameplay nem GPU física do usuário. Renderiza de fato shadow/reflection/rig/HDR, mede CPU elapsed e intervalos rAF reais. F8 reinicia monitor; F9 lê o relatório real. Cada fase tem 6 intervalos medidos, quadro adicional captura PNG fora das amostras. Controle positivo adiciona 45ms test-only numa única chamada válida (FBO ou árvore), conta a execução em todos os 6 frames; controle negativo sem delay, restauração sem delay. Não alterar relógio, timeout, shader ou qualidade para obter um resultado.

### Resultados da prova real (6 intervalos por fase)

| Revisão/fase | Matriz árvore média ms | Bind FBO mundo média ms | Frame médio ms | Frame p95/p99 ms | Draw CPU p95/p99 ms |
|---|---:|---:|---:|---:|---:|
| Original, normal | 1.267 | incluído em matriz | 19.43 | 33.20 | 18.40 |
| Original, atraso FBO | 48.383 | incluído em matriz | 102.78 | 200.00 | 100.80 |
| Original, atraso árvore | 47.483 | incluído em matriz | 83.33 | 100.10 | 74.80 |
| Original, restaurado | 0.617 | incluído em matriz | 22.23 | 33.30 | 27.50 |
| Instrumentado, normal | 2.117 | 0.033 | 83.33 | 216.70 | 29.70 |
| Instrumentado, atraso FBO | 1.083 | 45.033 | 83.33 | 116.70 | 60.60 |
| Instrumentado, atraso árvore | 45.783 | 0.017 | 72.22 | 83.40 | 54.40 |
| Instrumentado, restaurado | 0.717 | 0.000 | 27.78 | 66.70 | 17.00 |

**Confirmado**: ambos atrasos controlados eram diagnosticados como “matrizes” na revisão original; o instrumento novo localiza o atraso exclusivamente no ponto realmente injetado e retira a espera nos controles restaurados. Mesma seed, câmera, relógio 0, p/HP/mana, posição/HP dos quatro NPCs, clima, q1, dimensões output/internas exatos em todas as 8 fases. Todas as 8 imagens PNG nativas idênticas byte a byte (SHA-256 a9e6d703fed4257853ac668aab4b7a2519ec0488287906c8388db341ab278abe), zero mudança RGB, GL error 0, 7 passes HDR no candidato. Esta é uma prova de atribuição e paridade da imagem estática, não uma medição causal de FPS: os intervalos rAF no segundo page variaram por scheduling/browser/software, as amostras são pequenas; comparação total de performance inconclusiva. Com 6 intervalos, p95 e p99 equivalem ao máximo.

Microbenchmark separado do recorder em Node: 20.000 frames sintéticos ×7 pares, 30 marks adicionais por frame, mediana original 0.000413 ms/frame contra 0.003298 ms/frame instrumentado (+0.002885ms/frame). Somente custo JS de mark, não GPU, nem prova da sobrecarga total do jogo. O controle não informa a causa física de hitches em outros dispositivos.

### Próximo experimento real
1. Com o diagnóstico atualizado, repetir a mesma rota e fixar quality, output e internal resolution; comparar HDR ligado/desligado **sem reduzir resolução**, depois restaurar HDR. Não inferir taxa a partir apenas dos frames lentos.
2. Isolar a variável responsável pelo bucket novo: se GL bind/resize, correlacionar alocação de alvos/recursos/programas e tempos GPU assíncronos quando disponíveis; se árvore, perfilar CPU/traverse e contar objetos/rigs/static updates; se off-callback, examinar long tasks/scheduling/filas do compositor. Se cena, distinguir sombra/reflexo/principal/passes; mesma rota e sem trocar qualidade.
3. Variar chuva e NPCs individualmente, e preparar/atravessar a ponte no mesmo dispositivo. Se hitches não reaparecerem no mesmo cenário, declarar inconclusivo, jamais reduzir qualidade para aparentar correção. Só alterar o mecanismo quando efeito reproduzível e reversible, repetir controle positivo/negativo/restaurado, comparar imagem/estado real e custo total.

Fonte instrumentada local 06c7cbcc6fd123c46b816066191256774e4c3fa0; integração do report/schema e novos testes completos pertence à frente de diagnóstico compartilhada.
