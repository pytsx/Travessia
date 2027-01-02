# Fábrica de corpos da Travessia

O [piloto de ombros e braços](anatomy/README.md) usa a base científica v0.2. Ative-o em **Receita → Ombros e braços**. Os [resultados A/B](anatomy/provas.md) incluem as diferenças físicas e o custo de geração.

Na Divina, abra **Editar corpo** junto ao nome do perfil em Campanha, Modo livre ou Mundo aberto. Durante a partida use **Esc → Editar corpo**. Os dois caminhos usam o mesmo editor no canvas do jogo. Antes de entrar, ele monta a região do perfil, inicialmente a Selva. Na pausa, o mapa, a posição e o tempo da partida são preservados. O editor oculta o jogador enquanto usa um modelo temporário criado pela mesma fábrica, com o corpo, a roupa e o equipamento do jogador. As luzes de edição acompanham a câmera e são removidas ao sair. A edição fica em uma prévia até **Aplicar corpo**. Cancelar ou fechar com Esc descarta o rascunho. A edição inicial entra no salvamento quando o jogo começa. Durante a pausa, só o modelo do jogador e os efeitos ligados a ele são recriados. O salvamento usa o mecanismo normal do perfil.

Para inspecionar fora da partida, execute `node tools/build-body-lab.mjs`, abra `output/fabrica-de-corpos.html` e edite diretamente no canvas. Para comparar com a superfície antiga dos jogos, feche o editor ou abra o arquivo com `?comparar`. Use o mouse para girar, a roda para aproximar e os atalhos de câmera para examinar corpo, rosto, mãos e pés. O laboratório isolado usa roupa esportiva para conferir a silhueta.

## Aparência e roupa

- **Traços** ajusta largura do rosto, queixo, distância e inclinação dos olhos, arco das sobrancelhas, tamanho e abertura das orelhas. **Aparência** oferece cinco penteados e cores de cabelo, pele e íris.
- Na Divina, **Roupa** alterna entre túnica de peregrino, traje de viagem e veste cerimonial. Cada parte tem amostras e seletor de cor para tecido, forro e acabamento. Manto e capuz podem ser ativados separadamente. O capuz oculta o penteado e preserva a escolha.
- **Gerar** e **Sortear** mantêm a roupa e variam o corpo e a aparência.

## Escultura no canvas

Escolha **Rosto**, **Tronco**, **Mãos** ou **Pés** para aproximar a câmera. Dois cliques na cabeça também abrem a vista de rosto. Em telas pequenas, toque no ícone de pincel para abrir o painel **Escultura**.

- Passe o cursor pela pele. O quadriculado acompanha a superfície e perde intensidade até a borda de influência. **Simetria** exibe e aplica a edição dos dois lados. Desative-a para esculpir só um lado.
- **Grade** alterna entre **Fina**, **Média** e **Ampla**. A ampla é o padrão. Ela exibe menos linhas, preservando os vértices e a precisão do pincel. **Raio** controla o alcance real. Ajuste com **Shift + roda** ou com as teclas de colchetes.
- Em **Volume**, arraste para cima para expandir e para baixo para reduzir. **Mover** acompanha o gesto no plano da câmera. **Atenuar** reduz os ajustes locais anteriores. Segure **Shift** durante o arrasto para um ajuste mais delicado.
- Arraste o fundo ou use o botão direito para girar. A roda aproxima e afasta. **Ctrl + Z** desfaz e **Ctrl + Y** refaz.

## Camadas e proporções

Use **Proporções** ao lado de Desfazer e Refazer. Em **Corpo** a régua divide a altura pelo comprimento da cabeça, do topo do crânio ao queixo. O cabelo fica fora da medida. Em **Rosto**, as linhas passam pelos pontos de referência da cabeça, dos olhos, do nariz, da boca e do queixo. Gire o personagem para conferir o perfil. As medidas são da pose de referência. Para conferir as articulações, ative também **Esqueleto**.

