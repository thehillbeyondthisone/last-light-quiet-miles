$ErrorActionPreference = 'Stop'
$taskRoot = $PSScriptRoot
$checkpoint = Join-Path $taskRoot 'checkpoints\working-before-city-adaptation'
if (-not (Test-Path -LiteralPath $checkpoint)) {
  New-Item -ItemType Directory -Path $checkpoint | Out-Null
  foreach ($item in @('src','tests','dist','index.html','package.json','package-lock.json','serve.mjs','launch.mjs','Z31_README.md')) {
    Copy-Item -LiteralPath (Join-Path $taskRoot $item) -Destination $checkpoint -Recurse
  }
}
$assetRoot = Join-Path $taskRoot 'local-reference-assets'
$assetPaths = @('models/cyberpunk_compressed.glb','models/billboards.glb','textures/wet-puddles-albedo.jpg','textures/wet-puddles-normal.jpg','textures/wet-puddles-roughness.jpg','preview.jpg','hdri/sunflowers_puresky_1k.hdr','video/imagine-art-feed-item.mp4','video/imagine-art-feed-item-2.mp4','video/imagine-art-feed-item-3.mp4','video/imagine-art-feed-item-4.mp4','video/imagine-art-feed-item-5.mp4','video/imagine-art-feed-item-6.mp4')
$inventory = @()
foreach ($asset in $assetPaths) {
  $destination = Join-Path $assetRoot $asset
  New-Item -ItemType Directory -Path (Split-Path -Parent $destination) -Force | Out-Null
  $source = 'https://raw.githubusercontent.com/ektogamat/threejs-conference/8cc20593b2270e2ce832e7b7b44356705daddec4/public/' + $asset
  if (-not (Test-Path -LiteralPath $destination)) { Invoke-WebRequest -Uri $source -OutFile $destination -TimeoutSec 180 }
  $inventory += [ordered]@{asset=$asset;source=$source;bytes=(Get-Item -LiteralPath $destination).Length;sha256=(Get-FileHash -LiteralPath $destination -Algorithm SHA256).Hash;status='Local evaluation only; individual provenance being checked. Not included in dist or uploaded.'}
  Write-Output ('Downloaded local reference: ' + $asset + ' (' + (Get-Item -LiteralPath $destination).Length + ' bytes)')
}
$inventory | ConvertTo-Json -Depth 5 | Set-Content -LiteralPath (Join-Path $taskRoot 'evidence\upstream-asset-inventory.json') -Encoding utf8
$decoderRoot = Join-Path $assetRoot 'libs'
New-Item -ItemType Directory -Path $decoderRoot -Force | Out-Null
Copy-Item -LiteralPath (Join-Path $taskRoot 'node_modules\three\examples\jsm\libs\draco') -Destination $decoderRoot -Recurse -Force
Copy-Item -LiteralPath (Join-Path $taskRoot 'node_modules\three\examples\jsm\libs\basis') -Destination $decoderRoot -Recurse -Force
Write-Output 'Preserved working checkpoint and copied bundled Three.js decoder libraries.'
