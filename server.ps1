param(
    [int]$Port = 8080
)

$Root = $PSScriptRoot
$Listener = New-Object System.Net.HttpListener
$Listener.Prefixes.Add("http://localhost:$Port/")
$Listener.Start()

Write-Host "DOKUYUCU sunucusu baslatildi: http://localhost:$Port/"
Write-Host "Durdurmak icin Ctrl+C basin."

$MimeTypes = @{
    ".html" = "text/html; charset=utf-8"
    ".js"   = "application/javascript; charset=utf-8"
    ".css"  = "text/css; charset=utf-8"
    ".json" = "application/manifest+json; charset=utf-8"
    ".svg"  = "image/svg+xml"
    ".png"  = "image/png"
    ".ico"  = "image/x-icon"
    ".md"   = "text/markdown; charset=utf-8"
}

try {
    while ($Listener.IsListening) {
        $Context = $Listener.GetContext()
        $RequestPath = $Context.Request.Url.LocalPath
        if ($RequestPath -eq "/") { $RequestPath = "/index.html" }

        $RelativePath = $RequestPath.TrimStart("/").Replace("/", "\")
        $FullPath = [System.IO.Path]::GetFullPath((Join-Path $Root $RelativePath))

        if (-not $FullPath.StartsWith($Root, [System.StringComparison]::OrdinalIgnoreCase)) {
            $Context.Response.StatusCode = 403
            $Context.Response.Close()
            continue
        }

        if (Test-Path $FullPath -PathType Leaf) {
            $Ext = [System.IO.Path]::GetExtension($FullPath).ToLowerInvariant()
            $ContentType = if ($MimeTypes.ContainsKey($Ext)) { $MimeTypes[$Ext] } else { "application/octet-stream" }
            $Bytes = [System.IO.File]::ReadAllBytes($FullPath)
            $Context.Response.ContentType = $ContentType
            $Context.Response.ContentLength64 = $Bytes.Length
            $Context.Response.Headers.Add("Cache-Control", "no-cache")
            $Context.Response.OutputStream.Write($Bytes, 0, $Bytes.Length)
        } else {
            $Context.Response.StatusCode = 404
            $NotFound = [System.Text.Encoding]::UTF8.GetBytes("404 - Bulunamadi")
            $Context.Response.OutputStream.Write($NotFound, 0, $NotFound.Length)
        }
        $Context.Response.Close()
    }
} finally {
    $Listener.Stop()
}