Os desenhos de oito cabeças orientam a construção. A Travessia usa de 7 a 8,25 cabeças e envergadura entre 92% e 108% da estatura como limites artísticos para personagens adultos. Os valores são decisões do projeto. A [referência de desenho de figura](https://navytribe.com/wp-content/uploads/2015/11/navedtra-14333.pdf#page=142) explica a unidade da cabeça. O [guia de antropometria da NASA, seção 4.3.3](https://www.nasa.gov/wp-content/uploads/2023/03/human-integration-design-handbook-revision-1.pdf#page=58) discute os limites de combinar medidas isoladas.

1. A fábrica determina a escala do crânio, a abertura dos ombros e da pelve e as proporções entre os segmentos. Resolve braços e pernas em pares antes de construir as matrizes de repouso.
2. Os relevos da estrutura óssea, da musculatura e do tecido macio são campos de deslocamento na mesma topologia. As contribuições passam pela mesma transformação da pele e das roupas. O tecido macio atenua o relevo muscular e ósseo.
3. A fábrica aproxima as medidas de cintura, peito, abdômen e pelve dos intervalos admitidos com transições suaves entre seções. As pinceladas são limitadas pela variação de deslocamento entre vértices vizinhos. A pintura, os olhos e os cabelos acompanham o modelo.
4. A última verificação mede a superfície e as juntas já transformadas. Se necessário, reduz o efeito da escultura e depois a amplitude das características. Uma combinação que continue inválida é recusada.

A API exporta `proportionLimits` e `proportionFault` em `@travessia/engine/body-factory`. Consulte `source.physics.proportions` para as medidas normalizadas, `source.tissues` para os pesos dos campos e `source.adjustments` para as correções. A receita conserva a intenção dos controles e a recompilação determinística refaz os ajustes.

## Receita versão 1

```json
{
  "version": 1,
  "model": "woman",
  "seed": 817,
  "body": {
    "height": 1.72,
    "age": 42,
    "upperArmLength": -0.35,
    "muscle": 0.76,
    "fat": 0.48,
    "jaw": -0.16
  },
  "look": {"style": "fringe", "hair": "#bd9055", "earSize": -0.15},
  "outfit": {"cut": "travel", "fabric": "#274e74", "lining": "#322541", "trim": "#d4d8dd", "hood": false, "cape": false}
}
```

`model` aceita `man` ou `woman`. A semente é um inteiro de 0 a 4294967295. Cada campo omitido usa uma sequência determinada pelo próprio nome e pela semente. Sem semente, campos omitidos recebem o padrão da base. **Gerar** refaz as escolhas a partir da semente informada. **Sortear** escolhe outra. A exportação inclui todos os controles para reproduzir também os ajustes manuais.

| Região | Parâmetros |
| --- | --- |
| Estatura e idade | `height` de 1,48 a 2,12 m, `age` de 18 a 85 anos |
| Proporções | torso, shoulderSpan, hipSpan, upperArmLength, forearmLength, thighLength, shinLength |
| Composição | mass, fat, muscle |
| Tronco | shoulders, chest, waist, belly, hips, glutes |
| Membros | upperArms, forearms, thighs, calves |
| Rosto | jaw, cheeks, noseWidth, noseProjection, lipWidth, upperLip, lowerLip |

Os demais parâmetros variam de −1 a 1. A idade modula os tecidos e o relevo facial em personagens adultos. Os valores físicos são estimativas para simulação.

O campo opcional `look` aceita `style` (sweep, crop, fringe, curl, shaved), cores `skin`, `hair` e `iris` e os controles `faceWidth`, `chin`, `eyeSpan`, `eyeTilt`, `brow`, `earSize` e `earFlare` de −1 a 1. O campo opcional `outfit` guarda corte (pilgrim, travel, ceremony), cores e os dois acessórios do exemplo. As cores usam seis dígitos hexadecimais precedidos por #.

O campo opcional `sculpt` guarda até 96 gestos em ordem de aplicação. Cada gesto armazena o centro `at` e o deslocamento `delta` como vetores de três componentes em metros no espaço de referência, o raio `radius` de 0,006 a 0,160 m, a simetria `mirror` e a atenuação `erase` de 0 a 1. A prévia usa a mesma influência que o corpo salvo. As regiões dos olhos, sobrancelhas, topo da cabeça e contato dos pés têm proteção gradual. **Gerar** e **Sortear** iniciam uma nova receita sem os gestos anteriores.

## Uso em outro jogo ou no Studio

```js
import { bodyRecipe, fitCharacter } from '@travessia/engine/body-factory'
import { openBodyEditor } from '@travessia/engine/body-editor'
import { humanCharacter, fittedOutfit } from '@travessia/engine/humans'

const recipe = bodyRecipe({seed: 817, model: 'woman', body: {height: 1.72}})
fitCharacter(player, recipe, library)
const rig = humanCharacter(parent, library, gameSpec, {recipe})
fittedOutfit(rig, rig.source, colors)
rig.face({hair: colors.hair})

openBodyEditor({
  library, initial: recipe,
  onApply(next, physics) {
    // O host controla a troca do ator renderizado e o salvamento.
    replacePlayer(next, physics)
  }
})
```

A biblioteca fornece os clipes do host. `humanCharacter` aceita a receita por ator ou em `gameSpec.character.bodyRecipe`. `spawnCharacter` lê a mesma configuração ou `position.bodyRecipe`. `fitCharacter` atualiza o raio e os dados de simulação de um ator existente. Use `rig.source.physics` para medidas, `rig.clips` para as animações ajustadas e `rig.source.fitPoint(x,y,z)` para pontos de roupa em coordenadas da pose T. Guarde somente a receita no perfil. Trate a geometria, os índices e os dados de referência em cache como somente leitura.

O caminho antigo `createHumanBody(source, shape)` e a opção `character.body` continuam aceitando os 19 controles originais de superfície com rig fixo. A receita v1 tem prioridade e usa a topologia procedural mesmo quando a biblioteca do jogo também contém malhas nativas. O editor está integrado à Divina e ao laboratório. Outros hosts podem adotar a API sem migrar os personagens antigos.

## Construção e limites

- A referência procedural usa o esqueleto humano em metros e pose T. O tronco, a cabeça, as orelhas, as mãos e os pés formam uma única superfície fechada. As duas bases compartilham os índices. Olhos, sobrancelhas e acessórios são renderizados separadamente. A divisão para animação da fala reaproveita vértices da mesma superfície.
- As influências de cada região atuam na posição de referência. A composição modera o volume quando os membros são curtos, controla o deslocamento medial das coxas e transforma os pontos anatômicos e as juntas no mesmo espaço. A pele é repesada nos cotovelos, quadris e joelhos. A correção no shader recupera parte do raio perdido na flexão.
- O volume e o centro geométrico vêm da integração dos triângulos orientados. A distribuição de massa usa raios medidos na pele e comprimentos dos segmentos. A cápsula de locomoção acompanha altura e largura. O controlador articulado lê as massas e raios estimados. Os painéis da túnica, os encaixes e o cabelo curto acompanham a forma de repouso. Peças rígidas e tecidos separados ainda podem atravessar a pele em poses extremas.
- O compositor verifica equilíbrio, massa, separação e proporções. `source.correction` indica a maior correção relativa aplicada ou zero quando nenhum limite foi acionado.
- A implementação é própria. [SMPL](https://smpl.is.tue.mpg.de/) e os [alvos de deformação do MakeHuman](https://static.makehumancommunity.org/mpfb/docs/assets/concept_targets.html) foram consultados como referências conceituais. Nenhuma malha, textura ou tabela de coeficientes desses projetos foi incorporada.

## Verificação

```sh
node --import ./tools/test-physics.mjs --test tests/body-recipe.test.mjs tests/body-look.test.mjs tests/body-proportions.test.mjs tests/body-factory.test.mjs tests/body-sculpt.test.mjs
node tools/validate-body-factory.mjs 2000
node tools/build.mjs --test divina-comedia
node games/divina-comedia/tests/body-editor-browser.mjs
```

O teste de navegador aceita `CHROME_BIN` com o caminho do Chrome. O validador verifica a conectividade da referência, os pesos, a massa, as articulações e amostras da pele em oito movimentos por semente. A separação é testada por aproximações dos membros. Isso não certifica ausência de toda interseção entre triângulos nem a naturalidade artística de cada pose.
