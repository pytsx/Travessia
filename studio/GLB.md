# Importação GLB offline

O importador aceita GLB 2.0 com malhas e texturas internas, inclusive malhas
com `EXT_meshopt_compression` ou `KHR_meshopt_compression`. O decoder Meshopt
já distribuído no Three é incluído no HTML do Studio, sem CDN, worker remoto,
instalação adicional ou pedidos HTTP. Não é necessário descomprimir o arquivo
antes da importação; salvar/reabrir o mundo preserva o GLB original.

Antes de carregar, o Studio verifica a estrutura do contêiner e as referências
necessárias à leitura, rejeita URI nos descritores de buffers/imagens e limita
as alocações (12 MiB por arquivo, 2 MiB de JSON, 64 MiB de bufferViews e
accessors, 1 milhão de vértices, 2048 nós, 128 níveis de profundidade,
32 imagens, dimensões até 4096 e 16 milhões de pixels agregados). Os limites já
existentes de 36 MiB de arquivos GLB por sessão permanecem. As texturas
embutidas suportadas por este fluxo são PNG, JPEG e WebP estático. Draco, BasisU
ou formatos/extensões obrigatórias sem decoder próprio exigem conversão
offline. URLs externas ou data URLs não fazem parte do contrato do Studio.

Essas verificações são uma defesa de importação limitada, não uma validação
completa da especificação glTF (nem um otimizador automático de modelos).
Para validar conformidade de assets antes de distribuí-los, veja o
[glTF-Validator oficial da Khronos](https://github.com/KhronosGroup/glTF-Validator/releases).
Não adicionamos seu pacote JavaScript de pré-lançamento ao runtime.

O decoder distribuído com Three r186 foi compilado de Meshoptimizer 1.1.
A [licença MIT upstream, tag v1.1](https://github.com/zeux/meshoptimizer/blob/v1.1/LICENSE.md)
está preservada byte por byte em [engine/licenses/Meshoptimizer.txt](../engine/licenses/Meshoptimizer.txt).

Provas: `node --test tests/studio-glb.test.mjs` (encoder real, decoder Three,
dados malformados e limites) e, após construir o Studio de teste,
`node tools/studio-glb-browser.mjs` (Chromium offline, GLB comprimido com PNG
interno, recusa de URL externa, persistência do binário e reabertura).

A comparação reproduzível `node tools/benchmark-glb.mjs` usa a mesma malha
indexada regular nos dois formatos e verifica a geometria decodificada.
O tempo medido inclui o importador CPU real (validação, decode, normalização)
após aquecimento, não renderização nem desempenho de GPU.
