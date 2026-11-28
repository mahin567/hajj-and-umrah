# Frees port 8000 (and 5173) so "docker compose up" can start. Run in PowerShell from this folder:
#   powershell -ExecutionPolicy Bypass -File .\free-port-8000.ps1
foreach ($port in 8000, 5173) {
  Write-Host "Checking port $port ..."
  # 1) Docker containers publishing this port
  $ids = docker ps -q --filter "publish=$port" 2>$null
  foreach ($id in $ids) {
    $name = docker inspect --format "{{.Name}}" $id
    Write-Host "  Stopping Docker container $name"
    docker stop $id | Out-Null
  }
  # 2) Normal Windows programs listening on this port
  $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
  foreach ($c in $conns) {
    $p = Get-Process -Id $c.OwningProcess -ErrorAction SilentlyContinue
    if ($p -and $p.ProcessName -notmatch "^(com\.docker|Docker Desktop|wslrelay|vpnkit)") {
      Write-Host "  Stopping $($p.ProcessName) (PID $($p.Id))"
      Stop-Process -Id $p.Id -Force
    } elseif ($p) {
      Write-Host "  Port $port is held by $($p.ProcessName), which is Docker itself. Restart Docker Desktop, then run this again."
    }
  }
}
Write-Host "Done. Now run: docker compose up --build"
