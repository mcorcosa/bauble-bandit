$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
# Load only reusable image-export helpers, without executing earlier asset exports.
$helperSource=Get-Content -LiteralPath (Join-Path $PSScriptRoot '../production-v1/export-assets.ps1') -Raw
$typeCode=[regex]::Match($helperSource,"(?s)-TypeDefinition @'\r?\n(.*?)\r?\n'@").Groups[1].Value
if(-not $typeCode){throw 'Image helper declaration missing'}
$drawingDir=Split-Path -Parent ([Drawing.Bitmap].Assembly.Location)
Add-Type -TypeDefinition $typeCode -ReferencedAssemblies @([Drawing.Bitmap].Assembly.Location,[Drawing.Point].Assembly.Location,(Join-Path $drawingDir 'System.Private.Windows.GdiPlus.dll'),(Join-Path $drawingDir 'System.Private.Windows.Core.dll'))
$data=Get-Content -LiteralPath (Join-Path $PSScriptRoot 'PROMPTS.json') -Raw | ConvertFrom-Json
$assetDir=Join-Path $PSScriptRoot 'assets';New-Item -ItemType Directory -Path $assetDir -Force | Out-Null
$manifest=[ordered]@{date='2026-11-07';status='candidate revision; not installed in runtime';canvas=@(128,128);anchor=@(0.5,0.5);footBaseline=122;maximumVisibleExtent=116;assets=@()}
foreach($record in $data.records) {
  $target=Join-Path $assetDir ($record.id+'.png');if(Test-Path -LiteralPath $target){throw "Refusing to overwrite $target"}
  $loaded=[Drawing.Bitmap]::new([string]$record.source)
  $source=[Drawing.Bitmap]::new($loaded.Width,$loaded.Height,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $sg=[PolarExport]::GraphicsFor($source);$sg.DrawImageUnscaled($loaded,0,0);$sg.Dispose();$loaded.Dispose()
  $bounds=[PolarExport]::AlphaBounds($source,$true)
  $scale=[Math]::Min(116.0/$bounds.Width,116.0/$bounds.Height)
  $w=[int][Math]::Round($scale*$bounds.Width);$h=[int][Math]::Round($scale*$bounds.Height)
  $dest=[Drawing.Rectangle]::new([int][Math]::Round((128-$w)/2.0),122-$h,$w,$h)
  $output=[PolarExport]::Resize($source,$bounds,128,128,$dest)
  $output.Save($target,[Drawing.Imaging.ImageFormat]::Png)
  $stats=[PolarExport]::AlphaStats($output);if($stats[0] -eq 0){throw 'Transparency missing'}
  $vb=[PolarExport]::AlphaBounds($output,$false)
  $manifest.assets+=,[ordered]@{id=$record.id;color=$record.color;shape=$record.shape;file=('assets/'+$record.id+'.png');size=@(128,128);visibleBounds=@($vb.Left,$vb.Top,$vb.Right,$vb.Bottom);bytes=(Get-Item -LiteralPath $target).Length;alpha=@{zero=$stats[0];partial=$stats[1];opaque=$stats[2]};sha256=(Get-FileHash -LiteralPath $target -Algorithm SHA256).Hash.ToLowerInvariant();originalSha256=(Get-FileHash -LiteralPath $record.ref -Algorithm SHA256).Hash.ToLowerInvariant()}
  $source.Dispose();$output.Dispose()
}
$manifest.totalPngBytes=($manifest.assets|ForEach-Object{[long]$_.bytes}|Measure-Object -Sum).Sum
$manifest|ConvertTo-Json -Depth 7|Set-Content -LiteralPath (Join-Path $PSScriptRoot 'manifest.json') -Encoding utf8
function Draw-Label($g,$text,$size,$x,$y,$w,$h) {
  $font=[Drawing.Font]::new('Segoe UI',[single]$size,[Drawing.FontStyle]::Bold,[Drawing.GraphicsUnit]::Pixel)
  $brush=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(255,229,238,237));$format=[Drawing.StringFormat]::new();$format.Alignment=[Drawing.StringAlignment]::Center;$format.LineAlignment=[Drawing.StringAlignment]::Center
  $g.DrawString([string]$text,$font,$brush,[Drawing.RectangleF]::new($x,$y,$w,$h),$format);$font.Dispose();$brush.Dispose();$format.Dispose()
}
function Draw-Png($g,$path,$x,$y,$size) {
  $img=[Drawing.Bitmap]::new([string]$path);$g.DrawImage($img,[Drawing.RectangleF]::new($x,$y,$size,$size));$img.Dispose()
}
$sheet=[Drawing.Bitmap]::new(960,670,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g=[Drawing.Graphics]::FromImage($sheet);$g.Clear([Drawing.Color]::FromArgb(255,13,35,52));$g.InterpolationMode=[Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic;$g.TextRenderingHint=[Drawing.Text.TextRenderingHint]::AntiAliasGridFit
Draw-Label $g 'ROUNDER CONTOURS · SAME SHAPE FAMILIES' 24 0 8 960 45
Draw-Label $g 'Current / Revised · 128px source sprites · runtime unchanged' 14 0 53 960 26
for($i=0;$i -lt 8;$i++) {
  $record=$data.records[$i];$x=($i%4)*240;$y=95+[Math]::Floor($i/4)*280
  Draw-Label $g ($record.color.ToUpperInvariant()+' · '+$record.shape) 15 $x $y 240 25
  Draw-Label $g 'CURRENT' 11 ($x+9) ($y+32) 108 20;Draw-Label $g 'ROUNDER' 11 ($x+123) ($y+32) 108 20
  Draw-Png $g $record.ref ($x+9) ($y+53) 108;Draw-Png $g (Join-Path $assetDir ($record.id+'.png')) ($x+123) ($y+53) 108
  Draw-Label $g '52px gameplay canvas' 11 $x ($y+172) 240 20
  Draw-Png $g $record.ref ($x+37) ($y+198) 52;Draw-Png $g (Join-Path $assetDir ($record.id+'.png')) ($x+151) ($y+198) 52
}
$g.Dispose();$sheet.Save((Join-Path $PSScriptRoot 'comparison.png'),[Drawing.Imaging.ImageFormat]::Png);$sheet.Dispose()
Write-Output "Exported8 candidate sprites: $($manifest.totalPngBytes) bytes."
