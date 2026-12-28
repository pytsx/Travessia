# Guarda Dízimo — piloto experimental do corpo articulado (#298 / #299)

**NÃO MESCLAR ou ativar em produção.** Esta revisão é uma bancada com a Divina real, não uma solução de recuperação aprovada. Somente o Guarda Dízimo designado (Aqueronte livre id 0 / campanha id 100, nunca proxy da ponte) recebe o sistema com `?dizimo-body=1` no HTML de teste. Demais guardas mantêm KCC e efeitos de combate anteriores. O controlador de recuperação de #298 é mantido íntegro; esta revisão só integra o host, extrai a calibração compartilhada e fornece a porta de movimento/adoção de heading. Nenhum segundo KCC ou avanço artificial após queda.

## Reprodução local (Windows PowerShell)

```powershell
npm ci
node tools/build.mjs --test --voice-fixture divina-comedia
# Browser Chromium configurado no seu ambiente; não é preciso alterar o jogo.
$env:DIZIMO_PILOT_ONLY="1"
$env:DIZIMO_CASE="drySame"
$env:SNAP_DIR="dist/dizimo-298-dry-same"
node games/divina-comedia/tests/dizimo-brasa-browser.mjs
$env:DIZIMO_CASE="drySeed"
$env:SNAP_DIR="dist/dizimo-298-dry-seed"
node games/divina-comedia/tests/dizimo-brasa-browser.mjs
```

O teste usa um Chromium nativo com a Divina compilada e registra HP/custo, eventos, pose, contato, profundidade em água, dono físico, juntas e KCC em todos os 1.000 ticks. O guarda permanece onde a campanha o gerou; o observador é colocado em posição de prova e executa a ação real Brasa. O teste **falha** no retorno ao KCC e deixa `report.json` + quadros reais no diretório acima. Não tratar a falha como autorização para devolver posse forçadamente. Para experimentar manualmente, abra `dist/test-index.html?dizimo-body=1` em navegador local, escolha Modo livre, capítulo Aqueronte e procure o Guarda Dízimo. O HTML de teste usa dublagem de fixture; para a voz real, execute `node tools/build.mjs --test divina-comedia`.

## Resultados #298 exatos

| Caso | Seed | Observador relativo ao guarda | Movimento pré-impacto | Impulso | Água | Recuperação |
| --- | --- | --- | ---: | ---: | ---: | --- |
| drySame | 234891 | (+3,5,−4) m | 2,4465 m/s | 110,56 N·s | 0 m | 0 retornos/1000 ticks |
| drySeed | 234898 | (+3,5,+4) m | 2,45158 m/s | 110,56 N·s | 0 m | 0 retornos/1000 ticks |

Ambos HP90→54, custo12, cooldown0,4s, um projétil, uma aquisição física e 14 juntas durante posse do Rapier, nenhuma chamada KCC durante posse dinâmica, GL/requests/page errors zero. A posição inicial do guarda é (-7,2,8,8). Primeira direção solicitada (-0,263715,+0,321730) m; segunda (-0,274104,-0,312927) m. Primeira transferência começa tick233, margem−0,292m inclinação1,520rad, recenter1, termina bloqueada tick650 após 7,983s. Segunda começa tick344, margem−0,347m inclinação1,079rad, bloqueada tick649. Nenhum caso chegou à extensão/return. O problema existe em terreno seco, não é água. A marcha do jogo é mais rápida que os 1,55 m/s da matriz publicada no Studio; não presumimos causalidade exclusiva de velocidade. A variante em água permanece um problema separado. Browser de ponte e morte são testes futuros, ainda não homologados nesta revisão.

O arquivo HTML experimental normal entregue separadamente é apenas uma cópia executável de avaliação, habilitada para o Dízimo; menu normal→Aqueronte foi verificado offline GL0, sem window.lab e sem query. A branch não habilita o piloto em build normal e não deve ser mesclada enquanto a recuperação falhar.
