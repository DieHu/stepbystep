Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
Set-Location 'D:\AIGame\stepbystep'
New-Item -ItemType Directory -Force -Path 'softcopy\flowcharts' | Out-Null
Add-Type -AssemblyName System.Drawing

function Draw-RoundedRect($g, $pen, $brush, $x, $y, $w, $h) {
  $r = 12
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddArc([int]$x, [int]$y, $r * 2, $r * 2, 180, 90)
  $path.AddArc([int]($x + $w - $r * 2), [int]$y, $r * 2, $r * 2, 270, 90)
  $path.AddArc([int]($x + $w - $r * 2), [int]($y + $h - $r * 2), $r * 2, $r * 2, 0, 90)
  $path.AddArc([int]$x, [int]($y + $h - $r * 2), $r * 2, $r * 2, 90, 90)
  $path.CloseAllFigures()
  $g.FillPath($brush, $path)
  $g.DrawPath($pen, $path)
  $path.Dispose()
}

function Draw-Diamond($g, $pen, $brush, $cx, $cy, $w, $h) {
  $pts = @(
    (New-Object System.Drawing.Point([int]$cx, [int]($cy - $h / 2))),
    (New-Object System.Drawing.Point([int]($cx + $w / 2), [int]$cy)),
    (New-Object System.Drawing.Point([int]$cx, [int]($cy + $h / 2))),
    (New-Object System.Drawing.Point([int]($cx - $w / 2), [int]$cy))
  )
  $g.FillPolygon($brush, $pts)
  $g.DrawPolygon($pen, $pts)
}

function Draw-Arrow($g, $pen, $x1, $y1, $x2, $y2) {
  $g.DrawLine($pen, [single]$x1, [single]$y1, [single]$x2, [single]$y2)
  $ang = [Math]::Atan2(($y2 - $y1), ($x2 - $x1))
  $s = 10.0
  $ax1 = $x2 - $s * [Math]::Cos($ang - 0.4)
  $ay1 = $y2 - $s * [Math]::Sin($ang - 0.4)
  $ax2 = $x2 - $s * [Math]::Cos($ang + 0.4)
  $ay2 = $y2 - $s * [Math]::Sin($ang + 0.4)
  $g.DrawLine($pen, [single]$x2, [single]$y2, [single]$ax1, [single]$ay1)
  $g.DrawLine($pen, [single]$x2, [single]$y2, [single]$ax2, [single]$ay2)
}

function Draw-CenterText($g, $text, $font, $x, $y, $w, $h) {
  $sf = New-Object System.Drawing.StringFormat
  $sf.Alignment = [System.Drawing.StringAlignment]::Center
  $sf.LineAlignment = [System.Drawing.StringAlignment]::Center
  $rect = New-Object System.Drawing.RectangleF([single]$x, [single]$y, [single]$w, [single]$h)
  $g.DrawString($text, $font, [System.Drawing.Brushes]::Black, $rect, $sf)
}

function Save-Chart([string]$file, [int]$W, [int]$H, [scriptblock]$draw) {
  $bmp = New-Object System.Drawing.Bitmap $W, $H
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.Clear([System.Drawing.Color]::White)
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::ClearTypeGridFit
  & $draw $g
  $full = Join-Path (Get-Location) $file
  $bmp.Save($full, [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose()
  $bmp.Dispose()
  Write-Host "OK $full"
}

$titleFont = New-Object System.Drawing.Font('Microsoft YaHei UI', 14, [System.Drawing.FontStyle]::Bold)
$boxFont = New-Object System.Drawing.Font('Microsoft YaHei UI', 10)
$smallFont = New-Object System.Drawing.Font('Microsoft YaHei UI', 9)
$pen = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(42, 26, 20), 2)
$penThin = New-Object System.Drawing.Pen ([System.Drawing.Color]::FromArgb(93, 64, 55), 1.5)
$brushStart = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(232, 245, 233))
$brushProc = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 251, 243))
$brushDec = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(255, 243, 224))
$brushEnd = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::FromArgb(232, 234, 246))
$gray = New-Object System.Drawing.SolidBrush ([System.Drawing.Color]::DimGray)

