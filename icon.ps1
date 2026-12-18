# Draw the same lantern mark used in the desktop sidebar.
Add-Type -AssemblyName System.Drawing
$iconFile = [System.IO.BinaryWriter]::new([System.IO.File]::Create("$PSScriptRoot\bin\Lantern.ico"))
$sizes = @(16,24,32,48,64,128,256)
$offset = 6 + 16 * $sizes.Count
$frames = [System.Collections.Generic.List[byte[]]]::new()
try {
    $iconFile.Write([uint16]0)
    $iconFile.Write([uint16]1)
    $iconFile.Write([uint16]$sizes.Count)
    foreach ($size in $sizes) {
        $bitmap=[System.Drawing.Bitmap]::new($size,$size)
        $g=[System.Drawing.Graphics]::FromImage($bitmap)
        $g.SmoothingMode='AntiAlias'
        $g.ScaleTransform(($size/32),($size/32))
        $pen=[System.Drawing.Pen]::new([System.Drawing.Color]::FromArgb(255,172,106),2.3)
        $pen.LineJoin='Round'
        $pen.StartCap='Round'
        $pen.EndCap='Round'
        $g.DrawArc($pen,12,1,8,8,180,180)
        $g.DrawLine($pen,12,5,12,7)
        $g.DrawLine($pen,20,5,20,7)
        $g.DrawPolygon($pen,[System.Drawing.Point[]]@('9,7','23,7','27,15','23,25','9,25','5,15'))
        $g.DrawLines($pen,[System.Drawing.Point[]]@('14,7','12,15','14,25'))
        $g.DrawLines($pen,[System.Drawing.Point[]]@('18,7','20,15','18,25'))
        $g.DrawLine($pen,12,29,20,29)
        $stream=[System.IO.MemoryStream]::new()
        $bitmap.Save($stream,[System.Drawing.Imaging.ImageFormat]::Png)
        $frames.Add($stream.ToArray())
        $iconFile.Write([byte]($size % 256))
        $iconFile.Write([byte]($size % 256))
        $iconFile.Write([uint16]0)
        $iconFile.Write([uint16]1)
        $iconFile.Write([uint16]32)
        $iconFile.Write([int]$stream.Length)
        $iconFile.Write([int]$offset)
        $offset += $stream.Length
        $stream.Dispose()
        $pen.Dispose()
        $g.Dispose()
        $bitmap.Dispose()
    }
    foreach ($frame in $frames) { $iconFile.Write($frame) }
} finally { $iconFile.Dispose() }
