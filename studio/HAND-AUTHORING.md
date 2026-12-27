# Studio · Gestos

Abra Gestos ou acrescente `?view=hands` ao HTML offline. O exemplo
inicial pode ser reaberto pelo seletor Composições. O rascunho mantém até 64 alterações locais. **Salvar no projeto** cria uma revisão no histórico da cena. **Voltar à cena** preserva a seleção. Em **Receitas do projeto**, escolha o gesto e vincule ao jogador ou a um humano. **Editar** reabre o mesmo documento. Trocar de aba libera os rigs,
sem editar entidades, iniciar o mundo, mover a câmera do jogo ou avançar
a física. O player de teste é uma página independente.

## Criar sem código

1. Escolha **Nova**, digite um ID curto com letras minúsculas e hífens e defina a revisão. Uma área vazia ainda não é uma sequência exportável.
2. Pesquise pelo nome ou filtre por categoria. Clique em um gesto para inserir no cursor. A primeira pose só de dedos ganha uma faixa explícita de punho para ficar visível em primeira pessoa. Essa faixa é editável e pode ser removida.
3. Arraste um bloco para deslocá-lo ou sua borda direita para redimensioná-lo. As duas representações de um clipe bimanual ficam vinculadas. Também é possível editar os números, ou usar setas e Shift + setas no bloco focado. O deslocamento é de 0,05 s. Use Zoom para sequências longas.
4. Para manter a trama, aplique **Entrelaçar dedos**, posicione o cursor perto do final e insira **Elevar indicadores entrelaçados** sobre o trecho. A máscara inicial já restringe a camada aos indicadores. No inspetor, o nome do dedo alterna suas três juntas e os números alternam juntas individuais. Restaurar recupera os canais do gesto. A última junta não pode ser desmarcada.
5. Ajuste intensidade, prioridade, duração, velocidade, entrada e saída. A régua usa segundos de composição. O relógio mostra o tempo real no ritmo global escolhido. Evite cortes secos entre poses diferentes. Se uma edição deixar um marco fora da sequência, reposicione ou remova o marco primeiro.
6. **Criar pose** permite escolher uma base e ajustar várias articulações. A pose fica em Minhas poses. Insira-a pelo catálogo. A engine valida os limites combinados antes de aceitá-la. Composição livre pode gerar interpenetrações. Revise com Detalhe, Ângulo e os dois modelos. O entrelaçamento é parcial e não simula forças. O exemplo inclui uma faixa de repouso dos dedos com prioridade −2 para que as transições usem uma base conhecida. Ela aparece no JSON e pode ser substituída no editor. Em Apontar, a última junta do dedo médio fica com a base para dar passagem ao polegar durante a saída.
7. Clique na régua para navegar e use **＋ Marco** para nomear uma posição. Um clique no marco posiciona o cursor. Duplo clique ou Enter permite editar e excluir. Arrastar o cursor não dispara marcos. **Cancelar** ou Esc libera as mãos gradualmente sem descartar a edição. A seta de retorno volta ao início. Repetir inicia outra passagem.
8. **Fixar A** guarda uma referência temporária. Edite B e alterne em A / B. Desfazer e refazer também respondem a Ctrl Z e Ctrl Shift Z fora dos campos.
9. **Registrar** persiste uma revisão no armazenamento local do navegador. Escolha outra revisão para manter o original. O suporte a armazenamento em file:// depende do navegador. **Salvar JSON** grava um arquivo portátil e **Importar** valida antes de substituir a edição. Os catálogos 1.0.0 e 2.1.1 podem ser referenciados no [formato 1](../engine/HAND-SEQUENCE.md). O antigo formulário experimental não é esse formato.

## Integração e verificação

- A aba isolada usa os pontos públicos de mãos, humanos e apresentação. O único dado permitido fora das fontes públicas no build é o arquivo específico do exemplo. Nenhum novo acesso a jogos foi concedido.
- O pacote de controles usa o PresentationDirector de #135. A página independente importa o JSON, liga a mesma composição a dois rigs e oferece reserva de mãos por ocupação. É possível abrí-la após `node tools/build-hand-player.mjs`.
- Execute `npm test`, `npm run build`, `node tools/build.mjs --test` e `node tools/build-studio.mjs --test`. Com CHROME_BIN apontando para o Chromium, rode `node tools/studio-hands-browser.mjs` e `node tools/hand-player-browser.mjs`. O primeiro cria do zero, arrasta, redimensiona, compara, salva, reabre e verifica os pixels do segundo consumidor em oito posições, incluindo busca inversa.
- `node tools/benchmark-hand-sequence.mjs` mede só a amostragem dos dois rigs após aquecimento. O teste em tests/hand-pairs.test.mjs avalia as duas superfícies e os pares de dedos de cada mão da sequência incluída a 60 Hz. Não existe validação universal de colisões em tempo real para poses novas.
