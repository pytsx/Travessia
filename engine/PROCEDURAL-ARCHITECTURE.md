# Construção modular v1

Importe `@travessia/engine/architecture` em qualquer aplicação da Travessia.
A biblioteca é opcional. Não depende de um jogo, de um editor ou de um loop.
O [laboratório](../tools/architecture/) reutiliza Display, Three.js e a textura
rocky_terrain_02 do acervo [Poly Haven CC0](licenses/PolyHaven-Terrain.txt).

![Quatro projetos renderizados no laboratório offline](docs/architecture.jpg)

## Reprodução

Na raiz do repositório, com Node 24, execute

```sh
npm ci
node --test tests/architecture.test.mjs
node tools/architecture/build.mjs
CHROME_BIN=/caminho/do/chrome node tools/architecture/check.mjs
```

Abra `dist/Travessia-Arquitetura.html` sem servidor. Escolha um modelo, edite a receita
e clique em **Aplicar**. Alterne **Modelo**, **Colisões** e **Encaixes**. **Comparar**
mostra as quatro receitas aplicadas. O arquivo JSON conserva as medidas e as regras.
O GLB contém a geometria estática e os materiais. O teste de navegador produz as
capturas e os quatro GLBs em `dist/` e verifica os índices e as texturas incorporadas.
O laboratório deixa o Studio e os builds compartilhados intactos.

## Primeiro encaixe

Neste exemplo, o início do patamar coincide com o último degrau a 1,8 m do chão.
Os 96 cm adicionais pertencem ao guarda-corpo.

```json
{
  "version": 1,
  "seed": 46,
  "palette": { "wood": "#bc7144" },
  "elements": [
    {
      "id": "lance", "kind": "stairs", "size": [3.6, 2.76, 2.4],
      "at": [0, 0, 0], "count": 10, "railHeight": 0.96
    },
    {
      "id": "patamar", "kind": "floor", "size": [1.7, 0.26, 2.4],
      "join": { "to": "lance", "face": "end", "via": "start" },
      "count": 4, "jitter": 0.15, "bind": { "stone": "wood" }
    }
  ]
}
```

- Use metros, Y para cima, frente em +Z. Cada `size` contém [X, Y, Z] locais entre 0,04 e 32 m.
  `turn` absoluto de 0 a 3 gira em torno de +Y em quartos de volta. Uma volta de 90° leva +X para −Z.
- Cada `id` único começa com uma letra minúscula, seguida por até 31 letras minúsculas,
  dígitos ou hífens. Cada elemento usa exatamente um entre `at` e `join`.
  `at` posiciona o centro da base no mundo, com coordenadas de −512 a 512 m.
- `join.to` identifica uma peça anterior. `face` indica a conexão nessa peça e `via` a conexão
  na peça nova. As normais devem se opor. `offset` opcional é [X, Y, Z] na orientação local
  da peça anterior, com cada componente entre −64 e 64 m e componente normal zero.
- As seis faces `left`, `right`, `bottom`, `top`, `back` e `front` ficam no centro dos limites
  nominais. Pisos, passarelas, rampas e escadas também têm `start` em −X e `end` em +X
  na cota de circulação. Nas duas últimas, a entrada referencia a base antes da subida.
  O encaixe exige contato de área positiva entre caixas na face escolhida. Um vão vazio,
  um canto isolado ou uma cumeeira sem superfície plana podem impedir o encaixe.
- O compilador rejeita interpenetração dos envelopes de cada prisma, com tolerância
  de 0,0000001 m. A checagem é conservadora para inclinações. Peças com `at` podem ser
  independentes. A verificação não é um cálculo estrutural nem certifica acessibilidade.

## Catálogo

| Tipo | Medidas e opções |
| --- | --- |
| wall | Painel maciço. Para aberturas, componha painéis ao redor da esquadria. |
| floor | 1–64 faixas em X, cada uma com pelo menos 4 cm. |
| stairs | 2–40 degraus em +X. Espelho de 4 a 24 cm, piso de pelo menos 18 cm. `railHeight` zero ou 0,6–1,3 m, incluído na altura total. Com corrimão, Z mínimo de 1 m. |
| ramp | Subida em +X com lábio inicial de 1 a 2,5 cm. Inclinação até 50%. 2–64 faixas. |
| column | Pilar retangular, com base e capitel opcionais via `trim: true`. |
| door / window | Marco fixo com folha ou vidro. `open: true` omite o fechamento e a respectiva colisão. Mínimo de 35 cm em X e Y e 5 cm em Z. |
| arch | Arco poligonal com 3–32 faixas por metade e vão físico central. |
| canopy | Cobertura plana com 2–32 vigas. Altura mínima de 6 cm. |
| roof | Telhado maciço de duas águas com cumeeira em Z, 2–32 faixas por água. |
| facade | 1–12 vãos de janela com módulo mínimo de 80 cm, altura total mínima de 1 m. Aceita `open`. |
| fence | 1–24 intervalos entre montantes, travessa e corrimão. |
| walkway | 2–48 tábuas com pelo menos 6 cm. Guarda-corpos laterais incluídos na altura. Use `rails: false` para um tablado simples. |

