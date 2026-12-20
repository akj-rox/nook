# Nook — backup local server for computers without Node.js (uses only Windows PowerShell).
# Only this computer can reach it. Start Nook.cmd runs this automatically when Node is missing.
$ErrorActionPreference = 'Stop'
$port = if ($env:NOOK_PORT) { [int]$env:NOOK_PORT } else { 5170 }
$root = [IO.Path]::GetFullPath($PSScriptRoot)
$types = @{
  '.html' = 'text/html; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.css' = 'text/css; charset=utf-8'
  '.svg' = 'image/svg+xml'; '.json' = 'application/json'; '.webmanifest' = 'application/manifest+json'
  '.png' = 'image/png'; '.jpg' = 'image/jpeg'; '.ico' = 'image/x-icon'; '.mp4' = 'video/mp4'; '.m4a' = 'audio/mp4'
}

$listener = [Net.HttpListener]::new()
$listener.Prefixes.Add("http://localhost:$port/")
try { $listener.Start() } catch { Write-Host "Nook is probably already running on port $port."; exit 0 }
Write-Host "Nook is running at http://localhost:$port  (close this window to stop)"

while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $req = $ctx.Request
  $res = $ctx.Response
  try {
    if ($req.HttpMethod -ne 'GET' -and $req.HttpMethod -ne 'HEAD') { $res.StatusCode = 405; continue }
    $rel = [Uri]::UnescapeDataString($req.Url.AbsolutePath)
    if ($rel -eq '/') { $rel = '/index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $root $rel.TrimStart('/')))
    $name = [IO.Path]::GetFileName($file)
    if (-not $file.StartsWith($root + [IO.Path]::DirectorySeparatorChar) -or $name -in @('server.js', 'nook-server.ps1')) { $res.StatusCode = 403; continue }
    if (-not [IO.File]::Exists($file)) { $res.StatusCode = 404; continue }

    $ext = [IO.Path]::GetExtension($file).ToLower()
    $res.ContentType = if ($types.ContainsKey($ext)) { $types[$ext] } else { 'application/octet-stream' }
    $res.Headers.Add('X-Content-Type-Options', 'nosniff')
    $res.Headers.Add('Accept-Ranges', 'bytes')
    $res.Headers.Add('Cache-Control', $(if ($ext -eq '.mp4') { 'max-age=86400' } else { 'no-cache' }))

    $fs = [IO.File]::OpenRead($file)
    try {
      $size = $fs.Length
      $start = 0; $end = $size - 1
      $m = [regex]::Match([string]$req.Headers['Range'], '^bytes=(\d*)-(\d*)$')
      if ($m.Success -and ($m.Groups[1].Value -or $m.Groups[2].Value)) {
        if ($m.Groups[1].Value) { $start = [long]$m.Groups[1].Value; if ($m.Groups[2].Value) { $end = [Math]::Min([long]$m.Groups[2].Value, $size - 1) } }
        else { $start = [Math]::Max(0, $size - [long]$m.Groups[2].Value) }
        if ($start -gt $end) { $res.StatusCode = 416; $res.Headers.Add('Content-Range', "bytes */$size"); continue }
        $res.StatusCode = 206
        $res.Headers.Add('Content-Range', "bytes $start-$end/$size")
      }
      $len = $end - $start + 1
      $res.ContentLength64 = $len
      if ($req.HttpMethod -eq 'GET') {
        $fs.Position = $start
        $buf = New-Object byte[] 65536
        while ($len -gt 0) {
          $n = $fs.Read($buf, 0, [int][Math]::Min($buf.Length, $len))
          if ($n -le 0) { break }
          $res.OutputStream.Write($buf, 0, $n)
          $len -= $n
        }
      }
    } finally { $fs.Dispose() }
  } catch {
    # The browser often cancels video requests mid-way; that's normal, keep serving.
  } finally {
    try { $res.Close() } catch { }
  }
}
