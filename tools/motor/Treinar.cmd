@echo off
cd /d "%~dp0"
echo Travessia Studio - treino local. Mantenha esta janela aberta durante o treino.
where py >nul 2>nul
if errorlevel 1 (
  python -B trainer.py --port 8765
) else (
  py -3 -B trainer.py --port 8765
)
if errorlevel 1 (
  echo Confira se o Python 3.9 ou superior esta instalado.
  pause
)