`count` é o número inteiro de subdivisões indicado na tabela. Quando omitido,
o gerador escolhe a divisão padrão. A dimensão pode exigir mais subdivisões para
respeitar o erro vertical. Uma peça fora dos limites resulta em erro antes da criação
da cena. A resolução mínima dos volumes é 1 mm na horizontal e 1 cm na vertical.

A `seed` inteira de 0 a 4294967295 determina as variações de tonalidade na ordem
da receita. Em `floor` e `walkway`, `jitter` de 0 a 0,25 desloca juntas internas por uma
fração da largura nominal. Os extremos permanecem fixos. A variação usa uma segunda
sequência do gerador da engine, independente das cores. A largura mínima deve caber
mesmo na variação máxima.

## Uso pelo host

```js
import { buildArchitecture, planArchitecture } from '@travessia/engine/architecture'

// Opcional para auditoria sem GPU.
const estimate = planArchitecture(recipe)
const asset = buildArchitecture(recipe, {
  materials: { wood: sharedTimber },
  firstId: 501,
  limits: { colliders: 115 }
})
scene.add(asset.root)
for (const c of asset.plan.colliders) rigid.add(c)
characters.sync([...existingSolids, ...asset.plan.colliders])
// Ao retirar a cena, o host também encerra ou reconstrói os mundos que lhe pertencem.
asset.dispose()
```

O host inicializa o Rapier com `prepareCharacters()` e reserva IDs consecutivos
e espaço suficiente no mundo. Os descritores são caixas estáticas em coordenadas
mundiais. Incluem `y` na base, `height`, `halfX`, `halfZ`, `bottom` e `top`.
A rotação já está incorporada nas semiextensões. Não desloque a raiz visual isoladamente.
A posição física vem da receita. Para mudar portas e janelas, o host decide o estado
e reconstrói a configuração. Ações de jogo continuam sob a autoridade de
[worldInteractions](WORLD-INTERACTION.md). Não há comandos de interação no JSON.

Cada item em `plan.elements` informa `volume` em m³, `ports` com posição e normal,
`first` e `count` para recortar `parts` e `colliders` no mesmo intervalo.
O volume soma os prismas reais incluindo acabamentos, sem contar vazios.
As caixas amostram as alturas no centro de cada faixa. `maxError` mede o maior
desvio vertical entre superfície poligonal e caixa. Em rampas o limite é 4 cm,
em arcos, telhados e corrimãos inclinados é 6 cm. A caminhada depende do controlador
e do raio, altura e passo do ator. Os testes atravessam as quatro receitas no Rapier.

Até 64 elementos, 120 caixas e 2.400 triângulos por receita. `limits` pode reduzir
esses limites. O teto de 120 vale para todo o rigidWorld, incluindo outros corpos.
Os quatro exemplos são alternativas independentes. A comparação usa capturas do
mesmo Display, sem registrar os quatro projetos no mesmo mundo.

`palette` define cores #RRGGBB para `wall`, `stone`, `frame`, `metal`, `wood`, `tile` e
`glass`. Cada `bind` remapeia canais no elemento. O host pode fornecer materiais
Three por canal e ativar `vertexColors` para aproveitar a variação. O gerador agrupa
a geometria em até sete malhas. `dispose()` é idempotente e libera apenas malhas
e materiais criados pelo módulo. Materiais e mapas externos continuam com o host.

## Corte visual de construções em terceira pessoa

`architectureCutaway()` é um controlador de apresentação por vista. O host
registra apenas as instâncias de `buildArchitecture` e atualiza com a
câmera/personagem. Na ocupação real de um pavimento mantém o piso ocupado
e corta os elementos entre câmera e personagem; o pavimento superior
pode funcionar como teto. Fora da construção, quando sua superestrutura
oculta a personagem, conserva exclusivamente o piso/fundação de térreo
como referência da planta e oculta paredes, telhado, pilares, escadas
internas e pisos superiores daquela construção. A seção de planta
`kind:floor, level:0` inclui o embasamento, mesmo quando sua geometria é
um muro. Para receitas de catálogo sem metadados de pavimento, somente
os pisos do menor deck identificam o térreo; um galpão sem piso não ganha
piso fictício. Uma linha de visão livre restaura a construção inteira.

Cercas, rampas e passarelas independentes não são ocultadas nem disparam
o corte de uma casa, ainda que empacotadas na mesma receita de catálogo.
Outras entidades do mundo não são pesquisadas ou ocultadas. Veredas
ainda não tem mobília de interior; futura mobília precisa de vínculo
explícito à construção para participar do corte. Não classificar itens
soltos por proximidade, nem ocultar árvores, plantações ou objetos externos.
O mecanismo não altera materiais, colisores, navegação, autoria ou save.
