# Draws the app icons (PNG) with System.Drawing: a white notepad on a blue background.
# Run with: npm run icons
Add-Type -AssemblyName System.Drawing
$ErrorActionPreference = 'Stop'
$target = Join-Path $PSScriptRoot '..\public\icons'
New-Item -ItemType Directory -Force $target | Out-Null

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

# $padding: share of the size kept around the notepad (maskable icons need a wide safe zone).
# $rounded: rounded background corners (iOS applies its own mask, so apple-touch-icon is square).
function Write-Icon([int]$size, [string]$name, [float]$padding, [bool]$rounded) {
    $bmp = New-Object System.Drawing.Bitmap $size, $size
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = 'AntiAlias'
    $g.Clear([System.Drawing.Color]::Transparent)

    $blue = [System.Drawing.ColorTranslator]::FromHtml('#2f6fdf')
    $bg = New-Object System.Drawing.SolidBrush $blue
    if ($rounded) {
        $g.FillPath($bg, (New-RoundedRect 0 0 $size $size ($size * 0.22)))
    } else {
        $g.FillRectangle($bg, 0, 0, $size, $size)
    }

    $s = $size * (1 - 2 * $padding)
    $x = ($size - $s * 0.78) / 2
    $y = ($size - $s) / 2
    $w = $s * 0.78
    $page = New-RoundedRect $x $y $w $s ($s * 0.08)
    $g.FillPath([System.Drawing.Brushes]::White, $page)

    # Ruled lines
    $line = New-Object System.Drawing.Pen ([System.Drawing.ColorTranslator]::FromHtml('#c7d5f3')), ($s * 0.045)
    $line.StartCap = 'Round'; $line.EndCap = 'Round'
    foreach ($i in 0..3) {
        $ly = $y + $s * (0.34 + $i * 0.15)
        $end = if ($i -eq 3) { $x + $w * 0.55 } else { $x + $w * 0.8 }
        $g.DrawLine($line, $x + $w * 0.2, $ly, $end, $ly)
    }

    # Binding at the top, in the "todo" green
    $green = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml('#1f9d6b'))
    $g.FillPath($green, (New-RoundedRect $x $y $w ($s * 0.18) ($s * 0.08)))
    $g.FillRectangle($green, $x, $y + $s * 0.09, $w, $s * 0.09)

    $bmp.Save((Join-Path $target $name), [System.Drawing.Imaging.ImageFormat]::Png)
    $g.Dispose(); $bmp.Dispose()
    Write-Host "public/icons/$name"
}

Write-Icon 180 'apple-touch-icon.png' 0.16 $false
Write-Icon 192 'icon-192.png' 0.14 $true
Write-Icon 512 'icon-512.png' 0.14 $true
Write-Icon 512 'icon-maskable-512.png' 0.24 $false