# 6.1
Save-Chart 'softcopy\flowcharts\flow_6_1_boot.png' 820 980 {
  param($g)
  $g.DrawString('图6-1 软件启动与主流程', $titleFont, [System.Drawing.Brushes]::Black, 240, 24)
  $cx = 410; $bw = 360; $bh = 52
  $ys = @(100, 200, 300, 400, 500, 600, 720)
  $g.FillEllipse($brushStart, $cx - 70, $ys[0] - 22, 140, 44)
  $g.DrawEllipse($pen, $cx - 70, $ys[0] - 22, 140, 44)
  Draw-CenterText $g '开始' $boxFont ($cx - 70) ($ys[0] - 22) 140 44

  $steps = @(
    '创建 Canvas，读取系统信息',
    '初始化绘制参数',
    '预热字体与背景缓存',
    '进入首页 home',
    '等待用户操作'
  )
  for ($i = 0; $i -lt 5; $i++) {
    $y = $ys[$i + 1]
    Draw-RoundedRect $g $pen $brushProc ($cx - $bw / 2) ($y - $bh / 2) $bw $bh
    Draw-CenterText $g $steps[$i] $boxFont ($cx - $bw / 2) ($y - $bh / 2) $bw $bh
  }

  $g.FillEllipse($brushEnd, $cx - 150, $ys[6] - 28, 300, 56)
  $g.DrawEllipse($pen, $cx - 150, $ys[6] - 28, 300, 56)
  Draw-CenterText $g '结束（退出时释放资源）' $smallFont ($cx - 150) ($ys[6] - 28) 300 56

  Draw-Arrow $g $penThin $cx ($ys[0] + 22) $cx ($ys[1] - $bh / 2)
  for ($i = 1; $i -le 4; $i++) {
    Draw-Arrow $g $penThin $cx ($ys[$i] + $bh / 2) $cx ($ys[$i + 1] - $bh / 2)
  }
  Draw-Arrow $g $penThin $cx ($ys[5] + $bh / 2) $cx ($ys[6] - 28)
}

# 6.2
Save-Chart 'softcopy\flowcharts\flow_6_2_user.png' 1000 1180 {
  param($g)
  $g.DrawString('图6-2 用户操作主流程', $titleFont, [System.Drawing.Brushes]::Black, 360, 20)
  Draw-RoundedRect $g $pen $brushStart 370 70 260 48
  Draw-CenterText $g '首页 home' $boxFont 370 70 260 48

  Draw-RoundedRect $g $pen $brushProc 60 180 220 48
  Draw-CenterText $g '规则说明页' $boxFont 60 180 220 48
  Draw-RoundedRect $g $pen $brushProc 680 180 260 48
  Draw-CenterText $g '选择第1关/第2关' $boxFont 680 180 260 48

  Draw-Arrow $g $penThin 420 118 170 180
  $g.DrawString('规则说明', $smallFont, $gray, 220, 130)
  Draw-Arrow $g $penThin 580 118 800 180
  $g.DrawString('开始对弈', $smallFont, $gray, 640, 130)
  # return home from rules
  $g.DrawLine($penThin, 170, 228, 170, 260)
  $g.DrawLine($penThin, 170, 260, 500, 260)
  Draw-Arrow $g $penThin 500 260 500 118
  $g.DrawString('返回首页', $smallFont, $gray, 180, 242)

  Draw-RoundedRect $g $pen $brushProc 680 280 260 48
  Draw-CenterText $g '开局并对弈循环' $boxFont 680 280 260 48
  Draw-Arrow $g $penThin 810 228 810 280

  Draw-Diamond $g $pen $brushDec 810 400 180 80
  Draw-CenterText $g '玩家成五?' $smallFont 720 370 180 60
  Draw-Arrow $g $penThin 810 328 810 360

  Draw-RoundedRect $g $pen $brushProc 680 500 260 48
  Draw-CenterText $g '程序方落子' $boxFont 680 500 260 48
  Draw-Arrow $g $penThin 810 440 810 500
  $g.DrawString('否', $smallFont, $gray, 820, 455)

  Draw-Diamond $g $pen $brushDec 810 630 180 80
  Draw-CenterText $g '程序方成五?' $smallFont 720 600 180 60
  Draw-Arrow $g $penThin 810 548 810 590

  Draw-RoundedRect $g $pen $brushEnd 680 760 260 48
  Draw-CenterText $g '显示结果条' $boxFont 680 760 260 48
  Draw-Arrow $g $penThin 810 670 810 760
  $g.DrawString('是', $smallFont, $gray, 820, 700)

  # yes from player
  $g.DrawLine($penThin, 900, 400, 960, 400)
  $g.DrawLine($penThin, 960, 400, 960, 784)
  Draw-Arrow $g $penThin 960 784 940 784
  $g.DrawString('是', $smallFont, $gray, 910, 380)

  # loop continue
  $g.DrawLine($penThin, 720, 630, 560, 630)
  $g.DrawLine($penThin, 560, 630, 560, 400)
  Draw-Arrow $g $penThin 560 400 720 400
  $g.DrawString('否，继续玩家落子', $smallFont, $gray, 400, 610)

  Draw-RoundedRect $g $pen $brushProc 60 740 280 80
  Draw-CenterText $g "悔棋 / 再来一局`r`n下一关 / 返回首页" $smallFont 60 740 280 80
  Draw-Arrow $g $penThin 680 784 340 780
  $g.DrawLine($penThin, 200, 740, 200, 300)
  Draw-Arrow $g $penThin 200 300 370 94
}

