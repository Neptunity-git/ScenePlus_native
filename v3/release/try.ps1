# 配るファイルを、きれいな PC（GitHub の上）で試す：入れる → 開く → 消す、と、ZIP を広げて開く。自分の PC では動かさない（本当に入れて、消すため）
$ErrorActionPreference = "Stop"
$out = Join-Path $PSScriptRoot "out"
function Test-App([string]$exe, [string]$name) {
  if (-not (Test-Path -LiteralPath $exe)) { throw "${name}：$exe が無い" }
  $data = Join-Path ([IO.Path]::GetTempPath()) ([IO.Path]::GetRandomFileName())
  New-Item -ItemType Directory $data | Out-Null
  # demo：キーを受け取らず、ふだんのデータも使わない。見本を順に出して、自分で終わる
  $p = Start-Process -FilePath $exe -ArgumentList "demo", $data -PassThru
  if (-not $p.WaitForExit(240000)) { $p.Kill(); throw "${name}：終わらない" }
  if ($p.ExitCode -ne 0) { throw "${name}：終わり方が $($p.ExitCode)" }
  $lines = @(Get-ChildItem (Join-Path $data "perf") -Filter *.jsonl | Get-Content)
  # late は、叩いてから描くまでの時間。1つでもあれば、その素材は本当に描かれた。回数は PC の速さで変わるので、初めの割り当ての12個が1つずつ出たかを見る
  $runs = @($lines | ForEach-Object { ($_ | ConvertFrom-Json).v } | Where-Object { $_.id -and $_.late })
  $drawn = @($runs.id | Sort-Object -Unique)
  if ($drawn.Count -lt 12) { throw "${name}：素材が $($drawn.Count) 個しか出ない（出たもの：$($drawn -join ' ')）" }
  Write-Output "○ ${name}：開いて、素材が $($drawn.Count) 個とも出て、終わる（$($runs.Count) 回）"
}
$setup = Get-ChildItem $out -Filter *-setup.exe
$p = Start-Process -FilePath $setup.FullName -ArgumentList "/S" -PassThru -Wait
if ($p.ExitCode -ne 0) { throw "入れられない：$($p.ExitCode)" }
$home3 = Join-Path $env:LOCALAPPDATA "ScenePlus+ v3"
Get-ChildItem -LiteralPath $home3 -Recurse | ForEach-Object { Write-Output "　$($_.FullName.Substring($home3.Length))" }
foreach ($f in "LICENSES.txt", "はじめに読む.txt", "uninstall.exe") { if (-not (Test-Path -LiteralPath (Join-Path $home3 $f))) { throw "$f が入っていない" } }
Write-Output "○ 管理者の許可なしの場所に入る"
Test-App (Join-Path $home3 "sceneplus.exe") "インストーラー"
Start-Process -FilePath (Join-Path $home3 "uninstall.exe") -ArgumentList "/S" -Wait
for ($i = 0; $i -lt 60 -and (Test-Path -LiteralPath (Join-Path $home3 "sceneplus.exe")); $i++) { Start-Sleep -Milliseconds 500 }
if (Test-Path -LiteralPath (Join-Path $home3 "sceneplus.exe")) { throw "消せない" }
Write-Output "○ 消せる"
$box = Join-Path ([IO.Path]::GetTempPath()) "zip-$([IO.Path]::GetRandomFileName())"
Expand-Archive -LiteralPath (Get-ChildItem $out -Filter *.zip).FullName -DestinationPath $box
Test-App (Join-Path $box "ScenePlus+ v3\ScenePlus+ v3.exe") "ZIP"
