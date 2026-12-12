param(
  [Parameter(Mandatory = $true)][string]$NakedPath,
  [Parameter(Mandatory = $true)][string]$EquippedPath,
  [Parameter(Mandatory = $true)][string]$OutDir
)

Add-Type -AssemblyName System.Drawing

$size = 512

function LoadCenterSquare512([string]$path) {
  $raw = [System.Drawing.Bitmap]::FromFile($path)
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  if ($raw.Width -gt $raw.Height) {
    $cropX = [int](($raw.Width - $raw.Height) / 2)
    $srcRect = New-Object System.Drawing.Rectangle($cropX, 0, $raw.Height, $raw.Height)
    $g.DrawImage($raw, (New-Object System.Drawing.Rectangle(0, 0, $size, $size)), $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
  } else {
    $g.DrawImage($raw, 0, 0, $size, $size)
  }
  $g.Dispose()
  $raw.Dispose()
  return $bmp
}

function SampleBg([System.Drawing.Bitmap]$bmp) {
  $m = $size - 5
  $pts = @(@(4,4), @($m,4), @(4,$m), @($m,$m))
  $r = 0; $g = 0; $b = 0
  foreach ($pt in $pts) {
    $c = $bmp.GetPixel($pt[0], $pt[1])
    $r += $c.R; $g += $c.G; $b += $c.B
  }
  return @([int]($r/4), [int]($g/4), [int]($b/4))
}

function RemoveOuterBg([System.Drawing.Bitmap]$bmp, [int[]]$bg, [int]$tol = 26) {
  $rect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
  $data = $bmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadWrite, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $bytes = [Math]::Abs($data.Stride) * $size
  $px = New-Object byte[] $bytes
  [System.Runtime.InteropServices.Marshal]::Copy($data.Scan0, $px, 0, $bytes)

  $visited = New-Object bool[] ($size * $size)
  $q = New-Object System.Collections.Generic.Queue[int]
  $tolSq = $tol * $tol

  for ($x = 0; $x -lt $size; $x++) {
    $q.Enqueue($x); $visited[$x] = $true
    $bot = ($size - 1) * $size + $x
    $q.Enqueue($bot); $visited[$bot] = $true
  }
  for ($y = 1; $y -lt ($size - 1); $y++) {
    $left = $y * $size
    $q.Enqueue($left); $visited[$left] = $true
    $right = $y * $size + ($size - 1)
    $q.Enqueue($right); $visited[$right] = $true
  }

  while ($q.Count -gt 0) {
    $idx = $q.Dequeue()
    $off = $idx * 4
    $dr = $px[$off + 2] - $bg[0]
    $dg = $px[$off + 1] - $bg[1]
    $db = $px[$off] - $bg[2]
    if (($dr * $dr + $dg * $dg + $db * $db) -le $tolSq) {
      $px[$off + 3] = 0
      $x = $idx % $size
      $y = [int](($idx - $x) / $size)
      if ($x -gt 0) { $n = $idx - 1; if (-not $visited[$n]) { $visited[$n] = $true; $q.Enqueue($n) } }
      if ($x -lt $size - 1) { $n = $idx + 1; if (-not $visited[$n]) { $visited[$n] = $true; $q.Enqueue($n) } }
      if ($y -gt 0) { $n = $idx - $size; if (-not $visited[$n]) { $visited[$n] = $true; $q.Enqueue($n) } }
      if ($y -lt $size - 1) { $n = $idx + $size; if (-not $visited[$n]) { $visited[$n] = $true; $q.Enqueue($n) } }
    }
  }

  # Clean 1px dark-navy anti-aliased fringe touching outer transparent bg
  $alphaCopy = New-Object byte[] ($size * $size)
  for ($i = 0; $i -lt ($size * $size); $i++) { $alphaCopy[$i] = $px[$i * 4 + 3] }
  $softSq = ($tol + 16) * ($tol + 16)
  for ($y = 1; $y -lt ($size - 1); $y++) {
    for ($x = 1; $x -lt ($size - 1); $x++) {
      $i = $y * $size + $x
      if ($alphaCopy[$i] -eq 0) { continue }
      $touchesBg = ($alphaCopy[$i - 1] -eq 0) -or ($alphaCopy[$i + 1] -eq 0) -or ($alphaCopy[$i - $size] -eq 0) -or ($alphaCopy[$i + $size] -eq 0)
      if ($touchesBg) {
        $off = $i * 4
        $dr = $px[$off + 2] - $bg[0]
        $dg = $px[$off + 1] - $bg[1]
        $db = $px[$off] - $bg[2]
        if (($dr * $dr + $dg * $dg + $db * $db) -le $softSq) {
          $px[$off + 3] = 0
        }
      }
    }
  }

  [System.Runtime.InteropServices.Marshal]::Copy($px, 0, $data.Scan0, $bytes)
  $bmp.UnlockBits($data)
}

function FillEnclosedHoles([bool[]]$mask) {
  # Flood-fill outside false pixels from border; any unvisited false pixel is an enclosed interior hole -> fill true!
  $ext = New-Object bool[] ($size * $size)
  $q = New-Object System.Collections.Generic.Queue[int]
  for ($x = 0; $x -lt $size; $x++) {
    if (-not $mask[$x]) { $ext[$x] = $true; $q.Enqueue($x) }
    $bot = ($size - 1) * $size + $x
    if (-not $mask[$bot]) { $ext[$bot] = $true; $q.Enqueue($bot) }
  }
  for ($y = 1; $y -lt ($size - 1); $y++) {
    $l = $y * $size; if (-not $mask[$l]) { $ext[$l] = $true; $q.Enqueue($l) }
    $r = $y * $size + ($size - 1); if (-not $mask[$r]) { $ext[$r] = $true; $q.Enqueue($r) }
  }
  while ($q.Count -gt 0) {
    $idx = $q.Dequeue()
    $x = $idx % $size
    $y = [int](($idx - $x) / $size)
    if ($x -gt 0) { $n = $idx - 1; if (-not $ext[$n] -and -not $mask[$n]) { $ext[$n] = $true; $q.Enqueue($n) } }
    if ($x -lt $size - 1) { $n = $idx + 1; if (-not $ext[$n] -and -not $mask[$n]) { $ext[$n] = $true; $q.Enqueue($n) } }
    if ($y -gt 0) { $n = $idx - $size; if (-not $ext[$n] -and -not $mask[$n]) { $ext[$n] = $true; $q.Enqueue($n) } }
    if ($y -lt $size - 1) { $n = $idx + $size; if (-not $ext[$n] -and -not $mask[$n]) { $ext[$n] = $true; $q.Enqueue($n) } }
  }
  $res = New-Object bool[] ($size * $size)
  for ($i = 0; $i -lt ($size * $size); $i++) {
    $res[$i] = -not $ext[$i]
  }
  return $res
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

$nakedBmp = LoadCenterSquare512 $NakedPath
$equipBmp = LoadCenterSquare512 $EquippedPath
$bgNaked = SampleBg $nakedBmp
$bgEquip = SampleBg $equipBmp

# 1. Generate clean base.png from naked image (exact same 512x512 crop!)
$baseOut = $nakedBmp.Clone()
RemoveOuterBg $baseOut $bgNaked 26
$basePath = Join-Path $OutDir "base.png"
$baseOut.Save($basePath, [System.Drawing.Imaging.ImageFormat]::Png)
$baseOut.Dispose()

# 2. Clean outer background of equipped image (preserving glowing cyan lightning!)
$equipFg = $equipBmp.Clone()
RemoveOuterBg $equipFg $bgEquip 22

$rect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
$nData = $nakedBmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$eData = $equipFg.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)

$bytes = [Math]::Abs($nData.Stride) * $size
$nPx = New-Object byte[] $bytes
$ePx = New-Object byte[] $bytes
[System.Runtime.InteropServices.Marshal]::Copy($nData.Scan0, $nPx, 0, $bytes)
[System.Runtime.InteropServices.Marshal]::Copy($eData.Scan0, $ePx, 0, $bytes)

# Helper to save a boolean mask from $ePx
function SaveMaskLayer([string]$slotName, [bool[]]$mask) {
  $outPx = New-Object byte[] $bytes
  $kept = 0
  $minX = $size; $maxX = 0; $minY = $size; $maxY = 0
  for ($y = 1; $y -lt ($size - 1); $y++) {
    for ($x = 1; $x -lt ($size - 1); $x++) {
      $idx = $y * $size + $x
      if (-not $mask[$idx]) { continue }
      $off = $idx * 4
      if ($ePx[$off + 3] -lt 20) { continue }
      # Filter isolated 1px speckles
      $nbr = 0
      if ($mask[$idx - 1]) { $nbr++ }
      if ($mask[$idx + 1]) { $nbr++ }
      if ($mask[$idx - $size]) { $nbr++ }
      if ($mask[$idx + $size]) { $nbr++ }
      if ($nbr -lt 2) { continue }
      $outPx[$off]     = $ePx[$off]
      $outPx[$off + 1] = $ePx[$off + 1]
      $outPx[$off + 2] = $ePx[$off + 2]
      $outPx[$off + 3] = $ePx[$off + 3]
      $kept++
      if ($x -lt $minX) { $minX = $x }
      if ($x -gt $maxX) { $maxX = $x }
      if ($y -lt $minY) { $minY = $y }
      if ($y -gt $maxY) { $maxY = $y }
    }
  }
  $outBmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $oData = $outBmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::WriteOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  [System.Runtime.InteropServices.Marshal]::Copy($outPx, 0, $oData.Scan0, $bytes)
  $outBmp.UnlockBits($oData)
  $outFile = Join-Path $OutDir "${slotName}_default.png"
  $outBmp.Save($outFile, [System.Drawing.Imaging.ImageFormat]::Png)
  $outBmp.Dispose()
  Write-Output "SLOT $slotName -> $outFile | pixels=$kept | bbox=($minX,$minY)-($maxX,$maxY)"
}

# === SLOT 1: HEAD (100% solid helmet foreground, y=20..140, zero collar/shoulder bleed, zero visor holes!) ===
$headMask = New-Object bool[] ($size * $size)
for ($y = 20; $y -le 140; $y++) {
  for ($x = 185; $x -le 328; $x++) {
    $idx = $y * $size + $x
    if ($ePx[$idx * 4 + 3] -ge 20) { $headMask[$idx] = $true }
  }
}
SaveMaskLayer "head" $headMask

# === SLOT 2: BODY (chest cable harness: diff against naked inside torso + enclose holes, excluding gloves & white shirt sleeves/collar) ===
$bodyMask = New-Object bool[] ($size * $size)
$diffSqBody = 26 * 26
for ($y = 141; $y -le 262; $y++) {
  # Narrow x range below y=218 so gauntlets never enter body mask
  $xMin = if ($y -ge 218) { 214 } else { 208 }
  $xMax = if ($y -ge 218) { 298 } else { 304 }
  for ($x = $xMin; $x -le $xMax; $x++) {
    $idx = $y * $size + $x
    $off = $idx * 4
    if ($ePx[$off + 3] -lt 20) { continue }
    $dr = $ePx[$off + 2] - $nPx[$off + 2]
    $dg = $ePx[$off + 1] - $nPx[$off + 1]
    $db = $ePx[$off] - $nPx[$off]
    if (($dr * $dr + $dg * $dg + $db * $db) -ge $diffSqBody) {
      # Skip pale white shirt collar pixels at very top center (y <= 165, x 240..272)
      $isWhiteShirt = ($ePx[$off + 2] -gt 205 -and $ePx[$off + 1] -gt 205 -and $ePx[$off] -gt 205)
      if ($y -le 168 -and $x -ge 236 -and $x -le 276 -and $isWhiteShirt) { continue }
      $bodyMask[$idx] = $true
    }
  }
}
$bodyFilled = FillEnclosedHoles $bodyMask
SaveMaskLayer "body" $bodyFilled

# === SLOT 3: GLOVES (100% solid gauntlets + fingers + glowing lightning on left & right arms, zero holes & zero pant-edge bleed!) ===
$glovesMask = New-Object bool[] ($size * $size)
for ($y = 228; $y -le 328; $y++) {
  for ($x = 155; $x -le 358; $x++) {
    if ($x -gt 208 -and $x -lt 304) { continue }
    $idx = $y * $size + $x
    if ($ePx[$idx * 4 + 3] -ge 20) { $glovesMask[$idx] = $true }
  }
}
SaveMaskLayer "gloves" $glovesMask

# === SLOT 4: FEET (100% solid glowing boots foreground, y=412..498, zero pant-leg specks!) ===
$feetMask = New-Object bool[] ($size * $size)
for ($y = 412; $y -le 498; $y++) {
  for ($x = 165; $x -le 348; $x++) {
    $idx = $y * $size + $x
    if ($ePx[$idx * 4 + 3] -ge 20) { $feetMask[$idx] = $true }
  }
}
SaveMaskLayer "feet" $feetMask

$nakedBmp.UnlockBits($nData)
$equipFg.UnlockBits($eData)
$nakedBmp.Dispose()
$equipBmp.Dispose()
$equipFg.Dispose()
