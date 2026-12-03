param([string]$Sheet = "$PSScriptRoot/source-sheet.png")
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$runtime = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../../public/assets/soft-penguins-v1'))
$reserve = Join-Path $PSScriptRoot 'reserve'
New-Item -ItemType Directory -Force -Path $runtime, $reserve | Out-Null
$source = [System.Drawing.Bitmap]::FromFile([System.IO.Path]::GetFullPath($Sheet))
$colors = @('red', 'blue', 'yellow', 'green', 'purple', 'orange', 'cyan', 'pink', 'grey')
$records = @()
try {
  for ($i = 0; $i -lt $colors.Count; $i++) {
    $x0 = [int][Math]::Round(($i % 3) * $source.Width / 3)
    $y0 = [int][Math]::Round([Math]::Floor($i / 3) * $source.Height / 3)
    $x1 = [int][Math]::Round((($i % 3) + 1) * $source.Width / 3)
    $y1 = [int][Math]::Round(([Math]::Floor($i / 3) + 1) * $source.Height / 3)
    $cell = New-Object System.Drawing.Bitmap ($x1 - $x0), ($y1 - $y0), ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $left = $cell.Width; $top = $cell.Height; $right = -1; $bottom = -1
    for ($y = 0; $y -lt $cell.Height; $y++) {
      for ($x = 0; $x -lt $cell.Width; $x++) {
        $pixel = $source.GetPixel($x0 + $x, $y0 + $y)
        # Deterministic chroma-key packing only; all character artwork comes from ImageGen.
        if ($pixel.R -gt 175 -and $pixel.B -gt 135 -and $pixel.G -lt 100 -and ($pixel.R - $pixel.G) -gt 95 -and ($pixel.B - $pixel.G) -gt 85) { continue }
        $cell.SetPixel($x, $y, [System.Drawing.Color]::FromArgb(255, $pixel.R, $pixel.G, $pixel.B))
        $left = [Math]::Min($left, $x); $top = [Math]::Min($top, $y)
        $right = [Math]::Max($right, $x); $bottom = [Math]::Max($bottom, $y)
      }
    }
    if ($right -lt $left) { throw "Empty sprite: $($colors[$i])" }
    if ($left -lt 3 -or $top -lt 3 -or $right -ge $cell.Width - 3 -or $bottom -ge $cell.Height - 3) { throw "Sprite reaches cell edge: $($colors[$i])" }
    $width = $right - $left + 1; $height = $bottom - $top + 1
    $scale = [Math]::Min(110 / $width, 116 / $height)
    $drawWidth = [int][Math]::Round($width * $scale); $drawHeight = [int][Math]::Round($height * $scale)
    $result = New-Object System.Drawing.Bitmap 128, 128, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $graphics = [System.Drawing.Graphics]::FromImage($result)
    try {
      $graphics.Clear([System.Drawing.Color]::Transparent)
      $graphics.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
      $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
      $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
      $destination = [System.Drawing.Rectangle]::new([int][Math]::Round((128 - $drawWidth) / 2), 122 - $drawHeight, $drawWidth, $drawHeight)
      $graphics.DrawImage($cell, $destination, $left, $top, $width, $height, [System.Drawing.GraphicsUnit]::Pixel)
    } finally { $graphics.Dispose(); $cell.Dispose() }
    $directory = $runtime
    $file = "piece_$($colors[$i]).png"; $path = Join-Path $directory $file
    try { $result.Save($path, [System.Drawing.Imaging.ImageFormat]::Png) } finally { $result.Dispose() }
    $records += [ordered]@{ color = $colors[$i]; file = $file; runtime = $true; width = 128; height = 128; sourceBounds = @(($x0 + $left), ($y0 + $top), $width, $height); sha256 = (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant() }
  }
} finally { $source.Dispose() }
[ordered]@{ version = 1; source = 'source-sheet.png'; packing = '3x3 chroma key; fit within110x116; baseline122; 128px transparent canvases'; assets = $records } | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $PSScriptRoot 'manifest.json') -Encoding utf8
$records | ForEach-Object { [pscustomobject]$_ } | Select-Object color, width, height, runtime | Format-Table
