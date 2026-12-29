# Perfil autorável de terreno neutro · núcleo #140

Este recorte **não está conectado ao documento/inspector ou exportador do
Studio**. É um novo adaptador puro para uma capacidade pública existente da
engine, não um novo terreno, shader, geometria de água, bridge, físico ou
jogo. A decisão arquitetural é separar a configuração de terreno da
composição de conteúdo, e distinguir domínio jogável e extensão amostrada.

`studio/terrain-profile.js` aceita um campo opcional v1. Sem campo, o legado
continua ausente. `validateTerrainProfile` valida e copia JSON; um host de
história pode validar antes de aceitar alterações. `terrainProfileSpec`
retorna a configuração para `validateWorld`/`generateWorld`, `terrainProfileField`
chama a engine sem alterar seu resultado, `terrainProfileSteps` delega ao
mesmo generator incremental, e `terrainProfileBounds` informa as dimensões.

```json
{
  "version": 1,
  "size": [64, 64],
  "margin": 0,
  "resolution": 128,
  "seed": 99172,
  "biome": "neutral-hills",
  "weather": "clear",
  "hour": 9,
  "relief": [{"amplitude": 3.2, "frequency": 0.075}],
  "paths": [{"from": [-14, 16], "to": [9, -12], "width": 2.5}]
}
```

- Domínio quadrado 16–256 m, margem por lado 0–32 m, até 512 subdivisões
  (513² vértices); passo físico 0,25–4 m. A malha pública é quadrada: não
  prometer grade retangular só porque `world.size` aceita duas dimensões.
  `playable=size[0]/2` limita o movimento, níveis, posições e nav; `extent`
  inclui margem visual/física; o host não deve confundir ambos. Esses limites
  de autoria não prometem residency de um collider/nav monolítico; o host
  escolhe orçamento/setores conforme a fronteira real de sua simulação.
- Plano ou hills via até oito camadas validadas `relief`, amplitude/frequência
  e coordenadas de ruído. Até 64 descritores de `paths` entre pontos dentro
  do mundo; **são referências geométricas, não escavam** nem viram estrada
  visível automaticamente. A engine já usa paths para excluir vegetação;
  futuros consumidores podem autorar caminho visual/obstáculos via contratos
  próprios. Não aceitar código/sampler arbitrário, estruturas, vegetação,
  distrito, narrativa ou scripts nesse campo; são outros contratos.
- Variante `valley` usa o próprio `riverValleySteps`, com `variant`,
  `amplitude`, `radius`, `frozen`, `grade`, `ridges`, `ridgeRoundness` (opcional, 0–0,25; ausência preserva a crista legada), `rockRelief` e `earthRelief` (opcionais, 0–0,25 m), `reliefPatchSize` (3–20 m; ausência mantém perfil anterior), `crossingOffset`,
  `pathEnd`, `start` e `end`; `water` exige até quatro componentes de ondas,
  sharpness e corrente delimitadas. Não combinar relief com valley, pois
  a engine substitui o sample de camadas no vale. Sem valley, água rasa
  `shallowBasin` é o contrato separado que o Lab já possui. Não expor nível
  de água arbitrário em valley, pois `surface` possui declive nativo fixo.
- O retorno nativo é o único campo de heights e funções de suporte. No vale
  `heights` (Float32 grid) e `bed(x,z)` descrevem o leito/solo; `height(x,z)`
  inclui a passarela arqueada e os oito degraus quando aplicável; `bridge`,
  `deck`, `river`, `radius`, `bank`, `path`, `surface`, `depth`, `cameraHeight`,
  `pace`, `submerged`, `drift`, `swell` são do mesmo produtor. Não usar a
  altura de caminhada como se fosse o leito da malha, nem declarar que existe
  passarela física apenas porque há uma função de altura. O host deve
  sincronizar terreno render/collision e as superfícies/obstáculos autorados
  com os descritores nativos, sem ponte invisível ou segundo solver.
  `biome/weather/hour` são metadados requeridos por `validateWorld`; não
  aplicam por si mesmos textura, clima render, paleta ou conteúdo.

## Prova de paridade, sem código da Divina na execução do Studio

A fixture `tests/fixtures/selva-terrain-profile-v1.json` é dado de referência
extraído de `games/divina-comedia/game.js` (main f23d73ed, perfil de Selva
Escura, seed canônica 234890, defaults explícitos da engine). O teste importa
`games/divina-comedia/src/relevo.js` **somente como oracle**. Esse código já
chama `generateWorld({...gameSpec.world,...variants[i],seed})`; o adaptador
neutro não importa jogo nem tem constantes Selva. Resultado observado:

- size 112² + margem16 por lado = terreno 144²; playable half extent56,
  physical half extent72, 192 subdivisões, passo 0,75 m, 37.249 vértices.
- Float32Array inteira byte-idêntica ao campo real de `relief(0,234890)`,
  SHA-256 `4e66c4e617305f8e99635b3c6392641cdff2c9bfb0ada4cac1831ab4bcd43199`;
  produtor incremental fornece o mesmo resultado. 1.930 amostras de
  campo (417 molhadas, 178 bridge, 287 bed ≠ walk), exact igualdade de
  interpolação, river/radius/bank/path/deck/depth/pace/cameraHeight,
  submerged/current/waves em três tempos; crossing z16. Leito no centro
  (0,16) −0,62659027179 m, caminhada no arco 1,33 m. Não é uma igualdade
  visual de toda cena, nem prova de atravessar a ponte num runtime Studio.