# 6.3 player move
Save-Chart 'softcopy\flowcharts\flow_6_3_player.png' 900 1180 {
  param($g)
  $g.DrawString('图6-3 玩家落子流程', $titleFont, [System.Drawing.Brushes]::Black, 320, 20)
  $cx = 450; $bw = 420; $bh = 50
  $g.FillEllipse($brushStart, $cx - 90, 70, 180, 44)
  $g.DrawEllipse($pen, $cx - 90, 70, 180, 44)
  Draw-CenterText $g '接收触点' $boxFont ($cx - 90) 70 180 44

  Draw-Diamond $g $pen $brushDec $cx 190 240 90
  Draw-CenterText $g "对局中且轮到玩家`r`n且非思考中?" $smallFont ($cx - 120) 155 240 70
  Draw-Arrow $g $penThin $cx 114 $cx 145

  Draw-RoundedRect $g $pen $brushEnd 680 170 180 48
  Draw-CenterText $g '忽略' $boxFont 680 170 180 48
  Draw-Arrow $g $penThin ($cx + 120) 190 680 194
  $g.DrawString('否', $smallFont, $gray, 600, 170)

  Draw-Diamond $g $pen $brushDec $cx 340 220 90
  Draw-CenterText $g "坐标换算格点`r`n是否空点?" $smallFont ($cx - 110) 305 220 70
  Draw-Arrow $g $penThin $cx 235 $cx 295
  $g.DrawString('是', $smallFont, $gray, 460, 250)

  Draw-RoundedRect $g $pen $brushEnd 680 320 180 48
  Draw-CenterText $g '忽略' $boxFont 680 320 180 48
  Draw-Arrow $g $penThin ($cx + 110) 340 680 344
  $g.DrawString('否', $smallFont, $gray, 600, 320)

  Draw-RoundedRect $g $pen $brushProc ($cx - $bw / 2) 460 $bw $bh
  Draw-CenterText $g '写入历史快照并落黑子' $boxFont ($cx - $bw / 2) 460 $bw $bh
  Draw-Arrow $g $penThin $cx 385 $cx 460
  $g.DrawString('是', $smallFont, $gray, 460, 410)

  Draw-Diamond $g $pen $brushDec $cx 600 200 90
  Draw-CenterText $g '是否成五?' $smallFont ($cx - 100) 570 200 60
  Draw-Arrow $g $penThin $cx 510 $cx 555

  Draw-RoundedRect $g $pen $brushEnd ($cx - $bw / 2) 740 $bw $bh
  Draw-CenterText $g '设置胜者与连线，对局结束' $boxFont ($cx - $bw / 2) 740 $bw $bh
  Draw-Arrow $g $penThin $cx 645 $cx 740
  $g.DrawString('是', $smallFont, $gray, 460, 680)

  Draw-RoundedRect $g $pen $brushProc ($cx - $bw / 2) 880 $bw 70
  Draw-CenterText $g "切换程序方回合`r`n延时调用 opponentMove" $smallFont ($cx - $bw / 2) 880 $bw 70
  # no branch from diamond to right then down
  $g.DrawLine($penThin, $cx - 100, 600, 120, 600)
  $g.DrawLine($penThin, 120, 600, 120, 915)
  Draw-Arrow $g $penThin 120 915 ($cx - $bw / 2) 915
  $g.DrawString('否', $smallFont, $gray, 130, 575)

  $g.FillEllipse($brushEnd, $cx - 60, 1020, 120, 44)
  $g.DrawEllipse($pen, $cx - 60, 1020, 120, 44)
  Draw-CenterText $g '结束' $boxFont ($cx - 60) 1020 120 44
  Draw-Arrow $g $penThin $cx 790 $cx 1020
  Draw-Arrow $g $penThin $cx 950 $cx 1020
}

