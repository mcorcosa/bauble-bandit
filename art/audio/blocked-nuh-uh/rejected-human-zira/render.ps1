# Local Windows speech synthesis, not a custom trained/AI penguin voice.
$refusalSynth = New-Object -ComObject SAPI.SpVoice
$refusalSynth.Voice = $refusalSynth.GetVoices() | Where-Object { $_.GetDescription() -like '*Zira*' } | Select-Object -First 1
$refusalStream = New-Object -ComObject SAPI.SpFileStream
$refusalStream.Open((Join-Path $PSScriptRoot 'zira-dry-nuh-uh.wav'), 3, $false)
$refusalSynth.AudioOutputStream = $refusalStream
$refusalSynth.Rate = 1
try { $refusalSynth.Speak('Nuh uh!', 0) | Out-Null } finally { $refusalStream.Close() }
