# Ensaio isolado de equilíbrio articular

[Conclusões e limites](../../docs/articulated/handoff/TORQUES.md) · [Medições](../../docs/articulated/handoff/TORQUES.json)

Ferramentas de pesquisa para Windows x64, PowerShell 7, Node 24.16.0 e Chrome. O Rapier da Travessia integra todos os passos. Pinocchio e o solver do TSID rodam fora do jogo e só enviam comandos ao teste instrumentado. Não distribuir o build de teste. O solver não passou nos critérios de adoção.

## Preparação

Use a raiz deste checkout com a base `fe140a2` e uma segunda árvore limpa para o jogo. O segundo SHA inclui o piloto do Guarda Dízimo. Os dois runtimes são comparados separadamente. As modificações de ensaio são feitas na leitura dos módulos e em builds temporários sob `dist`. Os testes abortam se os trechos que instrumentam mudarem.

```powershell
node -v
npm ci
git fetch origin main
git worktree add --detach ../torque-game 77144ce5dd7d3d15293385649e699d5dccd8921f
npm ci --prefix ../torque-game
New-Item -ItemType Directory -Force dist
git clone https://github.com/stack-of-tasks/tsid.git dist/tsid
git -C dist/tsid checkout --detach c1d15c88a6bccbd6790bc1070e0ca28b4ef3f2f3
git clone https://github.com/stack-of-tasks/eiquadprog.git dist/eiquadprog
git -C dist/eiquadprog checkout --detach 070cf4a6ef4ab713c75f8278dc4f31ee8b036413
micromamba --no-rc create -y -p "$PWD/dist/robot" -c conda-forge python=3.12.16 pinocchio-python=4.0.0 numpy=2.5.5 eigen=3.4.0
micromamba --no-rc create -y -p "$PWD/dist/cxx" -c conda-forge gxx_win-64=16.2.0
pwsh -File tools/torque-lab/build-native.ps1
```

O build compila só as unidades upstream de restrições e otimização e a ponte `hq.cpp`. Não há binários nem pesos no repositório. São necessários micromamba no PATH e acesso às fontes. Com os ambientes prontos, execute em um terminal novo.

```powershell
$env:CHROME_BIN='C:\Program Files\Google\Chrome\Application\chrome.exe'
pwsh -File tools/torque-lab/run.ps1 -Game ../torque-game -Movie
node --import ./tools/test-physics.mjs --test tests/articulated-balance.test.mjs
node tools/body-load-audit.mjs dist/regress --support --preventive > dist/regress.json
Get-FileHash dist/regress.json
```

Use o executável de Chrome disponível. O último hash em bytes UTF-8 com LF foi `659ea7a8046251aca59ba0a188f0828ee86de78a7b9fb8f18811d8cdf6e03875` para o controle de 46 tomadas, com redirecionamento nativo do PowerShell recente. As etapas foram executadas individualmente. O script reúne os comandos para repetição. O tempo do computador varia. Para conferir as métricas a partir dos traços já gerados, rode `node tools/torque-lab/analyze.mjs ../torque-game`. Sai `dist/outcomes.json`.

## Matriz e leituras

- `matrix.mjs` usa o rig masculino de `tests/body-rig.mjs`, malha nativa, perfil ajustado, ação livre, 1/60 s, 1.000 ticks, sem sorteio. O conjunto principal é o produto de 0°, 90°, 180° e −45° por 18, 37, 48 e 95 N·s no tick 40. Somente esses 16 entram na taxa de prevenção. Para isolar um caso sem solver, defina `$env:CASES='^push-180-37$'` e execute `node tools/torque-lab/matrix.mjs`.
- Outros 18 por política incluem 0,001 N·s, sete impactos frontais de 20 a 50 N·s, seis combinações de piso e atrito declarado nos segmentos (0,15 ou 0,95, coeficiente combinado registrado por contato), marcha a 1,55 m/s e 110,56 N·s no tick 40 em plano e declive, dois casos nos degraus. Nos degraus a marcha começa em t1, para em t52 e o impacto chega em t97. A tomada sem impacto é a de `scaling.mjs`, separada.
- `run.ps1` executa os três controles em `dist/finalbase`, QP em `finalqp`, tarefa da sola em `finalLift`, repetição de recuo em `heel` e ablação de proteção em `defer`. Os arquivos comprimidos contêm o resumo `ret`, o histórico `log` e os ticks de posse física `rows`. `t` é o tick do cenário e `tick` é o índice local da posse. A ausência de leitura durante o KCC não indica carga zero.
- `game.mjs` reutiliza o teste de combate da Divina compilado em TEST. Cada variante salva `report.json` e `loads.json` no dist da segunda árvore. Em Aqueronte teste `drySame` (234891) e `drySeed` (234898). A asserção de retorno permanece obrigatória para o controle. Nas alternativas, o script registra seu erro específico e continua para medir a falha. Concluir o script não significa obter aprovação. O modo de filme repete o primeiro caso e a análise verifica equivalência com a tomada medida.
- `probe.mjs` registra por contato `patch = [id,x,y,z,nx,ny,nz,Jn,distância,μ,velocidadeTangente]` em SI. Por membro, `byId = [ΣJn,Σ(Jn·ny),Σ(Jn·y),Σ(Jn·velocidadeTangente)]`. Divida os dois primeiros por Δt para a intensidade normal bruta e sua projeção vertical. Divida os dois últimos por ΣJn positivo para altura e velocidade tangencial ponderadas. A calibração em `calibration.mjs` mostra o viés desses valores. Não há medição confiável do impulso de atrito.
- `command.f` e `command.tau` são pedidos do QP. `referencePd` é a soma de esforços da referência anterior à substituição. `requested` acumula módulos solicitados de assistência externa, `aux` os enviados à pelve e ao tronco, `net` a soma vetorial enviada. Nenhum deles mede o torque efetivo dos motores. `H` é o momento angular centroidal, `K` a energia cinética.

## Filme

A opção `-Movie` também gera sequências JPEG com o palco do Studio e a câmera da Divina. Para montar o MP4 sem áudio a partir desses quadros, use FFmpeg.

```powershell
ffmpeg -hide_banner -loglevel error -threads 3 -framerate 20 -i dist/ab-final/f%04d.jpg -framerate 5 -start_number 1 -i dist/scene/slow%03d.jpg -framerate 15 -start_number 1 -i dist/scene/game%03d.jpg -filter_complex "[0:v]fps=60,setsar=1[a];[1:v]fps=60,setsar=1[b];[2:v]fps=60,setsar=1,tpad=stop_mode=clone:stop_duration=2[c];[a][b][c]concat=n=3:v=1:a=0[v]" -map "[v]" -an -c:v libx264 -threads 4 -crf 17 -preset veryfast -pix_fmt yuv420p -movflags +faststart dist/Travessia-Torques-AB.mp4
```
