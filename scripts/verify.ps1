param(
  [switch]$CheckDevServer
)

$ErrorActionPreference = "Stop"

function Step($Name) {
  Write-Host ""
  Write-Host "==> $Name" -ForegroundColor Cyan
}

$root = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $root

Step "TypeScript and Vite build"
& cmd /c "node_modules\.bin\tsc --noEmit && node_modules\.bin\vite build"
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}

Step "Chat command parser regression"
& node "scripts\check-chat-actions.mjs"
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}

Step "Cartography adapter policy regression"
& node "scripts\check-cartography-policy.mjs"
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}

Step "Instant demo render artifact regression"
& node "scripts\check-instant-demo.mjs"
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}

Step "Creative platform and official works regression"
& node "scripts\check-platform.mjs"
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}

Step "Professional workspace localization regression"
& node "scripts\check-professional-localization.mjs"
if ($LASTEXITCODE -ne 0) {
  exit $LASTEXITCODE
}

Step "Tauri Rust backend"
Push-Location "src-tauri"
try {
  & cargo check
  if ($LASTEXITCODE -ne 0) {
    exit $LASTEXITCODE
  }
}
finally {
  Pop-Location
}

if ($CheckDevServer) {
  Step "Local dev server probe"
  $url = "http://127.0.0.1:1420/"
  $startedProcess = $null

  function Test-DevServer {
    try {
      $response = Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 2
      return $response.StatusCode
    }
    catch {
      return $null
    }
  }

  try {
    $statusCode = Test-DevServer
    if (-not $statusCode) {
      Write-Host "No dev server detected. Starting temporary Vite server..." -ForegroundColor Yellow
      $outLog = Join-Path $root ".verify-vite.out.log"
      $errLog = Join-Path $root ".verify-vite.err.log"
      $startedProcess = Start-Process `
        -FilePath "cmd.exe" `
        -ArgumentList @("/c", "node_modules\.bin\vite --host 127.0.0.1 --port 1420 1> .verify-vite.out.log 2> .verify-vite.err.log") `
        -WorkingDirectory $root `
        -WindowStyle Hidden `
        -PassThru

      for ($i = 0; $i -lt 20; $i += 1) {
        Start-Sleep -Milliseconds 500
        $statusCode = Test-DevServer
        if ($statusCode) {
          break
        }
      }

      if (-not $statusCode) {
        if (Test-Path $errLog) {
          Get-Content $errLog -Tail 80
        }
        throw "Temporary Vite server did not become ready."
      }
    }

    Write-Host "DEV_SERVER_OK status=$statusCode url=$url" -ForegroundColor Green
  }
  finally {
    if ($startedProcess -and -not $startedProcess.HasExited) {
      Stop-Process -Id $startedProcess.Id -Force
      Write-Host "Temporary Vite server stopped." -ForegroundColor DarkGray
    }
  }
}

Write-Host ""
Write-Host "Verification complete." -ForegroundColor Green
