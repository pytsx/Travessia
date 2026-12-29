# Casca geométrica e material de árvores

`generateProceduralTree(recipe,{directional:true,woodStyle:'plated'})`
constrói a cobertura fina de casca sobre o tronco arredondado. O estilo
`rounded` conserva o substrato anterior; `legacy` preserva a geometria
anterior para autoria/compatibilidade.

A receita `forest-bark` da fábrica PBR é a origem comum dos formatos.
`barkMorphology(profile)` usa o mesmo campo UV periódico de sítios,
ruídos, fronteiras e largura das fissuras do albedo/normal/roughness; seus
contornos são medidos no campo óptico, não inventados pelo gerador da árvore.
Há dois perfis compartilhados na campanha: 1,15× de densidade para
madeira jovem (102 células do campo), 0,85× para madeira madura (52).
A semente, amplitudes e densidade vão para a textura e para a malha.
O gerador aceita `barkProfile` opcional com esses parâmetros e
`barkThickness` entre 0,5 e 1,5 (multiplicador da espessura local);
`woodStyle:'plated'` é exigido para essas opções.

Uma parcela determinística dessas células dá origem a placas geométricas
no LOD 0. Elas seguem o contorno real das fissuras da receita, recortado
nas faces trianguladas do tubo, com espessura variável e a borda interna
enterrada ligeiramente no substrato. O orçamento de triângulos distribui
relevo no tronco, nas raízes e nos galhos grossos, sem acrescentar chamadas
de desenho, corpos, ou texturas por árvore. LOD 1/2 conserva a geometria
anterior e usa a mesma receita PBR; fissuras continuam visíveis pelo
material onde não há relevo geométrico. UV, pesos de vento e instanciamento
continuam na malha de madeira existente.

## Contrato para futura interação física

O elemento `wood[0][2].bark` do perfil local é imutável, `version:2`, com
`morphology`, `substrateVertices`, `substrateTriangles`, `maxExtraTriangles`
e `panels`. As faces e os vértices do substrato são prefixos exatos dos
buffers. Cada descritor de placa contém ID estável do ramo, repetição UV,
célula óptica e componente, `outline`, o intervalo de vértices/triângulos,
`topVertexCount`, `topTriangleCount`, `rim` e referências baricêntricas às
faces do substrato. As primeiras `topTriangleCount` faces são externas;
as seguintes são laterais. As bordas formam um único contorno contínuo de grau dois, e cada aresta
compartilhada é opostamente orientada; células que se tocam em um vértice
devido à simplificação do contorno são mantidas apenas no material. O
relevo fica em contato com a madeira real:
não há face inferior isolada ou corpo flutuante.

`barkPlateAtTriangle(woodLod, triangleIndex)` identifica a placa pela face
canônica do buffer. O consumidor futuro deve usar a malha LOD 0 e a
transformação real da árvore (escala/yaw/posição) e, se deformável, o
estado físico do vento, independentemente da escolha visual de LOD.
O presente contrato **não** cria corpos por placa, não muda colisões
de caminhada/feitiço e não torna placas destrutíveis: a integração de
impactos pertence ao resolvedor genérico de estímulos/materiais do motor.

A Divina aplica a opção na Selva e Jardim normais por padrão. Os seletores
`proceduralWood=rounded` e `proceduralBarkMaterial=original` existem apenas
em builds de teste para comparativo A/B/C.
