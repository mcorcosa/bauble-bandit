$ErrorActionPreference='Stop'
. (Join-Path $PSScriptRoot 'export-assets.ps1') -Rebuild
$manifest=Get-Content -LiteralPath (Join-Path $artifactRoot 'manifest.json') -Raw | ConvertFrom-Json
function New-Proof([int]$width,[int]$height) {
  $bitmap=[Drawing.Bitmap]::new($width,$height,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
  return $bitmap
}
function Proof-Graphics($bitmap) {
  $g=[Drawing.Graphics]::FromImage($bitmap)
  $g.Clear([Drawing.Color]::FromArgb(255,11,32,47))
  $g.InterpolationMode=[Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode=[Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.SmoothingMode=[Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint=[Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  return $g
}
function Draw-Asset($g,[string]$id,[float]$x,[float]$y,[float]$w,[float]$h) {
  $img=[Drawing.Bitmap]::new((Join-Path $artifactRoot ($id+'.png')))
  $g.DrawImage($img,[Drawing.RectangleF]::new($x,$y,$w,$h))
  $img.Dispose()
}
function Draw-Text($g,[string]$text,[float]$size,[string]$color,[float]$x,[float]$y,[float]$w,[float]$h) {
  $font=[Drawing.Font]::new('Segoe UI',$size,[Drawing.FontStyle]::Bold,[Drawing.GraphicsUnit]::Pixel)
  $brush=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml($color))
  $format=[Drawing.StringFormat]::new();$format.Alignment=[Drawing.StringAlignment]::Center;$format.LineAlignment=[Drawing.StringAlignment]::Center
  $g.DrawString($text,$font,$brush,[Drawing.RectangleF]::new($x,$y,$w,$h),$format)
  $format.Dispose();$brush.Dispose();$font.Dispose()
}
function Draw-Nine($g,[string]$id,[float]$x,[float]$y,[int]$w,[int]$h) {
  $record=$manifest.assets | Where-Object id -eq $id
  $s=$record.nineSlice
  $img=[Drawing.Bitmap]::new((Join-Path $artifactRoot ($id+'.png')))
  $stretched=[PolarExport]::NineSlice($img,$w*2,$h*2,$s.left,$s.top,$s.right,$s.bottom)
  if($id -eq 'panel_frosted_9s') {
    $path=[Drawing.Drawing2D.GraphicsPath]::new();$radius=32
    $path.AddArc($x+4,$y+4,$radius,$radius,180,90);$path.AddArc($x+$w-4-$radius,$y+4,$radius,$radius,270,90)
    $path.AddArc($x+$w-4-$radius,$y+$h-4-$radius,$radius,$radius,0,90);$path.AddArc($x+4,$y+$h-4-$radius,$radius,$radius,90,90);$path.CloseFigure()
    $brush=[Drawing.SolidBrush]::new([Drawing.ColorTranslator]::FromHtml('#082C41'));$g.FillPath($brush,$path);$brush.Dispose();$path.Dispose()
  }
  $g.DrawImage($stretched,[Drawing.RectangleF]::new($x,$y,$w,$h))
  $stretched.Dispose();$img.Dispose()
}
$colors=@('red','orange','yellow','green','blue','purple','cyan','pink')
$sheet=New-Proof 800 690;$g=Proof-Graphics $sheet
Draw-Text $g 'STATIC PENGUIN FAMILY' 24 '#F5F2DD' 0 12 800 40
Draw-Text $g '128px exports · same expression · dark/light alpha checks' 14 '#A4CDD7' 0 51 800 25
for($i=0;$i -lt 8;$i++) {
  $x=20+($i%4)*195;$y=90+[Math]::Floor($i/4)*230
  Draw-Text $g $colors[$i].ToUpperInvariant() 15 '#D8E9E7' $x $y 175 25
  Draw-Asset $g ('penguin_'+$colors[$i]) ($x+23) ($y+28) 128 128
  $cream=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(255,234,236,225));$g.FillRectangle($cream,[Drawing.RectangleF]::new($x+10,$y+166,155,58));$cream.Dispose()
  Draw-Asset $g ('penguin_'+$colors[$i]) ($x+27) ($y+169) 52 52
  Draw-Asset $g ('penguin_'+$colors[$i]) ($x+94) ($y+169) 52 52
  Draw-Asset $g 'lock_overlay_ice' ($x+94) ($y+169) 52 52
}
Draw-Text $g 'GAMEPLAY SIZE · 52px canvas / ~44px body' 15 '#D8E9E7' 0 560 800 28
for($i=0;$i -lt 8;$i++) {
  $x=75+$i*82;Draw-Asset $g 'tile_shadow_soft' $x 604 52 52;Draw-Asset $g ('penguin_'+$colors[$i]) $x 604 52 52
}
$g.Dispose();$sheet.Save((Join-Path $PSScriptRoot 'penguin-family-proof.png'),[Drawing.Imaging.ImageFormat]::Png);$sheet.Dispose()

$scene=New-Proof 780 1360;$g=Proof-Graphics $scene;$g.ScaleTransform(2,2)
Draw-Asset $g 'bg_polar_night_portrait' 0 0 390 680
Draw-Text $g 'PROJECT ROWSHIFT' 16 '#FFF5DE' 0 12 390 26
Draw-Nine $g 'score_panel_frosted_9s' 103 43 184 61
Draw-Text $g 'SCORE' 12 '#FFF5DE' 103 46 184 18
Draw-Text $g '7,178' 30 '#FFF5DE' 103 64 184 34
Draw-Asset $g 'button_ice_square' 22 48 48 48
Draw-Asset $g 'button_ice_square' 320 48 48 48
Draw-Text $g '‹' 38 '#053A49' 22 46 48 48
$ink=[Drawing.SolidBrush]::new([Drawing.Color]::FromArgb(255,5,58,73));$g.FillRectangle($ink,[Drawing.RectangleF]::new(336,63,5,19));$g.FillRectangle($ink,[Drawing.RectangleF]::new(347,63,5,19));$ink.Dispose()
Draw-Text $g 'Slide to match' 23 '#FFF5DE' 0 124 390 38
Draw-Asset $g 'board_well_polar' 30 202 330 330
Draw-Asset $g 'board_frame_ice' 3 175 384 384
$rows=@(@('red','yellow','red','orange','yellow','purple'),@('yellow','green','orange','red','green','orange'),@('blue','orange','green','blue','green','yellow'),@('yellow','red','yellow','orange','purple','red'),@('orange','red','yellow','red','blue','orange'),@('blue','purple','green','purple','blue','green'))
for($r=0;$r -lt 6;$r++){for($c=0;$c -lt 6;$c++){$x=31.5+$c*55;$y=203.5+$r*55;Draw-Asset $g 'tile_shadow_soft' $x $y 52 52;Draw-Asset $g ('penguin_'+$rows[$r][$c]) $x $y 52 52}}
Draw-Asset $g 'lock_overlay_ice' (31.5+3*55) (203.5+3*55) 52 52
Draw-Text $g 'Slide a row or column · Connect 3+' 12 '#F4F0DA' 8 570 374 28
Draw-Nine $g 'button_ice_wide_9s' 125 613 140 43
Draw-Text $g 'Restart' 19 '#053A49' 125 613 140 43
Draw-Text $g 'Asset composition preview · runtime integration pending' 8 '#A4CDD7' 0 663 390 14
$g.Dispose();$scene.Save((Join-Path $PSScriptRoot 'screen-composition-proof.png'),[Drawing.Imaging.ImageFormat]::Png);$scene.Dispose()

$proof=New-Proof 1000 1060;$g=Proof-Graphics $proof
Draw-Text $g 'NINE-SLICE AND UI PROOF' 24 '#F5F2DD' 0 12 1000 40
Draw-Text $g 'Every sample uses the exported PNG and manifest cap insets' 15 '#A4CDD7' 0 53 1000 26
Draw-Nine $g 'panel_frosted_9s' 20 100 250 170
Draw-Nine $g 'panel_frosted_9s' 300 100 420 170
Draw-Nine $g 'panel_frosted_9s' 750 100 220 300
Draw-Nine $g 'button_ice_wide_9s' 20 320 160 50
Draw-Nine $g 'button_ice_wide_9s' 220 320 300 50
Draw-Nine $g 'button_ice_wide_9s' 20 420 500 70
Draw-Nine $g 'score_panel_frosted_9s' 20 550 210 70
Draw-Nine $g 'score_panel_frosted_9s' 270 550 420 70
Draw-Nine $g 'score_panel_frosted_9s' 730 550 240 120
Draw-Nine $g 'toast_frosted_9s' 20 720 180 44
Draw-Nine $g 'toast_frosted_9s' 250 720 400 44
Draw-Nine $g 'toast_frosted_9s' 20 810 700 60
Draw-Asset $g 'button_ice_square' 790 745 120 120
Draw-Text $g 'Text and icons are separate runtime Pixi content.' 18 '#D8E9E7' 0 940 1000 40
Draw-Text $g 'No sprite frames or animations in this asset set.' 16 '#A4CDD7' 0 985 1000 30
$g.Dispose();$proof.Save((Join-Path $PSScriptRoot 'ui-slicing-proof.png'),[Drawing.Imaging.ImageFormat]::Png);$proof.Dispose()

$frame=[Drawing.Bitmap]::new((Join-Path $artifactRoot 'board_frame_ice.png'))
$l=384;while($l -gt 0 -and $frame.GetPixel($l,384).A -lt 16){$l--};$r=384;while($r -lt 767 -and $frame.GetPixel($r,384).A -lt 16){$r++}
$t=384;while($t -gt 0 -and $frame.GetPixel(384,$t).A -lt 16){$t--};$b=384;while($b -lt 767 -and $frame.GetPixel(384,$b).A -lt 16){$b++}
$frame.Dispose()
$red=[Drawing.Bitmap]::new((Join-Path $artifactRoot 'penguin_red.png'));$samples=@();foreach($point in @(@(64,35),@(64,55),@(64,85))){$samples+=$red.GetPixel($point[0],$point[1]).A};$red.Dispose()
$qa=[ordered]@{pngCount=$manifest.assets.Count;totalPngBytes=$manifest.totalBytes;frameTransparentCenterCross=@(($l+1),($t+1),($r-$l-1),($b-$t-1));penguinAlphaSamples=$samples;proofs=@('penguin-family-proof.png','screen-composition-proof.png','ui-slicing-proof.png');runtimeIntegration='not performed';accessibility='No accessibility glyphs; color-vision/device acceptance remains open.'}
$qa | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $PSScriptRoot 'QA.json') -Encoding utf8
Write-Output ($qa|ConvertTo-Json -Compress -Depth 4)
