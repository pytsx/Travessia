# Expressão facial v1

A camada de apresentação é opcional. O dono do ator escolhe uma intenção visual, nunca uma regra. Após a pose normal, chame `step` no lugar de `features.animate` para esse rosto. Ele reutiliza o piscar e a mandíbula do próprio `rig.face`. Não altera a mira, a cabeça, o corpo, o mixer ou o áudio.

```js
import { createFacialPresentation } from '@travessia/engine/facial'

const face = createFacialPresentation(features)
const request = face.express('focus', { x: 2, y: 1.6, z: 5 }, 2)
face.step(dt, { time, lod: 'near', reducedMotion })
face.cancel(request) // continua recebendo step até voltar ao repouso
// Ao remover o ator, chame face.dispose() antes de liberar a geometria.
```

## Contrato

`facialRecipe` valida, copia e congela o JSON. `play` aceita o mesmo formato e devolve um identificador cancelável. Até oito camadas simultâneas por rosto, prioridade crescente de 0 a 99, desempate em ordem de chamada. `mix` interpola só os canais declarados pela pose e pela máscara. `add` soma antes dos limites. `neutral` permite atenuar um subconjunto. `neutralize()` libera as camadas e `neutralize(true)` limpa imediatamente. A aplicação deixa de fornecer fala quando a interrompe. A camada não executa sequências nem emite eventos de jogo.

```json
{
  "version": 1,
  "layers": [
    { "emotion": "sadness", "duration": 3, "intensity": 0.7, "fadeIn": 0.25, "fadeOut": 0.4 },
    { "emotion": "doubt", "priority": 2, "blend": "add", "mask": ["asymmetry"], "duration": 1.3 },
    { "emotion": "neutral", "mask": ["yaw", "pitch"], "target": {"x": 1,"y": 1.6,"z": 3}, "attention": 0.8 }
  ]
}
```

Tempos em segundos, duração total de 0,05 a 120, intensidade e atenção de 0 a 1. O alvo é um ponto fixo em coordenadas de mundo, convertido no espaço do suporte após a pose. Alvo atrás dos olhos retorna ao centro. Limites conservadores de apresentação em radianos (±0,38 horizontal e ±0,24 vertical), elevação das sobrancelhas entre −3 e +5 mm no modelo, inclinação até 0,095 rad. Todas as expressões e formas estão em `src/facial-catalog.json`. Os valores de `step` são intenções normalizadas em um objeto reutilizado. Consulte `capabilities` para saber o que de fato se move.

## Auditoria e limites

### Fala com expressão na cabeça procedural

O Studio e a Divina Comédia usam o mesmo texto para gerar o áudio e os marcadores de visema. A
faixa de fala amostra os canais orais no relógio do áudio e alcança a pose
no instante do marcador. A transição começa até 18 ms antes e ocupa no
máximo metade do intervalo anterior. O visema de P, B e M mantém a mandíbula
fechada e aplica pressão labial enquanto o sorriso e as bochechas continuam
ativos. A entrada sem marcadores mantém o controle por amplitude.

Na Divina, falas da campanha e falas sintetizadas sob demanda usam o
instante de início e a taxa de reprodução da fonte de áudio. O personagem
que está falando pode manter um sorriso, atenção ou dor durante a fala.
Na fábrica de corpos da Divina, três segundos de inatividade liberam a pose
de repouso animada. A prévia alterna expressões, uma risada sintetizada e
uma frase curta. A interação interrompe o som imediatamente e suspende a
animação automática. As poses selecionadas e os controles manuais de
expressão continuam disponíveis.

O corretivo procedural da mandíbula concentra a abertura abaixo da linha
da boca, com transição na direção do queixo e das bochechas. A aparência do
interior acompanha essa abertura por sombreamento na superfície. A malha tem
uma superfície contínua, sem cavidade oral ou bordas independentes para medir
o contato físico dos lábios.

A comparação entre forma de repouso e correção por pose segue a distinção
descrita no SMPL (figura 3). O teste de influência local segue a questão
levantada pelo STAR sobre deslocamentos distantes da articulação (figuras 1
e 2). Os corretores faciais são definidos sobre a geometria da Travessia.

O teste automatizado usa a mesma frase sintetizada em três receitas faciais,
com e sem sorriso. Verifica cinco intervalos de fechamento, a chegada ao
visema no instante do marcador, a independência em relação ao passo da
animação, a abertura na vogal e o retorno ao repouso. O teste valida a
sincronia com os marcadores do sintetizador. A avaliação fonética com voz
humana anotada e a medição visual de oclusão exigem uma amostra própria.

- Quaternius Superhero Standard, [CC0 e hashes](licenses/Quaternius.txt). Arquivos empacotados masculino e feminino com 65 ossos cada, 7.281 e 7.376 vértices antes da otimização, respectivamente. Nenhum osso de olhos, pálpebras, boca ou mandíbula e nenhum morph facial de autoria original no pacote.
- Os olhos são anexos da engine. A pupila acompanha o olhar. Piscar e semicerrar reutilizam a redução vertical existente do olho (`legacy-scale`), sem pálpebras articuladas. O anexo de sobrancelhas inclui cílios. Apenas nos dois perfis auditados, dois desenhos adicionais separam triângulos rígidos, compartilhando as posições e normais intactas. Desative com `{brows:false}`.
- Corpo com cabeça inteira, como no Titanic, não oferece mandíbula. No perfil recortado, combine `fittedOutfit(...,{...,fullHead:false})` e `rig.face({skin,hair})` para reutilizar o morph de deslocamento inferior da engine. A boca continua fechada, sem cavidade ou contorno articulado dos lábios. Sorriso, tristeza e outras expressões são parciais. Nenhuma bochecha ou lábio é criado. Um ativo que já possua morphs pode ligar `{morphs:{smile:{mesh,name:'Smile'}}}`, também para frown, cheek, press, round e stretch.
- `speechTrack(buffer,{offset,duration,markers})` recebe áudio já decodificado e pares [segundo relativo, visema]. Consulte a função retornada com o relógio do áudio e passe o resultado em `step(dt,{speech})`. A energia do primeiro canal modula a abertura e os marcadores selecionam a forma. Sem marcadores há só amplitude. Outra fonte pode fornecer `{level,viseme}` ou apenas `{level}` diretamente do medidor existente. A fala tem precedência oral e a pausa pertence ao chamador. O chamador fornece os marcadores e as expressões.
- `lod:'far'` restringe a saída a fechamento e mandíbula após a transição. `'hidden'` e `reducedMotion:true` restauram repouso uma vez, avançam expiração e ignoram fala. Para evitar o piscar automático, passe `{autoBlink:false}` na criação.
- `node --test tests/facial.test.mjs` mede CPU em lotes após aquecimento, sem renderização. Limites locais de mediana por ator de 0,25 ms próximo com oito camadas e 0,05 ms oculto. Não mede GPU nem garante FPS.
