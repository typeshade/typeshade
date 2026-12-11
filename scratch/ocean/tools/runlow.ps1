param([string]$Log, [Parameter(ValueFromRemainingArguments = $true)] [string[]]$Rest)
$env:REALGPU = '1'
$env:TIMEOUT_MS = '1500000'
$env:CHROMIUM = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
$p = Start-Process -FilePath 'bun' -ArgumentList $Rest -PassThru -NoNewWindow -RedirectStandardOutput $Log -RedirectStandardError "$Log.err"
$p.PriorityClass = 'BelowNormal'
$p.WaitForExit()
exit $p.ExitCode