- Segundo exemplo neutral hills seed99172, 64²/128/passo0,5 + path autorado,
  e outro vale seed7812, radius2,7, grade0,06/ridges waves/crossing14. Ambos
  iguais ao `generateWorld` público nos grids, mas distintos da Selva.
- Reabre JSON sem mudar valores; schema rejeita versões/fields desconhecidos,
  resolução mal budgetada, paths fora de bounds, valley sem água e comandos
  arbitrários. Nenhuma malha renderizada, shader/GL ou jogo completo foi
  executado neste teste puro.

```sh
node --import ./tools/test-physics.mjs --test --test-concurrency=1 tests/studio-terrain-profile.test.mjs
```

## Próxima integração (um dono compartilhado)

1. Campo opcional `terrainProfile` no codec/documento Studio, o schema
   existente de legacy flat/hills/64/256 intacto; quando escolhido, uma
   fonte autoritativa para seed/resolution/domínio e limites, não combiná-los
   silenciosamente com `worldSize`/seed legacy. O inspector escolhe e valida
   campos permitidos; history/undo/reopen e export release offline usam o
   mesmo descriptor. Segmentar nav/physics/render conforme contratos atuais
   e quotas (incluindo o novo mundo 256m), não apenas aumentar constantes.
2. Capacidade genérica de geometria/render de rio e travessia: a Divina
   ainda monta `paisagem.js:44–132` água render, passarela/treads/corrimão com
   seus materiais próprios; `river.js` expõe ponte/leito mas não cria esses
   meshes. Extrair ou reutilizar descritores geométricos, garantir a mesma
   faixa da água/corrente e colisor de apoio nativo, provar percurso sem
   flutuação/atravessar. Separar este recorte do projeto de arquitetura
   modular e do catálogo PBR externo; nunca copiar o renderer do jogo.
3. Materiais/paths/vegetação e conteúdo permanecem configurações próprias
   (por exemplo `paisagem.js:9–24` máscaras de solo/trilha/banco, `mundo.js`
   posiciona flora/obstáculos e objetivos). Reusar terreno/vegetação
   compartilhados já entregues, não replicar missão/IA. Primeiro uma cena
   neutra com o mesmo campo e recursos validados; só após render e travessia
   native, salvar/reabrir/HTML offline e regressões se afirma paridade jogável.

## Painel modular (checkpoint isolado, sem montagem)

`studio/terrain-profile-panel.js` contém a interface nova em `<details>` e
um autor puro. O host passa `document()`, `edit(command)` (transação síncrona
existente), `legacyProfile(doc)` (descrição exata do terreno legado fornecida
pelo dono, não inferida pelo painel), `canEdit()`/`canDiagnose()` e `onReport`.
Abrir não grava o padrão; alterações/remover/adicionar camada, onda ou caminho,
carregar exemplo neutro e JSON v1 são **rascunho** até Aplicar. Cada Apply
válido gera uma revisão; repetir o mesmo valor não cria história. Restaurar
legado remove somente o campo opcional. `sync` responde ao undo/redo/load
feito pelo host. Amostrar calcula numericamente o campo nativo e mostra
playable/extent/resolução/passo/vértices, leito, suporte matemático, profundidade
e margem. Um input editado invalida a amostra; não há prévia de mesh de ponte,
água, colisão ou alteração de jogo. Não é uma segunda cena ou renderer.

A prova `tests/studio-terrain-profile-panel.test.mjs` usa o histórico real e
uma cobertura DOM mínima de eventos; confirma roundtrip do perfil Selva,
exemplo neutro independente, invalid/blocked edits sem histórico, diagnóstico
igual ao campo real e ausência de mutação na prévia. Não é browser nativo,
montagem do painel no Lab, JSON exportado pelo host ou jogabilidade. Estes
continuam a ser os gates do próximo recorte de integração.

## Host Studio (primeira etapa)
- Campo opcional `terrainProfile` v1 prevalece sobre as opções legadas de tamanho, semente e relevo; remover restaura as opções anteriores, sem migrar documentos antigos.
- Perfil residente de 16–112 m jogáveis; extensão física conforme margem/resolução validadas. O setor legado de 256 m permanece intacto. Perfis maiores não são aceitos silenciosamente.
- Visual, terreno físico, KCC, trajetórias e navegação compartilham o **leito nativo**. O diagnóstico matemático mostra também o apoio calculado pelo gerador, mas não existe água/ponte física do vale nesta etapa. Não há apoio invisível no cruzamento.
- Entidades não sólidas estáticas (exceto plataformas) podem ornamentar a margem física; objetos sólidos/dinâmicos, marcadores e emissões posicionais permanecem no domínio jogável. A câmera/ambiente são suas autorias separadas. Os metadados climáticos do perfil não substituem os controles de iluminação.
- `playerSpawn: {version:1,x,z,yaw}` é opcional, com yaw em radianos; painel usa graus. A elevação deriva do terreno nativo. Antes de jogar, rejeita posição fora do domínio, sem sustentação, submersa ou bloqueada; ausência conserva o ponto legado.
- JSON e HTML exportado guardam os dois campos, sem código arbitrário. A prévia de segmentos de 64 m não é combinada com perfil residente autorado.
- O fixture Selva comprova o terreno original (112m jogáveis, 144m físicos, resolução192, seed234890, spawn 0,43), não a equivalência de água, ponte, vegetação, inimigos ou regras da campanha.
