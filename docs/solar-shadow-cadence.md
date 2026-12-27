# Cadência solar de sombras — refinamento sem um novo passe

Depende de #276 (dia de 30 min) e #278 (ownership do cache de materiais
no streaming). Esta entrega altera apenas o limite que invalida uma
captura estática por órbita solar. Não altera shader, PCF, resolução,
cache estático, orçamento de sombra dinâmica, neblina, luz direta,
física ou relógios de clima/ação.

## Contrato

`daylight(scene, { ..., shadowOrbitTolerance })` e
`sceneLighting(scene, profile, ...) ` aceitam uma escala relativa
entre 0,25 e 1, por padrão 1. O host escolhe-a considerando a velocidade
solar autoral e o orçamento. A validação ocorre antes da criação do rig
e, para games, em `defineGame`. Não é uma taxa de atualização global,
deslocamento da câmera, nova simulação, blending de profundidade nem
garantia de ausência de qualquer movimento discreto. A posição da luz
visível continua seguindo exatamente o estado de clima.

Divina: `world.daySeconds: 1800` e `visuals.shadowOrbitTolerance: .4`.
Os limites de direção angular e ponta projetada passam a 40% dos
anteriores. Como o dia é cinco vezes mais lento, sob órbita normal
a cadência de recapturas pode cair cerca de metade em vez de subir
em relação ao relógio antigo. O ganho de amplitude é separado do
ajuste de duração: reduzir apenas a velocidade mantém o degrau,
só aumenta o intervalo.

Outros hosts sem a propriedade conservam o comportamento anterior
exato. Valem as invalidações independentes por câmera/âncora,
mudança de cena, invalidação explícita, garantia de atualização dinâmica,
chuva forte e mudanças bruscas. A troca sol/lua mantém a visibilidade
solar nula no horizonte como antes.

## Prova determinística de controle

O teste percorre o dia inteiro nas três qualidades, a 15 oportunidades
de render/s, usando clima e o verdadeiro `daylight.prepare`, matriz
da câmera de sombra e seleção de caster estático, com porta GL de teste.
As métricas são capturas do **controle real**, não desempenho de GPU.
A ponta é a projeção de caster vertical de 3 m; p95 de passos com luz
direta relevante e altitude da luz suficiente.

| Qualidade | Capturas/s antes 360s | Só 1800s | 1800s + passo fino | P95 texels só relógio → fino |
|---|---:|---:|---:|---:|
| 0 | 0,681 | 0,140 | 0,346 | 1,837 → 0,757 |
| 1 | 1,222 | 0,257 | 0,629 | 1,874 → 0,794 |
| 2 | 2,319 | 0,506 | 1,228 | 1,949 → 0,856 |

Testes verificam também que em cada captura a direção da câmera de
sombra realmente coincide com a fonte solar e que em quadros
intermediários o cache permanece estável. As invalidações por âncora,
cena/demanda e renders dinâmicos conservam o mesmo comportamento.
31/31 testes focados (relógio, clima, sombra, perfil e novas regressões).

## Prova raster WebGL 2

145 amostras reais, 12 s de tempo simulado, 12 Hz de amostragem,
três mundos geométricos idênticos, uma Display nativa, qualidade 1,
mesma câmera, mesma iluminação inicial e clima claro. A/B/C:
360s antigo, 1800s isolado, 1800s + .4. A luz direta dos dois últimos
casos é idêntica por frame. A região fixa do chão inclui a sombra
do caster de 3 m, não os textos do vídeo. O harness mede diferença
RGB8 entre duas imagens raster consecutivas na região e a fração de
pixels cujo maior canal mudou por mais de 20.

| Métrica em 12s | Antes | Só relógio | 30min + .4 |
|---|---:|---:|---:|
| Capturas estáticas, incl. inicial | 9 | 2 | 5 |
| Passo máximo da ponta (cm) | 11,35 | 10,89 | 4,45 |
| Erro máximo da ponta até recaptura (cm) | 10,73 | 10,74 | 4,30 |
| Pior MAE RGB8 no recorte ao recapturar | 1,486 | 1,165 | 0,588 |
| Pior fração de pixels fortes no recorte | 3,93% | 3,32% | 1,25% |

Em relação a só desacelerar, o candidato reduz ~59% do passo projetado
e ~49% da alteração raster abrupta (mais capturas que só desacelerar).
Ainda usa 44% menos capturas que o ritmo antigo com os mesmos passes
e geometria. Nenhum erro GL/console/rede. Não é medição de FPS em
hardware físico, nem promessa de reduzir custo sob toda câmera/narrativa;
movimento da câmera e grandes invalidações continuam independentes.
A cena neutra isola sombra; sua aparência não é nova arte da Divina.

```sh
node --import ./tools/test-physics.mjs --test --test-concurrency=1 tests/solar-shadow-orbit.test.mjs games/divina-comedia/tests/shadow-orbit-profile.test.mjs tests/daylight.test.mjs tests/climate.test.mjs games/divina-comedia/tests/day-cycle.test.mjs
CHROME_BIN=/caminho/chrome node tools/solar-shadow-browser.mjs
ffmpeg -framerate 12 -i dist/solar-shadow-proof/frame-%03d.png -c:v libx264 -pix_fmt yuv420p -an dist/solar-shadow-proof/comparativo.mp4
```

O vídeo é silencioso, composto das capturas reais, sem interpolação.
