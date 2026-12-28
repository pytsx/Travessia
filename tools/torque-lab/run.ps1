# Run at repo root after building the two isolated environments.
param([Parameter(Mandatory)][string]$Game,[switch]$Movie)
$ErrorActionPreference='Stop'
$PSNativeCommandUseErrorActionPreference=$false
$root=(Get-Location).Path
$Game=(Resolve-Path $Game).Path
if((git -C $Game rev-parse HEAD) -ne '77144ce5dd7d3d15293385649e699d5dccd8921f'){throw 'Wrong game revision'}
if((git -C $Game status --porcelain --untracked-files=no)){throw 'Use a clean game worktree'}
if(!(Test-Path dist/hq.dll)){throw 'Build the lab first'}
$env:PATH="$root/dist/robot;$root/dist/robot/Library/bin;$env:PATH"
$env:ROBOT_PY="$root/dist/robot/python.exe"
$env:HQ_LIB="$root/dist/hq.dll"
$env:PYTHONNOUSERSITE='1'
$env:OPENBLAS_NUM_THREADS=$env:OMP_NUM_THREADS='1'
$env:CASES='.'
$env:DEFER='0'
$env:TICKS='1000'
$env:SNAPSHOT='1'
$env:COUNTS='1,4,8'
$env:DURATION='240'
$env:SOLE_TASK='0'
function Invoke-TorqueCommand {
  $Program=$args[0]
  $Arguments=$args[1..($args.Count-1)]
  & $Program @Arguments
  if($LASTEXITCODE -ne 0){throw "Failed $Program $Arguments"}
}
Invoke-TorqueCommand node tools/torque-lab/calibration.mjs
$env:OUT='dist/finalbase'
$env:MODES='current,native,off'
Invoke-TorqueCommand node tools/torque-lab/matrix.mjs
foreach($v in 'finalqp','finalLift','heel'){
  $env:OUT="dist/$v"
  $env:SOLE_TASK=if($v -eq 'finalqp'){'0'}else{'1'}
  if($v -eq 'heel'){$env:CASES='^push-180-37$'}
  Invoke-TorqueCommand $env:ROBOT_PY tools/torque-lab/solver.py tools/torque-lab/matrix.mjs
}
$env:SOLE_TASK='0'
$env:DEFER='1'
$env:CASES='^push-'
$env:OUT='dist/defer'
Invoke-TorqueCommand $env:ROBOT_PY tools/torque-lab/solver.py tools/torque-lab/matrix.mjs
$env:DEFER='0'
foreach($mode in 'native','off'){
  $env:MODES=$mode
  Invoke-TorqueCommand node tools/torque-lab/scaling.mjs
}
Invoke-TorqueCommand $env:ROBOT_PY tools/torque-lab/solver.py tools/torque-lab/scaling.mjs
$env:DIZIMO_PILOT_ONLY='1'
Push-Location $Game
try{
  Invoke-TorqueCommand node "$root/tools/torque-lab/game.mjs" '--build'
  Invoke-TorqueCommand node "$root/tools/torque-lab/game.mjs" '--movie'
  foreach($mode in 'current','off','riseOff','qp','lift','movie-current','movie-qp'){
    $env:SOLE_TASK=if($mode -eq 'lift'){'1'}else{'0'}
    $env:MODE=$mode.Replace('movie-','').Replace('lift','qp')
    $moviePass=$mode.StartsWith('movie-')
    $name=if($moviePass){'lab-movie'}else{'lab-game'}
    foreach($key in 'drySame','drySeed'){
      if($moviePass -and $key -ne 'drySame'){continue}
      $env:DIZIMO_CASE=$key
      $env:SNAP_DIR="dist/$mode-$key"
      # Keep the original failing return gate. Only a fresh negative
      # control with that precise assertion can proceed to analysis.
      $log="$env:SNAP_DIR.log"
      $start=(Get-Date).ToUniversalTime()
      node "dist/$name.mjs" *> $log
      if($LASTEXITCODE -ne 0){
        if($env:MODE -eq 'current' -or !(Select-String 'AssertionError .*return to native KCC' $log)){throw "Check $log"}
        Write-Warning "No handoff in $mode $key"
      }
      foreach($output in 'loads.json','report.json'){
        if((Get-Item -LiteralPath "$env:SNAP_DIR/$output").LastWriteTimeUtc -lt $start){throw "Stale $output in $mode $key"}
      }
    }
  }
}finally{Pop-Location}
Invoke-TorqueCommand node tools/torque-lab/analyze.mjs $Game
if($Movie){
  Invoke-TorqueCommand node tools/torque-lab/film.mjs
  Invoke-TorqueCommand node tools/torque-lab/combat-film.mjs $Game
}
