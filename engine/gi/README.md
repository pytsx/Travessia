# Sondas locais no WebGL 2

O modo padrão continua sem sondas. Abra o HTML offline com `?gi=1` ou acrescente `&gi=1` se a URL já tiver parâmetros. O Three.js está fixado em 0.186.0. O pacote inclui o [LightProbeGridWebGL oficial](https://github.com/mrdoob/three.js/blob/r186/examples/jsm/lighting/LightProbeGridWebGL.js). Nenhuma captura exige rede.

## Comparação controlada

| A · r180 | B · r186 | C · r186 com sondas |
| --- | --- | --- |
| ![Controle original](A.png) | ![Controle atualizado](B.png) | ![Sondas locais](C.png) |

Câmera fixa, 320 × 180, mesma luz, geometria, exposição e resolução. A esfera neutra recebe luz indireta e fica fora da captura. A posição à esquerda mostra a contribuição da parede vermelha na sombra. O teste também move a esfera para o outro lado da divisória sem refazer a grade. Em duas janelas de 24 × 24 pixels, a diferença C menos B favoreceu vermelho sobre azul em 11,63 níveis à esquerda e azul sobre vermelho em 6,65 à direita. A imagem de B voltou pixel a pixel após o descarte. A contagem do renderer permaneceu em 7 texturas após cada uma de três reconstruções. Isso verifica este cenário curto. Não mede toda a memória da GPU nem garante ausência de vazamentos através de paredes finas.

## Contrato

```js
import { createIndirectLighting } from '@travessia/engine/graphics'

// Após instalar daylight e desenhar a cena uma vez com a câmera principal.
const gi = createIndirectLighting(scene, display, {
  enabled: true, size: [24, 8, 24], intensity: 0.35,
  exclude: object => object.userData.transient === true,
})
// Uma chamada por quadro. safe permite uma única captura durante carga ou pausa.
gi.update({ safe: loading || paused, day, rain }, center)
gi.invalidate(changedBox) // Box3 em coordenadas mundiais, só quando houver alteração estática
// Ao encerrar a cena
gi.dispose()
```

O centro é um Vector3 em coordenadas mundiais. Os jogos posicionam a face inferior a 15 cm da altura de referência. A qualidade 0 usa 2 × 2 × 2 sondas, a 1 usa 3 × 2 × 3 e a 2 usa 4 × 3 × 4. Cada captura usa seis faces de 8 × 8 e um único passe. A grade só entra na cena após a última fatia. O motor restaura as instâncias para todas as direções durante a captura e volta à seleção da câmera principal. Chuva, partículas, malhas com esqueleto, água e objetos com `userData.excludeProbes` ficam fora da captura.

Um único volume por cena evita sobreposição. Nos materiais Lambert, Phong e Standard vinculados a daylight, o shader interpola entre o preenchimento hemisférico e a irradiância da grade. O peso diminui nas bordas e ao se aproximar dos limites de deslocamento, sol ou clima. A luz direta continua dinâmica. A água conserva o shader próprio. Objetos fora do volume continuam com o preenchimento original.

Mudança de qualidade, deslocamento, mudança solar, alteração relevante de chuva ou claridade e setores sobrepostos invalidam a grade. Até a próxima carga, menu do Titanic ou pausa, o preenchimento original assume a cena. Uma viagem contínua pode, portanto, sair da cobertura. Não há captura durante combate, direção ou navegação ativa. As mesmas restrições valem após restauração do contexto WebGL. Falta de suporte a texturas de ponto flutuante, ausência de daylight ou uso de scene.environment impedem a ativação. Exceções de captura descartam a grade e aparecem em `stats.error`.

## Medição

`gi.stats` e o evento `sondas` do diagnóstico registram estado, fatias, contagem, tempo acumulado de chamadas de captura, maior fatia, atualização, tempo até publicação, invalidações, reconstruções e descartes. A estimativa de atlas considera RGBA32F com sete subvolumes e duas fatias extras por subvolume. Recursos temporários compartilhados pelo addon ficam fora da estimativa. O tempo de CPU pode incluir bloqueios do driver. GPU e espera da captura ficam nulos quando não isoladas. Use `?gi=1&profile=1` para medir o desenho separadamente pelo profiler da Display.

Execute a partir da raiz com CHROME_BIN apontando para o executável do Chrome.

```sh
npm ci
npm test
npm run build
npm run e2e
node tools/indirect-games.mjs
GI_IMAGES=engine/gi node tools/indirect-browser.mjs
```

Para A, use um worktree da revisão 04dbf07 com npm ci, copie tests/indirect.fixture.js e tools/indirect-browser.mjs para os mesmos caminhos e defina GI_BASELINE=1 e GI_IMAGES apontando para o diretório de saída existente. Para amostrar a cena controlada depois de 20 quadros de aquecimento, defina GI_MS=300000. GI_HARDWARE=1 remove a seleção explícita do SwiftShader. Confirme a GPU efetiva no navegador antes de comparar.

## Resultados exploratórios

Chromium 141, WebGL 2 via SwiftShader, Linux. Uma amostra de aproximadamente três segundos por variante na cena controlada, com outros testes em execução na mesma máquina. Estes resultados servem para verificar a coleta e detectar riscos.

| Variante | Quadros | Mediana ms | p95 ms | p99 ms | Máximo ms | Acima de 33,33 ms | CPU de envio p95 ms |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A | 171 | 16,7 | 16,8 | 83,3 | 83,4 | 1,17% | 3,9 |
| B | 135 | 16,7 | 16,8 | 250,0 | 300,0 | 4,44% | 6,3 |
| C | 164 | 16,7 | 33,3 | 66,7 | 116,7 | 3,66% | 6,1 |

O primeiro desenho com leitura de pixels levou 490 ms em A e 618 ms em B. C reutilizou a cena de B e gastou mais 3.078 ms nas chamadas de preparação. O heap informado pelo navegador foi 11,2 MB em todas as variantes. O p95 de C excedeu o limite de 10% nesta amostra. A carga concorrente e a renderização por software impedem atribuir essa diferença apenas às sondas.

### Inicialização dos jogos com sondas

| Jogo | Sondas | Atlas em bytes | Capturas acumuladas em ms | Maior fatia em ms | Até publicar em ms |
| --- | ---: | ---: | ---: | ---: | ---: |
| Divina Comédia | 8 | 1.792 | 5.154 | 5.039 | 6.651 |
| Aurora | 8 | 1.792 | 582 | 503 | 624 |
| Titanic | 18 | 3.360 | 518 | 296 | 22.163 |

A publicação inclui o intervalo entre fatias. No Titanic, o menu animado continuou a desenhar nesse intervalo. Os três testes offline detectaram uma grade ativa, zero erros WebGL e nenhuma nova captura nos cinco quadros observados após a publicação. O custo das fatias excedeu 2 ms em todos os jogos. Por isso o jogo ativo não recebe trabalho de captura.

### Decisão

Manter desligado por padrão. Falta repetir A/B/C na GPU de referência, sem carga concorrente, com três amostras aquecidas de cinco minutos por rota e câmera, seed, clima e resolução fixos. Conferir p95 de C até 1,10 × B e nenhuma nova queda acima de 33,33 ms nas rotas aprovadas. Incluir combate, reforços e chuva na floresta, convés, tempestade e amanhecer no mar, ruas, setores, condução e cargas de 20/8, 100/32 e 500/90 pedestres/veículos em Aurora. Revisar visualmente as transições e a luz em paredes finas e medir a memória em ciclos prolongados antes de habilitar para todos.