# 6.4 opponent
Save-Chart 'softcopy\flowcharts\flow_6_4_opponent.png' 880 1000 {
  param($g)
  $g.DrawString('图6-4 程序方落子流程', $titleFont, [System.Drawing.Brushes]::Black, 300, 20)
  $cx = 440; $bw = 400; $bh = 50
  $g.FillEllipse($brushStart, $cx - 90, 70, 180, 44)
  $g.DrawEllipse($pen, $cx - 90, 70, 180, 44)
  Draw-CenterText $g '定时器触发' $boxFont ($cx - 90) 70 180 44

  Draw-Diamond $g $pen $brushDec $cx 190 260 100
  Draw-CenterText $g "已切后台或非对局`r`n或已结束?" $smallFont ($cx - 130) 155 260 70
  Draw-Arrow $g $penThin $cx 114 $cx 140

  Draw-RoundedRect $g $pen $brushEnd 680 170 160 48
  Draw-CenterText $g '取消' $boxFont 680 170 160 48
  Draw-Arrow $g $penThin ($cx + 130) 190 680 194
  $g.DrawString('是', $smallFont, $gray, 600, 170)

  Draw-RoundedRect $g $pen $brushProc ($cx - $bw / 2) 330 $bw $bh
  Draw-CenterText $g '调用 opponentMove 选点并落白子' $boxFont ($cx - $bw / 2) 330 $bw $bh
  Draw-Arrow $g $penThin $cx 240 $cx 330
  $g.DrawString('否', $smallFont, $gray, 460, 260)

  Draw-Diamond $g $pen $brushDec $cx 470 200 90
  Draw-CenterText $g '是否成五?' $smallFont ($cx - 100) 440 200 60
  Draw-Arrow $g $penThin $cx 380 $cx 425

  Draw-RoundedRect $g $pen $brushEnd ($cx - $bw / 2) 600 $bw $bh
  Draw-CenterText $g '设置胜负结果' $boxFont ($cx - $bw / 2) 600 $bw $bh
  Draw-Arrow $g $penThin $cx 515 $cx 600
  $g.DrawString('是', $smallFont, $gray, 460, 540)

  Draw-RoundedRect $g $pen $brushProc ($cx - $bw / 2) 740 $bw $bh
  Draw-CenterText $g '刷新界面，解除思考锁定' $boxFont ($cx - $bw / 2) 740 $bw $bh
  # merge from no
  $g.DrawLine($penThin, $cx + 100, 470, 700, 470)
  $g.DrawLine($penThin, 700, 470, 700, 765)
  Draw-Arrow $g $penThin 700 765 ($cx + $bw / 2) 765
  $g.DrawString('否', $smallFont, $gray, 710, 450)
  Draw-Arrow $g $penThin $cx 650 $cx 740

  $g.FillEllipse($brushEnd, $cx - 60, 860, 120, 44)
  $g.DrawEllipse($pen, $cx - 60, 860, 120, 44)
  Draw-CenterText $g '结束' $boxFont ($cx - 60) 860 120 44
  Draw-Arrow $g $penThin $cx 790 $cx 860
}

# 6.5 undo
Save-Chart 'softcopy\flowcharts\flow_6_5_undo.png' 820 900 {
  param($g)
  $g.DrawString('图6-5 悔棋流程', $titleFont, [System.Drawing.Brushes]::Black, 320, 20)
  $cx = 410; $bw = 380; $bh = 50
  $g.FillEllipse($brushStart, $cx - 70, 70, 140, 44)
  $g.DrawEllipse($pen, $cx - 70, 70, 140, 44)
  Draw-CenterText $g '开始悔棋' $boxFont ($cx - 70) 70 140 44

  Draw-Diamond $g $pen $brushDec $cx 190 260 100
  Draw-CenterText $g "次数>0且历史`r`n深度足够?" $smallFont ($cx - 130) 155 260 70
  Draw-Arrow $g $penThin $cx 114 $cx 140

  Draw-RoundedRect $g $pen $brushEnd 620 170 160 48
  Draw-CenterText $g '失败返回' $boxFont 620 170 160 48
  Draw-Arrow $g $penThin ($cx + 130) 190 620 194
  $g.DrawString('否', $smallFont, $gray, 560, 170)

  $steps = @(
    '弹出最近双方步骤对应快照',
    '恢复棋盘与对局状态',
    '悔棋次数减一',
    '重绘界面'
  )
  $ys = @(320, 420, 520, 620)
  Draw-Arrow $g $penThin $cx 240 $cx ($ys[0] - $bh / 2)
  $g.DrawString('是', $smallFont, $gray, 460, 250)
  for ($i = 0; $i -lt 4; $i++) {
    Draw-RoundedRect $g $pen $brushProc ($cx - $bw / 2) ($ys[$i] - $bh / 2) $bw $bh
    Draw-CenterText $g $steps[$i] $boxFont ($cx - $bw / 2) ($ys[$i] - $bh / 2) $bw $bh
    if ($i -lt 3) {
      Draw-Arrow $g $penThin $cx ($ys[$i] + $bh / 2) $cx ($ys[$i + 1] - $bh / 2)
    }
  }
  $g.FillEllipse($brushEnd, $cx - 60, 740, 120, 44)
  $g.DrawEllipse($pen, $cx - 60, 740, 120, 44)
  Draw-CenterText $g '结束' $boxFont ($cx - 60) 740 120 44
  Draw-Arrow $g $penThin $cx ($ys[3] + $bh / 2) $cx 740
}

