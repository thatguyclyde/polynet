Add-Type -AssemblyName System.Drawing

$ErrorActionPreference = 'Stop'
$sourcePath = Join-Path $PWD 'public/icons/logo.png'
if (-not (Test-Path $sourcePath)) { throw "Missing logo source: $sourcePath" }

$source = [System.Drawing.Bitmap]::FromFile((Resolve-Path $sourcePath))

function Get-LogoBounds([System.Drawing.Bitmap] $image) {
    $minX = $image.Width
    $minY = $image.Height
    $maxX = -1
    $maxY = -1
    for ($y = 0; $y -lt $image.Height; $y++) {
        for ($x = 0; $x -lt $image.Width; $x++) {
            $pixel = $image.GetPixel($x, $y)
            $visible = $pixel.A -gt 16
            if ($visible -and ($pixel.R -ne 255 -or $pixel.G -ne 255 -or $pixel.B -ne 255 -or $pixel.A -ne 0)) {
                if ($x -lt $minX) { $minX = $x }
                if ($y -lt $minY) { $minY = $y }
                if ($x -gt $maxX) { $maxX = $x }
                if ($y -gt $maxY) { $maxY = $y }
            }
        }
    }
    if ($maxX -lt 0) { return [System.Drawing.Rectangle]::FromLTRB(0, 0, $image.Width, $image.Height) }
    return [System.Drawing.Rectangle]::FromLTRB($minX, $minY, $maxX + 1, $maxY + 1)
}

function Convert-ToSquare([System.Drawing.Image] $image, [int] $size, [float] $coverage, [bool] $opaque, [System.Drawing.Color] $background) {
    $canvas = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $canvas.SetResolution($image.HorizontalResolution, $image.VerticalResolution)
    $graphics = [System.Drawing.Graphics]::FromImage($canvas)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality

    if ($opaque) { $graphics.Clear($background) } else { $graphics.Clear([System.Drawing.Color]::Transparent) }

    $available = [double]$size * $coverage
    $scale = [Math]::Min($available / $image.Width, $available / $image.Height)
    $drawWidth = [int][Math]::Round($image.Width * $scale)
    $drawHeight = [int][Math]::Round($image.Height * $scale)
    $drawX = [int][Math]::Round(($size - $drawWidth) / 2)
    $drawY = [int][Math]::Round(($size - $drawHeight) / 2)
    $graphics.DrawImage($image, [System.Drawing.Rectangle]::new($drawX, $drawY, $drawWidth, $drawHeight))
    $graphics.Dispose()
    return $canvas
}

function Save-Png([System.Drawing.Bitmap] $image, [string] $path) {
    $image.Save((Join-Path $PWD $path), [System.Drawing.Imaging.ImageFormat]::Png)
}

$bounds = Get-LogoBounds $source
$logo = New-Object System.Drawing.Bitmap($bounds.Width, $bounds.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$logoGraphics = [System.Drawing.Graphics]::FromImage($logo)
$logoGraphics.SmoothingMode = [System.Drawing.SmoothingMode]::HighQuality
$logoGraphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$logoGraphics.DrawImage($source, [System.Drawing.Rectangle]::new(0, 0, $bounds.Width, $bounds.Height), $bounds, [System.Drawing.GraphicsUnit]::Pixel)
$logoGraphics.Dispose()

$theme = [System.Drawing.Color]::FromArgb(255, 124, 58, 237)
$white = [System.Drawing.Color]::White
$icon192 = Convert-ToSquare $logo 192 0.72 $true $white
$icon512 = Convert-ToSquare $logo 512 0.72 $true $white
$maskable = Convert-ToSquare $logo 512 0.60 $true $white
Save-Png $icon192 'public/icons/icon-192.png'
Save-Png $icon512 'public/icons/icon-512.png'
Save-Png $maskable 'public/icons/maskable-icon-512-v3.png'

$apple = Convert-ToSquare $logo 180 0.72 $true $white
Save-Png $apple 'public/apple-touch-icon.png'
Save-Png $apple 'public/icons/apple-touch-icon.png'

foreach ($size in @(16, 32, 48)) {
    $favicon = Convert-ToSquare $logo $size 0.82 $false $theme
    Save-Png $favicon "public/favicon-$size`x$size.png"
    if ($size -ne 48) { Save-Png $favicon "public/icons/favicon-$size`x$size.png" }
    if ($size -eq 48) { Save-Png $favicon 'public/icons/favicon-48x48.png' }
    $favicon.Dispose()
}

$icon192.Dispose(); $icon512.Dispose(); $maskable.Dispose(); $apple.Dispose(); $logo.Dispose(); $source.Dispose()

Write-Host "Generated PolyNet logo derivatives from public/logo.png"
