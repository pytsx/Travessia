# Studio · Corpo inteiro

Abra o link **Corpo inteiro** no cabeçalho do Studio, ou abra
`studio.html?view=body`. O link abre outra aba para manter o mundo em edição.
Escolha **Transporte**, **Equilíbrio**, **Gestos sociais**, **Posturas** ou
**Apoio e força**. A prévia é independente das campanhas.

- Clique numa etapa para ir ao meio dela. Use a barra para buscar outra fase.
  Reproduzir, Pausar, Esc e Início controlam a apresentação. Buscar recria
  apenas o ensaio isolado e repete os passos físicos até o ponto escolhido.
- **A** amostra os clipes nativos com locomoção e pés. **B** acrescenta a
  composição corporal, IK de palma e gestos. As duas opções usam as mesmas
  decisões da simulação, inclusive o movimento da maleta. A maleta pode
  parecer flutuar em A. O recorte nativo 1P e a câmera 3P observam o mesmo
  esqueleto. O seletor de manequim é uma preferência local de visualização.
- Edite a receita e use **Aplicar JSON**. **Adicionar** anexa a ação, com
  duração e intensidade. A lista e o editor mostram o conteúdo que **Salvar
  JSON** exporta. **Abrir JSON** recompila e valida o documento sem executar
  código. Os parâmetros de clipe, lado, prioridade, alvo e transição seguem
  [o contrato da engine](../engine/BODY-ACTIONS.md).
- O campo adicional walk pertence ao ensaio. Cada intervalo contém início
  e fim em segundos e velocidade em metros por segundo. A cápsula recebe
  deslocamento solicitado no eixo do percurso. O controlador resolve o real.
  TimedSequence fornece o tempo, Rapier e worldInteractions avançam a 60 Hz.
  Os únicos alvos do ensaio são seat (apoio) e case (alça). Uma receita
  personalizada precisa respeitar a ordem de aquisição e alcance. É possível
  combinar ações sociais e reações com um contato. O host permite uma única
  interação física por ator a cada instante.
- A maleta é uma caixa dinâmica com massa de 1 kg, sem giro livre. Ao pegar,
  o host aplica força limitada em direção ao ponto de transporte. Ao soltar,
  cessa a força. A animação lê a posição física resultante. O encaixe da
  palma mede a distância ao centro da alça e não simula colisões dos dedos.
- Execute `npm run build` e `CHROME_BIN=/caminho/do/chrome npm run e2e`.
  O teste offline exporta, altera e reabre a receita, verifica as duas
  câmeras e compara o estado físico, os commits e os pixels A/B. Os quatro
  renders ficam em `dist/body-proof`.