# 6.6 overall
Save-Chart 'softcopy\flowcharts\flow_6_6_overall.png' 1000 900 {
  param($g)
  $g.DrawString('图6-6 界面状态总流程', $titleFont, [System.Drawing.Brushes]::Black, 340, 20)

  Draw-RoundedRect $g $pen $brushStart 60 80 160 48
  Draw-CenterText $g '启动' $boxFont 60 80 160 48
  Draw-RoundedRect $g $pen $brushProc 320 80 200 48
  Draw-CenterText $g '首页' $boxFont 320 80 200 48
  Draw-Arrow $g $penThin 220 104 320 104

  Draw-RoundedRect $g $pen $brushProc 320 200 200 48
  Draw-CenterText $g '规则页' $boxFont 320 200 200 48
  Draw-Arrow $g $penThin 380 128 380 200
  $g.DrawString('规则说明', $smallFont, $gray, 390, 150)
  Draw-Arrow $g $penThin 320 224 280 224
  $g.DrawLine($penThin, 280, 224, 280, 104)
  Draw-Arrow $g $penThin 280 104 320 104
  $g.DrawString('返回', $smallFont, $gray, 230, 160)

  Draw-RoundedRect $g $pen $brushProc 640 80 220 48
  Draw-CenterText $g '选关' $boxFont 640 80 220 48
  Draw-Arrow $g $penThin 520 104 640 104
  $g.DrawString('开始对弈', $smallFont, $gray, 540, 80)

  Draw-RoundedRect $g $pen $brushProc 640 220 220 48
  Draw-CenterText $g '对局循环' $boxFont 640 220 220 48
  Draw-Arrow $g $penThin 750 128 750 220

  Draw-RoundedRect $g $pen $brushEnd 640 380 220 48
  Draw-CenterText $g '结果条' $boxFont 640 380 220 48
  Draw-Arrow $g $penThin 750 268 750 380
  $g.DrawString('胜/负', $smallFont, $gray, 760, 310)

  # result branches
  Draw-RoundedRect $g $pen $brushProc 640 520 220 48
  Draw-CenterText $g '再来一局/下一关' $boxFont 640 520 220 48
  Draw-Arrow $g $penThin 750 428 750 520
  $g.DrawLine($penThin, 860, 544, 920, 544)
  $g.DrawLine($penThin, 920, 544, 920, 244)
  Draw-Arrow $g $penThin 920 244 860 244

  Draw-Arrow $g $penThin 640 404 420 404
  $g.DrawLine($penThin, 420, 404, 420, 104)
  Draw-Arrow $g $penThin 420 104 520 104
  $g.DrawString('返回首页', $smallFont, $gray, 430, 300)

  Draw-Arrow $g $penThin 640 244 500 244
  $g.DrawLine($penThin, 500, 244, 500, 104)
  Draw-Arrow $g $penThin 500 104 520 104
  $g.DrawString('返回首页', $smallFont, $gray, 430, 200)

  Draw-RoundedRect $g $pen $brushEnd 60 700 200 48
  Draw-CenterText $g '退出释放资源' $boxFont 60 700 200 48
  $g.DrawString('注：对局循环包含玩家落子与程序方落子，详见上图。', $smallFont, $gray, 300, 720)
}

Write-Host 'ALL_CHARTS_DONE'
Get-ChildItem softcopy\flowcharts\*.png | Format-Table Name, Length -AutoSize
