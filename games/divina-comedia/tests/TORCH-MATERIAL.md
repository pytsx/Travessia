# Adoção do material de latão na Selva Escura

A receita autoral de `src/materials/selva-torch.json` usa o catálogo público
PBR e o pool existente. Somente as 13 peças metálicas de cada tocha da Selva
mudam; haste escura, pedra do terreno/portal, armaduras, fogo, halo, iluminação,
geometria, instâncias, colisões, gerador e regras permanecem os originais.
Não há escolha de modo anterior no jogo.

Mapas 256² (1.048.572 bytes teóricos de mipmaps, três texturas) em qualidades
normais/alta, 128² (262.140 bytes) na baixa. Um material por cena exclusivamente
dono de suas texturas. Geração durante preparo do cenário; não a cada quadro.
O descarte do cenário/retirada incremental usa a mesma trava de posse e libera
o handle e pool uma vez. Não confundir o tamanho teórico com uso físico de VRAM.

## Prova

```sh
node --test games/divina-comedia/tests/torch-material.test.mjs tests/pbr*.test.mjs
node tools/build.mjs --test --voice-fixture divina-comedia
CHROME_BIN=/path/to/chrome node games/divina-comedia/tests/torch-material-browser.mjs
```

A prova offline usa o Game e Display do jogo, Selva seed 234890, HDR, câmera
fixa e simulação congelada. Abre o modo livre normalmente (sem query) e identifica
o material padrão instalado; compara o acabamento anterior nos mesmos meshes
apenas como diagnóstico. Verifica alvo, cena, estado, mapa, diferença de autoria,
e que as outras peças permanecem no atlas. Ao reconstruir a cena em qualidade
baixa, comprova o descarte único do material e das três texturas e a criação do
mapa novo distinto. Nativo Chromium 141/SwiftShader: oito tochas, 104 partes,
três lotes novos compartilhando um acabamento e dois lotes restantes em latão
original. A/B sem alterações de estado/câmera, sem erro JS/GL ou rede. Mapa antigo
e material emitiram exatamente um evento dispose cada. A comparação visual não
é benchmark de FPS em hardware físico.
