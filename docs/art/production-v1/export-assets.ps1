param([switch]$Rebuild)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
$artifactRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../../public/assets/polar-v1'))
$projectRoot = [System.IO.Path]::GetFullPath((Join-Path $PSScriptRoot '../../..'))
if (-not $artifactRoot.StartsWith($projectRoot + [IO.Path]::DirectorySeparatorChar, [StringComparison]::OrdinalIgnoreCase)) { throw 'Output must stay inside Rowshift.' }
New-Item -ItemType Directory -Path $artifactRoot -Force | Out-Null
$spec = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'PROMPTS-v2.json') -Raw | ConvertFrom-Json
$drawingDir = Split-Path -Parent ([System.Drawing.Bitmap].Assembly.Location)
Add-Type -ReferencedAssemblies @([System.Drawing.Bitmap].Assembly.Location, [System.Drawing.Point].Assembly.Location, (Join-Path $drawingDir 'System.Private.Windows.GdiPlus.dll'), (Join-Path $drawingDir 'System.Private.Windows.Core.dll')) -TypeDefinition @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Drawing.Drawing2D;
using System.Runtime.InteropServices;
public static class PolarExport {
  public static Graphics GraphicsFor(Bitmap bitmap) {
    var g = Graphics.FromImage(bitmap);
    g.CompositingMode = CompositingMode.SourceCopy;
    g.InterpolationMode = InterpolationMode.HighQualityBicubic;
    g.PixelOffsetMode = PixelOffsetMode.HighQuality;
    g.SmoothingMode = SmoothingMode.AntiAlias;
    return g;
  }
  public static Rectangle AlphaBounds(Bitmap bitmap, bool clean) {
    int w=bitmap.Width,h=bitmap.Height,n=w*h;
    var data=bitmap.LockBits(new Rectangle(0,0,w,h),ImageLockMode.ReadWrite,PixelFormat.Format32bppArgb);
    byte[] raw=new byte[data.Stride*h]; Marshal.Copy(data.Scan0,raw,0,raw.Length);
    if(clean) {
      int[] labels=new int[n]; int[] queue=new int[n]; int next=0,best=0,bestCount=0;
      for(int i=0;i<n;i++) {
        if(labels[i]!=0 || raw[(i/w)*data.Stride+(i%w)*4+3]<32) continue;
        int label=++next,start=0,end=0; labels[i]=label; queue[end++]=i;
        while(start<end) {
          int p=queue[start++],x=p%w,y=p/w;
          for(int direction=0;direction<4;direction++) {
            int q=-1;
            if(direction==0&&x>0)q=p-1; if(direction==1&&x<w-1)q=p+1;
            if(direction==2&&y>0)q=p-w; if(direction==3&&y<h-1)q=p+w;
            if(q<0 || labels[q]!=0 || raw[(q/w)*data.Stride+(q%w)*4+3]<32)continue;
            labels[q]=label;queue[end++]=q;
          }
        }
        if(end>bestCount){bestCount=end;best=label;}
      }
      if(bestCount==0)throw new Exception("No visible alpha component");
      for(int y=0;y<h;y++)for(int x=0;x<w;x++) {
        int i=y*w+x,offset=y*data.Stride+x*4; bool keep=labels[i]==best;
        // Retain a two-pixel antialiased fringe attached to the main silhouette.
        if(!keep && raw[offset+3]>0) {
          for(int dy=-2;dy<=2&&!keep;dy++)for(int dx=-2;dx<=2&&!keep;dx++) {
            int xx=x+dx,yy=y+dy;
            if(xx>=0&&xx<w&&yy>=0&&yy<h&&labels[yy*w+xx]==best)keep=true;
          }
        }
        if(!keep){raw[offset]=0;raw[offset+1]=0;raw[offset+2]=0;raw[offset+3]=0;}
      }
    }
    int left=w,top=h,right=-1,bottom=-1;
    for(int y=0;y<h;y++)for(int x=0;x<w;x++)if(raw[y*data.Stride+x*4+3]>8){left=Math.Min(left,x);top=Math.Min(top,y);right=Math.Max(right,x);bottom=Math.Max(bottom,y);}
    Marshal.Copy(raw,0,data.Scan0,raw.Length);bitmap.UnlockBits(data);
    if(right<left)throw new Exception("Empty image");
    return Rectangle.FromLTRB(left,top,right+1,bottom+1);
  }
  public static int[] AlphaStats(Bitmap bitmap) {
    var data=bitmap.LockBits(new Rectangle(0,0,bitmap.Width,bitmap.Height),ImageLockMode.ReadOnly,PixelFormat.Format32bppArgb);
    byte[] raw=new byte[data.Stride*bitmap.Height];Marshal.Copy(data.Scan0,raw,0,raw.Length);
    int zero=0,partial=0,solid=0;
    for(int y=0;y<bitmap.Height;y++)for(int x=0;x<bitmap.Width;x++){byte a=raw[y*data.Stride+x*4+3];if(a==0)zero++;else if(a==255)solid++;else partial++;}
    bitmap.UnlockBits(data);return new[]{zero,partial,solid};
  }
  public static Bitmap Resize(Bitmap source, Rectangle crop, int width,int height,Rectangle destination) {
    var output=new Bitmap(width,height,PixelFormat.Format32bppArgb);
    using(var g=GraphicsFor(output)) {g.Clear(Color.Transparent); using(var attr=new ImageAttributes()){attr.SetWrapMode(WrapMode.TileFlipXY);g.DrawImage(source,destination,crop.X,crop.Y,crop.Width,crop.Height,GraphicsUnit.Pixel,attr);}}
    return output;
  }
  public static Bitmap NineSlice(Bitmap source,int width,int height,int left,int top,int right,int bottom) {
    var result=new Bitmap(width,height,PixelFormat.Format32bppArgb);
    int[] sx={0,left,source.Width-right,source.Width},sy={0,top,source.Height-bottom,source.Height};
    int[] dx={0,left,width-right,width},dy={0,top,height-bottom,height};
    using(var g=GraphicsFor(result)) for(int y=0;y<3;y++)for(int x=0;x<3;x++) {
      var destination=new Rectangle(dx[x],dy[y],dx[x+1]-dx[x],dy[y+1]-dy[y]);
      using(var attr=new ImageAttributes()){attr.SetWrapMode(WrapMode.TileFlipXY);g.DrawImage(source,destination,sx[x],sy[y],sx[x+1]-sx[x],sy[y+1]-sy[y],GraphicsUnit.Pixel,attr);}
    }
    return result;
  }
  public static Bitmap RegisterFrame(Bitmap source) {
    int cx=source.Width/2,cy=source.Height/2,l=cx,r=cx,t=cy,b=cy;
    while(l>0&&source.GetPixel(l,cy).A<16)l--;while(r<source.Width-1&&source.GetPixel(r,cy).A<16)r++;
    while(t>0&&source.GetPixel(cx,t).A<16)t--;while(b<source.Height-1&&source.GetPixel(cx,b).A<16)b++;
    float sx=660f/(r-l-1),sy=660f/(b-t-1);
    float mx=(l+1+r)/2f,my=(t+1+b)/2f;
    var result=new Bitmap(768,768,PixelFormat.Format32bppArgb);
    using(var g=GraphicsFor(result)){g.Clear(Color.Transparent);g.DrawImage(source,new RectangleF(384-sx*mx,384-sy*my,768*sx,768*sy));}
    return result;
  }
}
'@
$manifest = [ordered]@{ version=1; date='2026-11-07'; status='static assets generated; runtime integration not performed'; baseScene=@(390,680); nominalDensity=2; assets=@() }
foreach($record in $spec.records) {
  $target = Join-Path $artifactRoot ($record.id + '.png')
  if ((Test-Path -LiteralPath $target) -and -not $Rebuild) { throw "Refusing overwrite: $target. Pass -Rebuild for deterministic export only." }
  $loaded = [Drawing.Bitmap]::new([string]$record.source)
  $source = [Drawing.Bitmap]::new($loaded.Width,$loaded.Height,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $sg = [PolarExport]::GraphicsFor($source); $sg.DrawImageUnscaled($loaded,0,0);$sg.Dispose();$loaded.Dispose()
  $bounds = [Drawing.Rectangle]::new(0,0,$source.Width,$source.Height)
  $width=[int]$record.size[0];$height=[int]$record.size[1]
  $destination=[Drawing.Rectangle]::new(0,0,$width,$height)
  if($record.alpha) {
    $clean = $record.id -ne 'tile_shadow_soft'
    $bounds=[PolarExport]::AlphaBounds($source,$clean)
    if($record.id -like 'penguin_*') {
      $scale=[Math]::Min(108.0/$bounds.Width,108.0/$bounds.Height)
      $dw=[int][Math]::Round($bounds.Width*$scale);$dh=[int][Math]::Round($bounds.Height*$scale)
      $destination=[Drawing.Rectangle]::new([int][Math]::Round((128-$dw)/2.0),116-$dh,$dw,$dh)
    } elseif($record.id -eq 'tile_shadow_soft') {
      $destination=[Drawing.Rectangle]::new(18,106,92,20)
    } elseif($record.id -eq 'lock_overlay_ice') {
      $destination=[Drawing.Rectangle]::new(8,62,112,60)
    } elseif($record.id -eq 'board_frame_ice') {
      # Keep the generated frame registration; its central opening is checked in the proof.
      $bounds=[Drawing.Rectangle]::new(0,0,$source.Width,$source.Height)
    } else {
      $destination=[Drawing.Rectangle]::new(2,2,$width-4,$height-4)
    }
  } elseif($record.id -eq 'bg_polar_night_portrait') {
    $ratio=$width/[double]$height
    if($source.Width/$source.Height -gt $ratio){$cw=[int][Math]::Round($source.Height*$ratio);$bounds=[Drawing.Rectangle]::new([int](($source.Width-$cw)/2),0,$cw,$source.Height)}
    else {$ch=[int][Math]::Round($source.Width/$ratio);$bounds=[Drawing.Rectangle]::new(0,[int](($source.Height-$ch)/2),$source.Width,$ch)}
  }
  $output=[PolarExport]::Resize($source,$bounds,$width,$height,$destination)
  if($record.id -eq 'board_frame_ice'){$registered=[PolarExport]::RegisterFrame($output);$output.Dispose();$output=$registered}
  $output.Save($target,[Drawing.Imaging.ImageFormat]::Png)
  $stats=[PolarExport]::AlphaStats($output)
  if($record.alpha -and $stats[0] -eq 0){throw "No transparency: $($record.id)"}
  if(-not $record.alpha -and $stats[0]+$stats[1] -gt 0){throw "Unexpected transparency: $($record.id)"}
  $visible=[PolarExport]::AlphaBounds($output,$false)
  $entry=[ordered]@{id=$record.id;file=($record.id+'.png');width=$width;height=$height;alpha=[bool]$record.alpha;anchor=@(0.5,0.5);visibleBounds=@($visible.X,$visible.Y,$visible.Width,$visible.Height);bytes=(Get-Item -LiteralPath $target).Length;alphaPixels=@{transparent=$stats[0];partial=$stats[1];opaque=$stats[2]}}
  if($record.nineSlice){$entry.nineSlice=@{left=[int]$record.nineSlice[0];top=[int]$record.nineSlice[1];right=[int]$record.nineSlice[2];bottom=[int]$record.nineSlice[3]}}
  if($record.id -like 'penguin_*'){$entry.displaySize=52;$entry.note='52px canvas gives approximately44px visible body in a55px cell; common foot baseline116/128.'}
  if($record.id -eq 'panel_frosted_9s'){$entry.fill='Draw a flat #082C41 rounded Pixi Graphics panel behind this hollow frame; no raster face.'}
  if($record.id -eq 'board_frame_ice'){$entry.displaySize=384;$entry.nominalInnerOpening=660;$entry.note='Center over330px board; see README for measured alpha opening.'}
  if($record.id -eq 'board_well_polar'){$entry.anchor=@(0,0);$entry.displaySize=330}
  $manifest.assets+=,$entry
  $output.Dispose();$source.Dispose()
}
$manifest.totalBytes=($manifest.assets | ForEach-Object { [long]$_.bytes } | Measure-Object -Sum).Sum
$manifest | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $artifactRoot 'manifest.json') -Encoding utf8
Write-Output "Exported $($manifest.assets.Count) PNGs; $($manifest.totalBytes) bytes."
