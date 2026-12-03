# Run from PowerShell on Windows with FFmpeg (libwebp) on PATH.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$assets = Join-Path $PSScriptRoot '../public/assets'
$temp = [IO.Path]::GetTempFileName()
$bitmap = [Drawing.Bitmap]::new(390, 680, [Drawing.Imaging.PixelFormat]::Format24bppRgb)
$canvas = [Drawing.Graphics]::FromImage($bitmap)

function Brush([string] $hex, [double] $opacity) {
    $color = [Drawing.ColorTranslator]::FromHtml("#$hex")
    [Drawing.SolidBrush]::new([Drawing.Color]::FromArgb([Math]::Round($opacity * 255), $color))
}

function Hill([Drawing.PointF[]] $curve, [string] $hex, [double] $opacity) {
    $path = [Drawing.Drawing2D.GraphicsPath]::new()
    $brush = Brush $hex $opacity
    try {
        $path.AddBeziers($curve)
        $path.AddLine($curve[-1], [Drawing.PointF]::new(390, 680))
        $path.AddLine([Drawing.PointF]::new(390, 680), [Drawing.PointF]::new(0, 680))
        $path.CloseFigure()
        $canvas.FillPath($brush, $path)
    } finally { $brush.Dispose(); $path.Dispose() }
}

function Point([float] $x, [float] $y) { [Drawing.PointF]::new($x, $y) }

try {
    $canvas.SmoothingMode = [Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $canvas.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $canvas.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $canvas.Clear([Drawing.ColorTranslator]::FromHtml('#fff4ec'))
    Hill @((Point 0 614), (Point 58 577), (Point 100 651), (Point 195 646),
           (Point 269 641), (Point 335 595), (Point 390 624)) 'f8cbb5' .3
    Hill @((Point 0 654), (Point 98 620), (Point 155 677), (Point 195 665),
           (Point 321 650), (Point 355 647), (Point 390 655)) 'f4bda3' .2

    for ($i = 0; $i -lt 18; $i++) {
        $x = 18 + ($i * 73) % 365
        $y = 18 + ($i * 97) % 610
        $r = 1.5 + $i % 3
        $brush = Brush '9fd8ed' (.2 + ($i % 4) * .08)
        try { $canvas.FillEllipse($brush, [float]($x - $r), [float]($y - $r), [float](2 * $r), [float](2 * $r)) }
        finally { $brush.Dispose() }
    }
    $brush = Brush '9bc9d8' .22
    try { $canvas.FillEllipse($brush, 63, 552, 264, 44) } finally { $brush.Dispose() }

    $logo = [Drawing.Image]::FromFile((Join-Path $assets 'brand-pearl-ice-v1/penguin-pop-party-stacked.png'))
    $companion = [Drawing.Image]::FromFile((Join-Path $assets 'warm-morning-v1/companion.png'))
    try {
        # Match the existing logo frame and contain it within 258 by 176 at (195, 122).
        $width = 1291 * [Math]::Min(258 / 1291, 176 / 1083)
        $height = $width * 1083 / 1291
        $slot = [Drawing.Rectangle]::new(195 - $width / 2, 122 - $height / 2, $width, $height)
        $canvas.DrawImage($logo, $slot, 57, 5, 1291, 1083, [Drawing.GraphicsUnit]::Pixel)
        $canvas.DrawImage($companion, [Drawing.Rectangle]::new(100, 255, 190, 190))
    } finally { $logo.Dispose(); $companion.Dispose() }
    $bitmap.Save($temp, [Drawing.Imaging.ImageFormat]::Png)
    $output = Join-Path $assets 'warm-morning-v1/loading.webp'
    & ffmpeg -hide_banner -loglevel error -y -i $temp -map_metadata -1 -c:v libwebp -quality 92 -compression_level 6 $output
    if ($LASTEXITCODE -ne 0) { throw 'FFmpeg could not encode the loader artwork.' }
    Get-Item -LiteralPath $output | Select-Object Name, Length
} finally {
    $canvas.Dispose()
    $bitmap.Dispose()
    Remove-Item -LiteralPath $temp
}
