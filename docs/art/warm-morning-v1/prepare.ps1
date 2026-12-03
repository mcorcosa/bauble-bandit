$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$target = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../../public/assets/warm-morning-v1'))
New-Item -ItemType Directory -Force -Path $target | Out-Null
$source = [System.Drawing.Bitmap]::FromFile((Join-Path $PSScriptRoot 'companion-source.png'))
$result = New-Object System.Drawing.Bitmap 256, 256, ([System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$graphics = [System.Drawing.Graphics]::FromImage($result)
try {
  $graphics.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceCopy
  $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $graphics.DrawImage($source, [System.Drawing.Rectangle]::new(0, 0, 256, 256), 0, 0, $source.Width, $source.Height, [System.Drawing.GraphicsUnit]::Pixel)
  $result.Save((Join-Path $target 'companion.png'), [System.Drawing.Imaging.ImageFormat]::Png)
} finally { $graphics.Dispose(); $result.Dispose(); $source.Dispose() }
