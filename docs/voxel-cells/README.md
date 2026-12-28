# Terreno reversível na Travessia

**Resultado do piloto.** A célula da fronteira foi retirada, gravada em trânsito, reaberta e devolvida com identidade, forma, material, malha e colisão idênticos à origem. O transporte da mesma matéria para outra posição altera o relevo sem alterar o estoque. O custo de reconstrução síncrona em oito regiões continua alto para edição contínua.

[Contrato, integração e evolução estrutural](CONTRATO.md) · [Medições reproduzíveis](prova.json)

## Escopo e causa

Base auditada em `main` no commit `b1d82ff32bb71abc3eb5ba355e0aa6a7b4e90237`. A distribuição anterior armazena amostras assinadas e um pincel que pode modificar diversas amostras por vez. Reaplicar uma esfera de sinal contrário não recupera valores recortados, identidade ou paleta de origem. O novo contrato separa a identidade de cada centro ocupado do valor interpolado da superfície. Recolocar em casa elimina a exceção à distribuição da seed. Recolocar em outra célula usa o mesmo ID e recalcula o suporte geométrico local.

| Referência | Caminho auditado | Decisão |
| --- | --- | --- |
| [#338](https://github.com/pytsx/Travessia/pull/338) | Campo, catálogo PBR, esforço em J/m³, admissão, portas, snapshot, residência e autoria | Manter o mesher, os grupos nativos, a cena, o pool e os limites. Adicionar um contrato optativo via `voxelCellRecipe`. |
| [#340](https://github.com/pytsx/Travessia/pull/340) | Fonte Selva fina e pincel esférico assinado | Usar a fonte real como prova de adoção e o pincel como controle A. |
| [#343](https://github.com/pytsx/Travessia/pull/343) | Visita experimental no menu e chaves por modo | Manter campanha, menus e saves. O exemplo usa duas chaves próprias. |
| [#344](https://github.com/pytsx/Travessia/pull/344) | Trabalhador, cobertura distante, leases e invalidação por revisão, head lido `dd0f8b95` | Sem alteração da frente. A união textual a três vias de `voxel-world.js` no head lido não apresentou conflitos. Não houve execução conjunta do LOD. |

A única alteração em arquivo preexistente é o adaptador em `engine/src/voxel-world.js`. O caminho comum mantém os seis tetraedros originais. A variante passa uma função de refinamento local ao mesmo extrator e expõe consultas pela cena. O Studio segue em `studio/voxel-terrain.js` e `studio/voxel-preview.js`. O exemplo em `examples/voxel-cells` usa `Display`, `createVoxelScene`, `surfacePool`, `createVoxelEditAdmission`, `characterWorld`, `rigidWorld` e `createTerrainPortGroup`. Não há editor, renderer ou simulação paralelos.

## Prova física

Gruta do Cedro, seed 234890, volume de 12 × 8 × 8 m, 24 × 16 × 16 intervalos, 12 chunks, passo de 0,5 m. A retirada em `[16,8,8]` move **0,125 m³ e 193,75 kg** de solo seco para a custódia. O destino `[13,8,8]` fica a 1,5 m. A massa total configurada de solo, areia e rocha é 587.837,5 kg, incluindo a matéria em trânsito. O original tem 2.421 identidades. A massa é de contabilidade do jogo. O terreno do Rapier continua estático.

| Estado | Terreno em m³ | Em mãos em m³ | Malha fechada em m³ | Triângulos |
| --- | ---: | ---: | ---: | ---: |
| Original | 302,625 | 0 | 318,094727 | 13.692 |
| Retirada | 302,500 | 0,125 | 317,967551 | 13.936 |
| Retorno após reabrir | 302,625 | 0 | 318,094727 | 13.692 |
| Depósito em outro local após a retirada | 302,625 | 0 | 318,060773 | 14.154 |

O volume discreto conta centros ocupados. A integral orientada dos triângulos inclui a interpolação nas paredes, no piso fechado da amostra, na caverna e no relevo. A diferença global inicial é de +5,112%. A retirada muda a malha em −0,127176 m³, desvio de +1,74% na magnitude. O depósito muda a malha em +0,093222 m³, desvio de −25,42%. O transporte deixa a malha 0,033954 m³ menor e o estoque idêntico. A forma visual não mede massa. O erro local depende da vizinhança e precisa ser considerado em futuras interações físicas.

| Conteúdo | SHA-256 idêntico antes e depois do retorno |
| --- | --- |
| Receita, distribuição, custódia e todas as amostras assinadas com material | `498fec11aa0ff31085e26283479e2c4d5f9126970757c81db484260e7203f4f2` |
| Posições, normais, UV, índices e grupos | `32595148c2a737fb365fdb6c35d02218cd71ad6b108dd8a17ac5047cbe29fd75` |
| Posições e índices entregues à colisão | `e58f3086f82d241d7598e573f12f351f7157665e7fd59363aff09f8524775eba` |

A revisão temporal sai da comparação. Os dados de retirada e destino têm assinaturas distintas. As portas recebem as mesmas referências de arrays que o Three. Nove raios do Three, do controlador e do mundo rígido atravessaram o teto da gruta somente quando a célula `[12,7,8]` foi retirada, inclusive na emenda. O controlador caminhou sob o teto e uma esfera assentou no piso. A falha injetada na segunda inscrição desfez o estágio tanto na retirada quanto no depósito. A retirada interna alterou uma região e a do canto XYZ alterou oito. O teste com residência retirou as regiões de memória, preservou o registro e remontou os mesmos colisores. Oito transportes adjacentes em ordens distintas produziram o mesmo snapshot e os mesmos buffers. Cada um dos três perfis permaneceu isolado sobre o vazio durante 300 passos nativos.

Na Selva natural de 12 × 12 m, o campo legado e a variante entregaram amostras e grupos iguais, com SHA-256 da malha `2f6eee1e177ca9b89b1fc922c39080b18738a74524223d51692ca72f1bfe8a37`. A comparação com o relevo contínuo original em 3.969 pontos interiores de X entre −5 e 5 m e Z entre −3 e 3 m, passo 0,125 m, deu erro absoluto médio de 2,023 mm, p95 de 7,774 mm e máximo de 25,647 mm. Essa aproximação já existia no recorte amostrado. A adoção acrescentou zero diferença entre malhas.

## Tempo de atualização

Linux, Node 24.24.0, 100 rodadas após cinco aquecimentos, ordem A/B alternada, sem a gravação e a suíte concorrentes. Medição por relógio monotônico da execução síncrona em CPU. Montagem inclui a cena, os chunks e as duas portas nativas, com o pool aquecido. Edição inclui validação, extração, estágio e troca dos colisores. O tempo de rasterização e a aplicação óptica do exemplo ficam fora dessa medição. A cauda é sensível à carga da máquina e à coleta de lixo.

| Operação | A p50 / p95 / p99, ms | B p50 / p95 / p99, ms |
| --- | ---: | ---: |
| Montar | 94,201 / 175,305 / 297,032 | 88,241 / 125,711 / 241,468 |
| Retirar | 61,568 / 78,257 / 84,114 | 73,649 / 95,211 / 216,012 |
| Depositar | 29,377 / 48,983 / 227,762 | 36,525 / 50,036 / 65,384 |

A usa o pincel esférico atual de raio 1 e altera 18 e 20 amostras. B move uma identidade por operação. As duas variantes atualizam oito e quatro chunks, respectivamente, com a mesma seed, terreno, paleta, coordenadas e portas. A comparação caracteriza jornadas diferentes sobre a mesma base. Em B, o cálculo da vizinhança e as bisseções locais acrescentam trabalho mesmo quando a unidade contábil é única. O custo dominante continua ligado à reconstrução dos chunks tocados. A mediana da retirada em B é 19,6% maior nesta amostra. Antes de permitir edição contínua, vale medir a divisão do custo entre reconstrução e troca nativa com o perfilador existente.

| Estado | Triângulos A / B | Bytes de geometria A / B | Bytes de snapshot A / B |
| --- | ---: | ---: | ---: |
| Inicial | 13.692 / 13.692 | 1.478.736 / 1.478.736 | 787 / 1.313 |
| Retirada | 13.776 / 13.936 | 1.487.808 / 1.505.088 | 1.021 / 1.337 |
| Depósito | 13.784 / 14.154 | 1.488.672 / 1.528.632 | 1.292 / 1.336 |

Os bytes de geometria somam os arrays de posição, normal, UV e índice. O acabamento de demonstração adiciona 36 bytes por triângulo em pesos ópticos e usa 786.420 bytes de mapas q0 no pool. A medição não inclui heap total, memória do driver, estruturas internas do Rapier ou pico durante a troca. O WebGL registrou 27 chamadas no plano geral de ambos os modos com atualização de sombras e 15 em B no mesmo quadro sem atualizar sombras. Doze registros de terreno por mundo. Chromium 141.0.7390.37 em 1280 × 720 e toque emulado em 390 × 844, 20 eventos de ponteiro confiáveis por percurso, sem requisições externas ou erros de JS/WebGL. Os 24 quadros por segundo do vídeo são a cadência de exportação.

## Escolha da superfície

O extrator original usa seis tetraedros por cubo, diagonal fixa, normais de diferenças centrais e interpolação em ordem global. O novo modo conserva o resultado inicial e subdivide localmente arestas próximas de alterações. O perfil óptico triplanar da demonstração mistura texturas do catálogo sem deslocar vértices. As primeiras capturas mostraram serrilhado na seleção de um material por triângulo. A interpolação resolve a transição de acabamento. O refinamento físico trata a forma do corte. Na resolução de 0,5 m ainda se percebe a discretização em recortes estreitos e no contorno externo.

| Extração inicial | Triângulos | p50 / p95 / p99, ms | Desvio vertical médio / máximo frente a A | Arestas acima de 45° | Arestas com mais de duas faces no caso diagonal |
| --- | ---: | ---: | ---: | ---: | ---: |
| Marching Tetrahedra | 13.692 | 67,969 / 87,083 / 124,778 | 0 / 0 mm | 476 de 20.538 | 0 |
| Surface Nets, centroide | 3.840 | 26,518 / 36,474 / 64,139 | 17,47 / 246,12 mm | 130 de 5.760 | 1 |
| Dual Contouring, QEF regularizada | 3.840 | 26,806 / 37,994 / 71,123 | 15,31 / 166,94 mm | 308 de 5.760 | 1 |

Os pilotos duais usam a mesma grade inicial, uma posição por cubo ativo e uma face por aresta de sinal variável. Surface Nets usa a média de interseções, sem a relaxação elástica completa. Dual Contouring estima Hermite por gradientes, resolve a QEF regularizada e limita a posição ao cubo. Ambos são estudos offline em grade uniforme, sem octree, UV final ou integração nativa. Seus tempos são de extração geométrica simplificada. Não permitem inferir o custo de um renderer substituto. A amostragem de altura usa os mesmos 3.969 raios da prova anterior.

O caso de controle remove `[4,4,4]` e `[5,5,4]`. O ganho de 72% em triângulos vem com uma aresta de incidência quatro nos dois estudos duais. Um único vértice por cubo não representa sempre ramos independentes. O teste de incidência do extrator escolhido não detectou bordas abertas, faces repetidas, normais divergentes em vértices coincidentes, triângulos degenerados ou arestas não manifold nos estados medidos. Isso sustenta a decisão de manter Marching Tetrahedra neste piloto. Não há garantia universal contra toda configuração patológica.

### Referências e licenças

- [Frisken Gibson, Constrained Elastic SurfaceNets, MERL, 1999](https://merl.com/publications/TR99-24). Referência do método de rede restrita.
- [Ju, Losasso, Schaefer e Warren, Dual Contouring of Hermite Data, 2002](https://people.eecs.berkeley.edu/~jrs/meshpapers/JuLosassoSchaeferWarren.pdf). Referência para dados de Hermite, preservação de arestas e QEF.
- [Lengyel, Transvoxel](https://transvoxel.org/). As células de transição locais conectam resoluções 2:1. A topologia dos tetraedros e as bisseções do piloto exigem uma prova de correspondência antes de qualquer uso de tabelas. A referência não altera a residência vigente.

As implementações de comparação são próprias. Não houve cópia de figuras, tabelas externas, código de artigos ou dependências novas de meshing. A publicação dos artigos não foi tratada como licença de redistribuição de implementações de terceiros. O HTML incorpora os avisos das dependências Three.js (MIT) e Rapier (Apache 2.0). Uma eventual incorporação de tabelas ou bibliotecas externas exige revisar o artefato e seus termos específicos.

## Reproduzir

```sh
npm ci
node --import ./tools/test-physics.mjs --test tests/voxel-cells.test.mjs tests/voxel-cells-native.test.mjs
npm run test:divina
npm run build:divina
node tools/voxel-cells/benchmark.mjs 100
node tools/voxel-cells/build.mjs
node tools/voxel-cells/browser.mjs
node tools/voxel-cells/film.mjs
```

O navegador usa Chromium instalado pelo Playwright ou a variável `CHROME_BIN`. A gravação exige FFmpeg. Os arquivos locais ficam em `dist`. A suíte executada passou em 1.134 testes, incluindo dez novos. O build normal da Divina foi gerado. A prova de navegador cobre o exemplo. A execução completa do navegador da campanha e os checks oficiais ficam a cargo dos workflows existentes. Nenhuma alteração nos critérios de CI.

No HTML, use 1 para a visão geral, 2 para a fronteira, 3 para o teto e 4 para caminhar. Aponte no terreno, arraste ou use pinça. Use E para a ação principal, R para devolver e T para sugerir um destino. Salvar e reabrir usam o armazenamento local do navegador, que pode estar bloqueado em visualizadores de arquivos. As duas experiências têm saves próprios.
