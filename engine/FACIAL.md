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

A Divina e o Studio usam a saída de durações do mesmo grafo Piper Faber que
produz o áudio. O worker verifica se a soma dos quadros de 256 amostras a
22.050 Hz reproduz exatamente o tamanho do PCM. Acentos, intervalos e
pontuação entram nessa conta. Os ditongos têm uma subdivisão estimada.
Para P/B/M e F/V breves, o contato pode começar na segunda metade do
fonema anterior. O compositor interpola até 55 ms antes do alvo e conserva
o fechamento na troca de vogal. O áudio continua inteiro em uma fonte.

Na Divina, o tempo de leitura é `(currentTime-start)*rate`. No Studio é o
tempo do mixer, com taxa unitária. `speechTrack` com `phonetic:true` usa
a forma do fonema para definir abertura, contato labiodental e língua.
A energia modula a abertura de vogais em até 11%. As demais camadas
preservam o sorriso, o olhar, a piscada e as sobrancelhas. A fábrica
continua com prévia automática após três segundos de inatividade. Ao
interagir, o usuário interrompe a fala e volta à edição manual.

A fábrica preserva a superfície fechada usada nas medidas físicas. A pele
renderizada separa os triângulos incidentes na fissura labial, conserva as
comissuras e compartilha o contorno deformado com a mucosa. O interior é
uma malha ligada ao mesmo esqueleto, com duas arcadas de oito coroas visíveis
e uma língua com elevação da ponta. O giro mandibular combina seno e
cosseno em dois canais existentes. A arcada superior permanece fixa.
`oralLandmarks` centraliza as estimativas em metros para substituição
futura por marcos medidos. A posição do eixo é uma estimativa proporcional.

[Provas de áudio e vídeo](../docs/voz-neural/README.md) e
[testes de superfície](../tests/oral-anatomy.test.mjs) complementam os testes
do compositor com distância entre bordas, contato dentário, raios através da
abertura e interseções de triângulos nas poses amostradas.

- Quaternius Superhero Standard, [CC0 e hashes](licenses/Quaternius.txt). Arquivos empacotados masculino e feminino com 65 ossos cada, 7.281 e 7.376 vértices antes da otimização, respectivamente. Nenhum osso de olhos, pálpebras, boca ou mandíbula e nenhum morph facial de autoria original no pacote.
- Os olhos são anexos da engine. A pupila acompanha o olhar. Piscar e semicerrar reutilizam a redução vertical existente do olho (`legacy-scale`), sem pálpebras articuladas. O anexo de sobrancelhas inclui cílios. Apenas nos dois perfis auditados, dois desenhos adicionais separam triângulos rígidos, compartilhando as posições e normais intactas. Desative com `{brows:false}`.
- A cabeça estática do Titanic não ativa o articulador. Use `rig.face({skin,hair})` com o corpo recortado ou passe também `mesh` para articular uma pele procedural inteira. Ativos externos com morphs próprios podem fornecer `{morphs:{smile:{mesh,name:"Smile"}}}`.
- `speechTrack(buffer,{offset,duration,markers})` recebe áudio já decodificado e pares [segundo relativo, visema]. Consulte a função retornada com o relógio do áudio e passe o resultado em `step(dt,{speech})`. A energia do primeiro canal modula a abertura e os marcadores selecionam a forma. Sem marcadores há só amplitude. Outra fonte pode fornecer `{level,viseme}` ou apenas `{level}` diretamente do medidor existente. A fala tem precedência oral e a pausa pertence ao chamador. O chamador fornece os marcadores e as expressões.
- `lod:'far'` restringe a saída a fechamento e mandíbula após a transição. `'hidden'` e `reducedMotion:true` restauram repouso uma vez, avançam expiração e ignoram fala. Para evitar o piscar automático, passe `{autoBlink:false}` na criação.
- `node --test tests/facial.test.mjs` mede CPU em lotes após aquecimento, sem renderização. Limites locais de mediana por ator de 0,25 ms próximo com oito camadas e 0,05 ms oculto. Não mede GPU nem garante FPS.
