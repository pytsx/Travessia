# Giro A/B/C

Selecione Raposa e 180° à esquerda, com o ator parado em piso plano. Observe primeiro as patas, depois o intervalo entre o início da orientação da cabeça e a recuperação da pelve. Repita para o outro lado, em caminhada e em corrida. Use a curva em S para examinar a inversão com deslocamento contínuo.

| Vista | Fonte |
|---|---|
| A | Módulo integrado da #205, `dd376d18f8d9a82cd722ce425d69034daa1534c9` |
| B | Catálogo com o defeito, `c00cf471fbac7bbdefbda066e3c6ca5edabeb580` |
| C | Módulo do checkout com o mesmo perfil de B |

O build extrai as duas versões históricas via Git. Na opção Cão, as três vistas recebem a mesma anatomia de montanha. A representa o algoritmo antigo nesse segundo rig. A aprovação da #205 se refere somente à raposa.

## Diagnóstico

No percurso do laboratório anterior, os ticks 545 a 666 correspondem à primeira meia-volta da raposa. Cada linha de ablação altera uma única contribuição de B durante a medição. Os controles de diagnóstico ficam fora da engine e do HTML.

| Variante | Ciclos | Reposições | Ticks com dois apoios |
|---|---:|---:|---:|
| A | 2,72 | 10 | 9 |
| B | 9,07 | 36 | 90 |
| B com divisor de fase de A | 2,72 | 10 | 97 |
| B sem tratar giro como lateral | 9,07 | 36 | 0 |
| B sem modulação do corpo | 9,07 | 36 | 90 |
| B sem transferência, sem torção ou com planta antiga, em ensaios separados | 9,07 | 36 | 90 |
| C | 2,72 | 10 | 9 |

O perfil leve trocava o divisor de arco de 0,403 m para 0,121 m. Isso triplicava a frequência das ondas de tronco e de troca de apoio. Usar as diagonais do passo lateral também sincronizava membros no pivô. Isoladamente, restaurar a cadência deixava as patas cruzarem. C usa as janelas de quatro tempos da #205 e abre a passada pelo lado que libera espaço em cada eixo. A distância projetada considera 75 ms de rotação medida. Somente o alvo em balanço recebe a correção. A previsão em curva segue a tangente do deslocamento resolvido. O olhar e os ombros conduzem a rotação, com atraso amortecido na pelve. Um segundo amortecimento distribui a antecipação visual entre pescoço e cabeça. A oscilação da passada e a resposta ao giro são filtradas separadamente. Isso evita segurar o tronco e liberá-lo de uma vez na inversão de uma curva em S. A raiz segue o ator sem alterar velocidade ou posição.

## Reprodução na raiz

Use Node 24, `npm ci`, Chrome ou Chromium com WebGL 2 e os dois objetos Git acima disponíveis. Em ambiente sem GPU, defina `TRAVESSIA_SOFTWARE_GL=1` para usar SwiftShader.

```sh
node tools/animal-motion/build.mjs --turns
node tools/animal-motion/build.mjs --turns --proof
CHROME_BIN=/caminho/para/chromium node tools/animal-motion/turn-proof.mjs
node tools/animal-motion/turn-report.mjs
node --import ./tools/test-physics.mjs --test tests/animal-*.test.mjs
```

Abra `dist/Travessia-Giros-ABC.html` offline. As três cenas usam a mesma câmera fixa, proporção, luz e amostra física. Para gerar o vídeo, cada série em `dist/turn-film` contém um JPEG por tick, incluindo o quadro inicial. Reproduza a 60 fps, sem interpolar. Por exemplo, use `ffmpeg -framerate 60 -i dist/turn-film/0-%04d.jpg -pix_fmt yuv420p -crf 16 dist/giro.mp4` para o primeiro trecho. O tempo de renderização em software não mede a cadência da simulação.

O ensaio executa 144 combinações de dois rigs, três pisos, três regimes, dois sentidos e quatro trajetórias. São 45°, 90°, 180° ou S contínuo, a 0, 0,76 ou 2,34 m/s solicitados. Não há amostragem aleatória. A cena física tem um relógio, uma cápsula e uma chamada de `advanceAgent` por tick. O hospedeiro fornece a orientação corporal independente. O percurso de diagnóstico preserva as entradas de `course.json`.

- `dist/turn-report.json` contém os SHAs, as ablações e os máximos por passagem. Ciclos, reposições e tempo com dois apoios usam apenas a janela de rotação. Os demais extremos incluem entrada e recuperação. A pele de C é conferida nos vértices das quatro patas. O limite de folga em apoio continua em 1,5 mm, com separação maior que a largura da pata e erro e deslizamento abaixo de 1 µm.
- `dist/turn-traces.ndjson` contém uma linha por tick. `id` identifica o cenário ou `course`. A ordem de `data` segue `columns` do respectivo ensaio. Unidades em metros, segundos e radianos. `desired` é a direção solicitada e `actual` é a do deslocamento real, nula quando parado. `yaw` é a orientação da raiz. `rate` mede velocidades angulares, `maxRateChange` a maior mudança de velocidade entre ticks. Pelve e ombros usam os eixos entre os encaixes reais do tronco único. `lateral` mede o deslocamento transversal, `shift` a parcela de transferência de peso e `blend` a mistura de giro de C. Para cada pata, `p` é o centro resolvido, `anchor` o contato e `target` o alvo do tornozelo.

Em cada um dos 144 cenários, o script exige que a maior variação de velocidade angular entre dois ticks seja inferior à da vista A no tronco, na pelve, nos ombros e na cabeça. A assinatura dos 957 ticks sem perfil continua obrigatória. Os testes incluem colisão, pausa, cancelamento, retomada e mudanças de ritmo. Esta análise mede cinemática e contatos nas pistas descritas. A aprovação estética continua com Henrique.
