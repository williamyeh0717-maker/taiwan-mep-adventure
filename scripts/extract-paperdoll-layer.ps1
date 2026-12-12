param(
  [Parameter(Mandatory = $true)][string]$BasePath,
  [Parameter(Mandatory = $true)][string]$EditedPath,
  [Parameter(Mandatory = $true)][string]$OutPath,
  [Parameter(Mandatory = $true)][string]$Slot,
  [int]$Threshold = 26,
  [switch]$NoMask
)

Add-Type -AssemblyName System.Drawing

$size = 512

# 1. 載入 512x512 透明素體 base.png
$baseBmp = New-Object System.Drawing.Bitmap($BasePath)

# 2. 載入 AI 局部改圖檔（若為 16:9 寬圖自動正中央裁切 1:1，再精準縮放至 512x512）
$rawEdit = [System.Drawing.Bitmap]::FromFile($EditedPath)
$editBmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$g = [System.Drawing.Graphics]::FromImage($editBmp)
$g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
$g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality

if ($rawEdit.Width -gt $rawEdit.Height) {
  $cropX = [int](($rawEdit.Width - $rawEdit.Height) / 2)
  $srcRect = New-Object System.Drawing.Rectangle($cropX, 0, $rawEdit.Height, $rawEdit.Height)
  $g.DrawImage($rawEdit, (New-Object System.Drawing.Rectangle(0, 0, $size, $size)), $srcRect, [System.Drawing.GraphicsUnit]::Pixel)
} else {
  $g.DrawImage($rawEdit, 0, 0, $size, $size)
}
$g.Dispose()
$rawEdit.Dispose()

# 採樣改圖檔四角落背景色（供過濾未變動背景）
$corners = @(
  $editBmp.GetPixel(4, 4),
  $editBmp.GetPixel($size - 5, 4),
  $editBmp.GetPixel(4, $size - 5),
  $editBmp.GetPixel($size - 5, $size - 5)
)
$bgR = [int](($corners | Measure-Object -Property R -Average).Average)
$bgG = [int](($corners | Measure-Object -Property G -Average).Average)
$bgB = [int](($corners | Measure-Object -Property B -Average).Average)

# 部位防呆保護範圍（避免 AI 改手套時不小心讓臉部產生微弱雜點）
$maskBounds = @{
  "head"   = @(110, 0, 405, 195)
  "body"   = @(135, 130, 380, 345)
  "gloves" = @(100, 235, 420, 400)
  "feet"   = @(120, 395, 400, 512)
  "weapon" = @(0, 90, 460, 470)
}
$mb = $maskBounds[$Slot]

$rect = New-Object System.Drawing.Rectangle(0, 0, $size, $size)
$baseData = $baseBmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$editData = $editBmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::ReadWrite, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)

$byteCount = [Math]::Abs($editData.Stride) * $size
$basePx = New-Object byte[] $byteCount
$editPx = New-Object byte[] $byteCount
$outPx  = New-Object byte[] $byteCount
[System.Runtime.InteropServices.Marshal]::Copy($baseData.Scan0, $basePx, 0, $byteCount)
[System.Runtime.InteropServices.Marshal]::Copy($editData.Scan0, $editPx, 0, $byteCount)

$threshSq = $Threshold * $Threshold
$bgThreshSq = 28 * 28
$keptCount = 0

for ($y = 0; $y -lt $size; $y++) {
  for ($x = 0; $x -lt $size; $x++) {
    $off = ($y * $size + $x) * 4
    if (-not $NoMask) {
      if ($x -lt $mb[0] -or $x -gt $mb[2] -or $y -lt $mb[1] -or $y -gt $mb[3]) {
        continue
      }
    }

    $eb = $editPx[$off]
    $eg = $editPx[$off + 1]
    $er = $editPx[$off + 2]
    $ea = $editPx[$off + 3]
    if ($ea -lt 20) { continue }

    # 若與改圖檔純背景色幾乎相同，視為透明背景
    $bgr = $er - $bgR; $bgg = $eg - $bgG; $bgb = $eb - $bgB
    if (($bgr * $bgr + $bgg * $bgg + $bgb * $bgb) -le $bgThreshSq) {
      continue
    }

    $ba = $basePx[$off + 3]
    $keep = $false

    if ($ba -lt 30) {
      # 素體原本是透明處、改圖長出新物件（如安全帽頂、寬肩甲、大型武器）-> 保留！
      $keep = $true
    } else {
      # 素體原本有像素 -> 比對 RGB 差異是否超過門檻
      $dr = $er - $basePx[$off + 2]
      $dg = $eg - $basePx[$off + 1]
      $db = $eb - $basePx[$off]
      $diffSq = $dr * $dr + $dg * $dg + $db * $db
      if ($diffSq -ge $threshSq) {
        $keep = $true
      }
    }

    if ($keep) {
      $outPx[$off]     = $eb
      $outPx[$off + 1] = $eg
      $outPx[$off + 2] = $er
      $outPx[$off + 3] = $ea
      $keptCount++
    }
  }
}

# 簡易 3x3 孤立噪點移除（單一散點若四周不足 2 個鄰居則擦除）
$cleanPx = New-Object byte[] $byteCount
[Array]::Copy($outPx, $cleanPx, $byteCount)
for ($y = 1; $y -lt ($size - 1); $y++) {
  for ($x = 1; $x -lt ($size - 1); $x++) {
    $off = ($y * $size + $x) * 4
    if ($outPx[$off + 3] -eq 0) { continue }
    $nbr = 0
    if ($outPx[$off - 4 + 3] -gt 0) { $nbr++ }
    if ($outPx[$off + 4 + 3] -gt 0) { $nbr++ }
    if ($outPx[$off - ($size * 4) + 3] -gt 0) { $nbr++ }
    if ($outPx[$off + ($size * 4) + 3] -gt 0) { $nbr++ }
    if ($nbr -lt 2) {
      $cleanPx[$off + 3] = 0
      $keptCount--
    }
  }
}

$outBmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
$outData = $outBmp.LockBits($rect, [System.Drawing.Imaging.ImageLockMode]::WriteOnly, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
[System.Runtime.InteropServices.Marshal]::Copy($cleanPx, 0, $outData.Scan0, $byteCount)
$outBmp.UnlockBits($outData)

$baseBmp.UnlockBits($baseData)
$editBmp.UnlockBits($editData)
$baseBmp.Dispose()
$editBmp.Dispose()

$outDir = Split-Path -Parent $OutPath
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$outBmp.Save($OutPath, [System.Drawing.Imaging.ImageFormat]::Png)
$outBmp.Dispose()

Write-Output "Extracted $keptCount changed pixels -> $OutPath"
