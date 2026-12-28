# Inspeção nativa de comportamento (P2 / #140)

O Studio já possui diagnóstico de navegação Recast/Detour, geometria derivada dos colisores reais, consulta LOS e memória do `createAgentBrain` (`navigation.js`, `navigation-panel-ui.js`, `navigation-overlay.js`). A nova inspeção complementa esse diagnóstico com fatos do **NPC real que está jogando**, não com uma segunda simulação ou um observador de teste.

1. Abra uma cena com NPCs e receitas de comportamento vinculadas; Jogar.
2. Pause usando o transporte normal do Studio. O botão **NPC · Inspecionar** torna-se habilitado.
3. Abra o Console temporário, expanda a inspeção, escolha o ID do ator e capture o estado naquele passo. Estado/motivo, percepção e fonte ficam visíveis na altura normal; role ou use o divisor do Console para ver toda a memória, meta solicitada e histórico.
4. Retome ou pare normalmente. A gaveta original do editor volta sem alterar suas preferências de layout. Exportar não inclui essa interface.

O host usa a porta tipada existente, com IDs de atores ativos e uma consulta somente leitura de `behavior.inspect()` ao passo pausado. O retorno é uma cópia, nunca uma referência ao estado. Não há tick adicional, chamada LOS adicional, feedback, ação física, alteração da receita ou memória persistida. A inspeção apresenta a memória da última posição realmente observada, não a posição atual de um alvo oculto; o histórico é o buffer limitado nativo de 32 entradas. O NPC permanece dentro das capacidades estacionárias existentes — não é implementação de patrulha, steering, navegação autônoma ou combate.

## Provas locais privadas

Base exata `182620d`. Testes CPU focados 13/13 no recorte funcional: atores independentes, A/B 180 passos com e sem inspeção (intents e contagem real LOS iguais), bloqueio por parede Rapier, expiração da memória, cópia sem alteração do autorado, navegação Detour e preservação de layout/preferências. Rota Detour 21,8995 m versus direta 16 m, atravessada pelo host físico. Após o ajuste somente de apresentação, 4/4 focados.

Primeira prova nativa de `c60d079` encontrou o Console ativo, mas painel ausente devido à ordem entre `workspace-ready` e a montagem do shell; timeout em `locator('#lab-behavior-trace')`, GL/JS/HTTP vazios. A correção na porta tipada elimina a dependência de ordem DOM. Nenhum gate foi removido.

Prova completa no Studio comum local `3af0b28`, SHA256 HTML `0b977031d18c1eeb59bb6c3ec389adbebdfb4cb1c8f57ff49de4f3070515c7a6`: importação real, jogador real, pausa explícita, captura repetida do ator1 no mesmo passo21 (visão atual Z7, idade .02s), ator2 no passo21 sem pista, tecla S confiável, passo66 última pista Z8.86 idade .27s, passo354 repouso sem memória após transição no350, stop restaura gaveta Animação, documento save/reopen idêntico, exportado offline não possui inspector e executa o mesmo comportamento. Zero erros GL/JS/HTTP. Receipts e capturas em `dist/behavior-trace-proof` (não assets de jogo).

Ajuste final estritamente visual: controls compactos, estado/percepção/evidência no topo, linhas roláveis. SHA256 HTML `98e61a177076f921e15888893b7bd676ce2cdd90f879b1918665de2e89144a12`. Nova prova nativa direcionada: recebidos passo17 exato de ambos atores e três campos realmente dentro da área visível padrão 1440×900; scroll mostrando memória e transição (capturas em `dist/behavior-trace-compact`), zero GL/JS/HTTP. Sem alterações no runtime após a prova completa. Ambos builds Studio usaram payloads locais prévios Divina/Titanic, cujos conteúdos não foram exercitados nesta prova; não é gate completo de todos os jogos.

Comando reproduzível (dependências oficiais já instaladas e jogos locais compilados):

```sh
node --import ./tools/test-physics.mjs --test --test-concurrency=1 tests/studio-behavior-trace.test.mjs tests/studio-behavior-authoring.test.mjs tests/studio-navigation.test.mjs tests/studio-navigation-panel.test.mjs tests/studio-workspace-port.test.mjs studio/workspace/model.test.mjs
node tools/build-studio.mjs
CHROME_BIN=/path/to/chromium node studio/workspace/behavior-trace-browser.mjs
# somente prova visual compacta
TRACE_SCREENSHOT_ONLY=1 PROOF_DIR=dist/behavior-trace-compact CHROME_BIN=/path/to/chromium node studio/workspace/behavior-trace-browser.mjs
```

Não publicado, sem integração/CI geral ou promessa de conclusão integral da #140.
