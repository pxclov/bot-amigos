# Gera ícones e suas versões preenchidas em PNG transparente para emojis do bot.
Add-Type -AssemblyName System.Drawing
$pastaIcones = Join-Path $PSScriptRoot '../assets/instagram'
New-Item -ItemType Directory -Path $pastaIcones -Force | Out-Null
$corIcones = [System.Drawing.ColorTranslator]::FromHtml('#E1306C')
foreach ($nomeIcone in @('instagram', 'coracao', 'coracao_cheio', 'estrela', 'estrela_cheia', 'martelo')) {
    $imagemIcone = [System.Drawing.Bitmap]::new(128, 128)
    $desenhoIcone = [System.Drawing.Graphics]::FromImage($imagemIcone)
    $desenhoIcone.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $canetaIcone = [System.Drawing.Pen]::new($corIcones, 9)
    $canetaIcone.LineJoin = [System.Drawing.Drawing2D.LineJoin]::Round
    $canetaIcone.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
    $canetaIcone.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
    $pincelIcone = [System.Drawing.SolidBrush]::new($corIcones)
    $tracadoIcone = [System.Drawing.Drawing2D.GraphicsPath]::new()
    if ($nomeIcone -eq 'instagram') {
        $tracadoIcone.AddArc(18, 18, 36, 36, 180, 90)
        $tracadoIcone.AddArc(74, 18, 36, 36, 270, 90)
        $tracadoIcone.AddArc(74, 74, 36, 36, 0, 90)
        $tracadoIcone.AddArc(18, 74, 36, 36, 90, 90)
        $tracadoIcone.CloseFigure()
        $desenhoIcone.DrawPath($canetaIcone, $tracadoIcone)
        $desenhoIcone.DrawEllipse($canetaIcone, 42, 42, 44, 44)
        $desenhoIcone.FillEllipse($pincelIcone, 87, 29, 12, 12)
    } elseif ($nomeIcone -like 'coracao*') {
        $tracadoIcone.AddBezier(64, 109, 44, 91, 13, 68, 14, 43)
        $tracadoIcone.AddBezier(14, 43, 15, 13, 47, 11, 64, 36)
        $tracadoIcone.AddBezier(64, 36, 81, 11, 113, 13, 114, 43)
        $tracadoIcone.AddBezier(114, 43, 115, 68, 84, 91, 64, 109)
        $tracadoIcone.CloseFigure()
        if ($nomeIcone -eq 'coracao_cheio') { $desenhoIcone.FillPath($pincelIcone, $tracadoIcone) }
        $desenhoIcone.DrawPath($canetaIcone, $tracadoIcone)
    } elseif ($nomeIcone -like 'estrela*') {
        $pontosIcone = for ($indiceIcone = 0; $indiceIcone -lt 10; $indiceIcone++) {
            $raioIcone = if ($indiceIcone % 2 -eq 0) { 51 } else { 23 }
            $anguloIcone = -[Math]::PI / 2 + $indiceIcone * [Math]::PI / 5
            [System.Drawing.PointF]::new(64 + $raioIcone * [Math]::Cos($anguloIcone), 66 + $raioIcone * [Math]::Sin($anguloIcone))
        }
        if ($nomeIcone -eq 'estrela_cheia') { $desenhoIcone.FillPolygon($pincelIcone, [System.Drawing.PointF[]]$pontosIcone) }
        $desenhoIcone.DrawPolygon($canetaIcone, [System.Drawing.PointF[]]$pontosIcone)
    } else {
        $pontosIcone = @(@(19,100),@(32,113),@(77,68),@(64,55)) | ForEach-Object { [System.Drawing.PointF]::new($_[0], $_[1]) }
        $desenhoIcone.DrawPolygon($canetaIcone, [System.Drawing.PointF[]]$pontosIcone)
        $pontosIcone = @(@(48,34),@(65,17),@(111,63),@(94,80)) | ForEach-Object { [System.Drawing.PointF]::new($_[0], $_[1]) }
        $desenhoIcone.DrawPolygon($canetaIcone, [System.Drawing.PointF[]]$pontosIcone)
    }
    $imagemIcone.Save((Join-Path $pastaIcones "$nomeIcone.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $tracadoIcone.Dispose(); $canetaIcone.Dispose(); $pincelIcone.Dispose(); $desenhoIcone.Dispose(); $imagemIcone.Dispose()
}
