param([Parameter(Mandatory)][string]$Destino)
$ErrorActionPreference = 'Stop'
$raiz = Split-Path -Parent $PSScriptRoot
foreach ($sub in @('api','backend','public')) { New-Item -Force -ItemType Directory (Join-Path $Destino $sub) | Out-Null }
Copy-Item "$PSScriptRoot/public/*" "$Destino/public/"
Copy-Item "$PSScriptRoot/pedido.mjs" "$Destino/api/pedido.mjs"
Copy-Item "$PSScriptRoot/vendas.mjs" "$Destino/api/vendas.mjs"
Copy-Item "$PSScriptRoot/pagou-webhook.mjs" "$Destino/api/pagou-webhook.mjs"
Copy-Item "$PSScriptRoot/pixnerva-webhook.mjs" "$Destino/api/pixnerva-webhook.mjs"
Copy-Item "$PSScriptRoot/codefy-webhook.mjs" "$Destino/api/codefy-webhook.mjs"
Copy-Item "$raiz/backend/codefy.mjs","$raiz/backend/verificar-codefy.mjs" "$Destino/backend/"
Copy-Item "$raiz/public/catalog.js","$raiz/public/shipping.js","$raiz/public/precos.js" "$Destino/public/"
Copy-Item "$raiz/public/drift.js","$raiz/public/olympikus.js" "$Destino/public/"
Copy-Item "$raiz/backend/vendas.mjs" "$Destino/backend/"
Copy-Item "$raiz/backend/utmify.mjs" "$Destino/backend/"
Copy-Item "$raiz/backend/kirvuspay.mjs" "$Destino/backend/"
Copy-Item "$raiz/backend/pagou.mjs" "$Destino/backend/"
Copy-Item "$raiz/backend/pixnerva.mjs","$raiz/backend/piloto-pixnerva.mjs" "$Destino/backend/"
Copy-Item "$raiz/backend/verificar-pagou.mjs" "$Destino/backend/"
Copy-Item "$raiz/backend/verificar-gateway.mjs" "$Destino/backend/"
Copy-Item "$raiz/backend/verificar-piloto-pixnerva.mjs" "$Destino/backend/"
Copy-Item "$raiz/public/endereco.js" "$Destino/public/"
Copy-Item "$raiz/public/vendor/qrcode-generator/qrcode.js","$raiz/public/vendor/qrcode-generator/LICENSE" "$Destino/public/"
Copy-Item "$PSScriptRoot/package.json","$PSScriptRoot/vercel.json","$PSScriptRoot/pnpm-lock.yaml" "$Destino/"
