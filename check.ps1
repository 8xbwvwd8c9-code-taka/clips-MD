# One-shot check: syntax, manifest contract, behaviour assertions, package integrity.
# ASCII-only on purpose: Windows PowerShell 5.1 reads BOM-less UTF-8 as ANSI.
$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$ext = Join-Path $root "extension"
$fail = 0

function Result($name, $ok, $detail) {
  if ($ok) { Write-Host ("PASS  " + $name) }
  else { Write-Host ("FAIL  " + $name + $(if ($detail) { "  -- " + $detail } else { "" })); $script:fail += 1 }
}

# 1. syntax
$bad = @()
foreach ($f in Get-ChildItem $ext -Filter *.js) {
  node --check $f.FullName 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { $bad += $f.Name }
}
Result "all extension JS parses" ($bad.Count -eq 0) ($bad -join ", ")

# 2. manifest contract
$m = Get-Content (Join-Path $ext "manifest.json") -Raw -Encoding UTF8 | ConvertFrom-Json
Result "manifest has semver version" ($m.version -match "^\d+\.\d+\.\d+$") $m.version
Result "offscreen permission present" ($m.permissions -contains "offscreen")
Result "no host_permissions" (-not $m.host_permissions)
Result "no content_scripts" (-not $m.content_scripts)
Result "no network / dynamic eval in JS" (@(Get-ChildItem $ext -Filter *.js | Where-Object { (Get-Content $_.FullName -Raw) -match "fetch\(|XMLHttpRequest|eval\(|new Function" }).Count -eq 0)

# 3. behaviour assertions (jsdom)
Push-Location (Join-Path $root "_test")
$out = node check.mjs 2>$null
$code = $LASTEXITCODE
Pop-Location
$out | Where-Object { $_ -like "FAIL*" } | ForEach-Object { Write-Host $_ }
Result "behaviour assertions pass" ($code -eq 0) "exit=$code"

# 4. package
$zipPath = Join-Path $root ("dist\clipper-" + $m.version + ".zip")
$hasZip = Test-Path $zipPath
Result ("dist has clipper-" + $m.version + ".zip") $hasZip $zipPath
if ($hasZip) {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $z = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
  $names = $z.Entries | ForEach-Object { $_.FullName }
  $z.Dispose()
  Result "zip has manifest.json at root" ($names -contains "manifest.json")
  Result "zip has no node_modules" (-not ($names -like "*node_modules*"))
  Result "zip has no retired gfm plugin" (-not ($names -like "*turndown-plugin-gfm*"))
}

# 5. docs in sync
$readme = Get-Content (Join-Path $root "README.md") -Raw -Encoding UTF8
Result "README names the same zip" ($readme -match ("clipper-" + [regex]::Escape($m.version) + "\.zip"))

Write-Host ""
if ($fail -eq 0) { Write-Host "ALL PASS"; exit 0 } else { Write-Host ("FAILED: " + $fail); exit 1 }
