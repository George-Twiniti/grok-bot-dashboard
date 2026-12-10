$ErrorActionPreference = 'SilentlyContinue'

$dashboardHost = 'localhost'
$dashboardPort = 5173
$dashboardUrl = "http://${dashboardHost}:$dashboardPort"
$deadline = (Get-Date).AddSeconds(60)
$dashboardAddresses = [System.Net.Dns]::GetHostAddresses($dashboardHost)
$dashboardReady = $false

do {
  foreach ($address in $dashboardAddresses) {
    $client = [System.Net.Sockets.TcpClient]::new($address.AddressFamily)
    try {
      $connection = $client.ConnectAsync($address, $dashboardPort)
      if ($connection.Wait(500) -and $client.Connected) {
        $dashboardReady = $true
      }
    } catch {
      $dashboardReady = $false
    } finally {
      $client.Dispose()
    }

    if ($dashboardReady) {
      break
    }
  }

  if ($dashboardReady) {
    break
  }

  Start-Sleep -Milliseconds 500
} while ((Get-Date) -lt $deadline)

if (-not $dashboardReady) {
  Write-Warning "The dashboard did not become ready within 60 seconds. Open $dashboardUrl manually."
  exit 1
}

$chromeCandidates = @(
  (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
  (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
  (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe')
)

$chromePath = $chromeCandidates | Where-Object { $_ -and (Test-Path $_) } | Select-Object -First 1
if (-not $chromePath) {
  $chromePath = (Get-Command chrome.exe).Source
}

if (-not $chromePath) {
  Write-Warning "Google Chrome was not found. Open $dashboardUrl manually."
  exit 1
}

Start-Process -FilePath $chromePath -ArgumentList $dashboardUrl
