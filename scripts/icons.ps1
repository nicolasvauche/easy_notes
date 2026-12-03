# Draws the app icons (PNG) with System.Drawing: an "E" behind an "N" (Easy Notes), with a voice
# bubble for dictation, on the purple of the app. Run with: npm run icons
#
# Drawn on a 130 x 130 grid, then scaled to each size.
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'
$target = Join-Path $PSScriptRoot '..\public\icons'
New-Item -ItemType Directory -Force $target | Out-Null

$purple = [System.Drawing.ColorTranslator]::FromHtml('#534AB7')
$lavender = [System.Drawing.ColorTranslator]::FromHtml('#AFA9EC')
$white = [System.Drawing.Color]::White

function New-RoundedRect([float]$x, [float]$y, [float]$w, [float]$h, [float]$r) {
    $path = New-Object System.Drawing.Drawing2D.GraphicsPath
    $d = $r * 2
    $path.AddArc($x, $y, $d, $d, 180, 90)
    $path.AddArc($x + $w - $d, $y, $d, $d, 270, 90)
    $path.AddArc($x + $w - $d, $y + $h - $d, $d, $d, 0, 90)
    $path.AddArc($x, $y + $h - $d, $d, $d, 90, 90)
    $path.CloseFigure()
    return $path
}

function New-Pen([System.Drawing.Color]$color, [float]$width) {
    $pen = New-Object System.Drawing.Pen $color, $width
    $pen.StartCap = 'Round'; $pen.EndCap = 'Round'; $pen.LineJoin = 'Round'
    return $pen
}

function Point([float]$x, [float]$y) { New-Object System.Drawing.PointF $x, $y }

# $scale: size of the drawing (maskable icons need a wide safe zone: Android crops them to a circle).
# $rounded: rounded background corners (iOS applies its own mask, so apple-touch-icon is square).
function Write-Icon([int]$size, [string]$name, [float]$scale, [bool]$rounded) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.PixelOffsetMode = 'HighQuality'
    $g.Clear([System.Drawing.Color]::Transparent)

    $bg = New-Object System.Drawing.SolidBrush $purple
    if ($rounded) {
        $g.FillPath($bg, (New-RoundedRect 0 0 $size $size ($size * 0.22)))
    } else {
        $g.FillRectangle($bg, 0, 0, $size, $size)
    }

    # 130-unit grid, centred, drawing shifted so that letters and bubble together sit in the middle.
    $g.TranslateTransform($size / 2, $size / 2)
    $g.ScaleTransform($size / 130 * $scale, $size / 130 * $scale)
    $g.TranslateTransform(-65 - 3, -65 + 5)

    # E, small, behind
    $e = New-Pen $lavender 8
    $g.DrawLines($e, [System.Drawing.PointF[]]@((Point 50 27), (Point 26 27), (Point 26 62), (Point 50 62)))
    $g.DrawLine($e, 26, 44.5, 44, 44.5)

    # N, in front, with a thin purple gap where it crosses the E
    $nPoints = [System.Drawing.PointF[]]@((Point 46 98), (Point 46 52), (Point 78 98), (Point 78 52))
    $g.DrawLines((New-Pen $purple 16), $nPoints)
    $g.DrawLines((New-Pen $white 10), $nPoints)

    # Voice bubble, top right
    $bubble = New-RoundedRect 78 18 38 28 8
    $g.FillPath((New-Object System.Drawing.SolidBrush $white), $bubble)
    $g.FillPolygon((New-Object System.Drawing.SolidBrush $white), [System.Drawing.PointF[]]@((Point 94 45), (Point 86 53), (Point 86 45)))
    $wave = New-Pen $purple 3
    foreach ($bar in @(@(88.5, 12.5, 15.5), @(94.5, 8.5, 19.5), @(100.5, 10.5, 17.5), @(106.5, 13.5, 14.5))) {
        $g.DrawLine($wave, $bar[0], 18 + $bar[1], $bar[0], 18 + $bar[2])
    }

    $bmp.Save((Join-Path $target $name), [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
    Write-Host "public/icons/$name"
}

Write-Icon 180 'apple-touch-icon.png' 1 $false
Write-Icon 192 'icon-192.png' 1 $true
Write-Icon 512 'icon-512.png' 1 $true
Write-Icon 512 'icon-maskable-512.png' 0.78 $false
