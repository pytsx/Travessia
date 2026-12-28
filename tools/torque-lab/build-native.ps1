# Run from repo root with isolated toolchain under dist. No game dependencies.
$ErrorActionPreference='Stop'
$env:TEMP=(Resolve-Path dist).Path
$env:TMP=$env:TEMP
$include='dist/robot/Library/include'
$compat='dist/build-headers'
foreach($path in 'tsid','eiquadprog'){New-Item -ItemType Directory -Force "$compat/$path" |Out-Null}
Set-Content "$compat/alloca.h" "#include <malloc.h>"
Set-Content "$compat/tsid/config.hh" "#pragma once`n#define TSID_DLLAPI"
Set-Content "$compat/tsid/deprecated.hh" "#pragma once`n#define TSID_DEPRECATED"
Set-Content "$compat/eiquadprog/config.hpp" "#pragma once`n#define EIQUADPROG_DLLAPI"
@"
#include "tsid/src/math/constraint-base.cpp"
#include "tsid/src/math/constraint-equality.cpp"
#include "tsid/src/math/constraint-inequality.cpp"
#include "tsid/src/solvers/solver-HQP-base.cpp"
#include "tsid/src/solvers/solver-HQP-eiquadprog-fast.cpp"
#include "eiquadprog/src/eiquadprog-fast.cpp"
#include "../tools/torque-lab/hq.cpp"
"@ |Set-Content dist/unit.cpp
$inc=@("-I$compat",'-Idist/tsid/include','-Idist/eiquadprog/include',"-I$include/eigen3","-I$include/pinocchio/deprecated","-I$include")
$compiler=Get-ChildItem dist/cxx -Recurse -Filter '*g++.exe'|Select-Object -First 1
if(!$compiler){throw 'Missing C++ compiler'}
$env:PATH="$($compiler.Directory.FullName);$PWD/dist/cxx/Library/bin;$env:PATH"
& $compiler.FullName -std=c++17 -DNDEBUG -O2 -shared -static -o dist/hq.dll @inc dist/unit.cpp
if($LASTEXITCODE){throw 'HQP build failed'}
