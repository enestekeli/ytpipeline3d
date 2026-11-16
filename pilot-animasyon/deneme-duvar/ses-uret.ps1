# Geçici ses: senaryo.json'daki her cümleyi Windows TTS (Zira) ile wav'a yazar.
# Çıktı: ses\s<sahne>-<cümle>.wav  (yalnız zamanlama denemesi; yayın sesi değildir)
param([string]$Klasor = $PSScriptRoot)
Add-Type -AssemblyName System.Speech
$j = Get-Content -Raw -Encoding UTF8 (Join-Path $Klasor 'senaryo.json') | ConvertFrom-Json
$out = Join-Path $Klasor 'ses'
New-Item -ItemType Directory -Force $out | Out-Null
$s = New-Object System.Speech.Synthesis.SpeechSynthesizer
$s.SelectVoice('Microsoft Zira Desktop')
$s.Rate = 0
for ($i = 0; $i -lt $j.sahneler.Count; $i++) {
	$c = $j.sahneler[$i].cumleler
	for ($k = 0; $k -lt $c.Count; $k++) {
		$f = Join-Path $out ("s{0:D2}-{1}.wav" -f $i, $k)
		$s.SetOutputToWaveFile($f)
		$s.Speak($c[$k])
	}
}
$s.SetOutputToNull()
$s.Dispose()
'tamam'
