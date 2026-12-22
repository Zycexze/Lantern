$ErrorActionPreference='Stop'
Set-Location "$PSScriptRoot\.."
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /r:System.Drawing.dll /r:System.Security.dll /r:System.Web.Extensions.dll /out:bin/Guards.exe tests\Guards.cs Workspace.cs
if ($LASTEXITCODE) {throw "Guard test build failed"}
& .\bin\Guards.exe
if ($LASTEXITCODE) {throw "Guard tests failed"}
& "$env:WINDIR\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /r:System.Web.Extensions.dll /out:bin/FakeSsh.exe tests\FakeSsh.cs
if ($LASTEXITCODE) {throw "Test build failed"}
Copy-Item tests/smoke.js bin/ui/smoke.js -Force
foreach ($mode in '--self-test','--self-test --restore-test'){
Set-Content bin/test-result.txt 'pending'
$p = Start-Process -FilePath "$PWD\bin\Lantern.exe" -ArgumentList $mode -WindowStyle Hidden -PassThru
if (!$p.WaitForExit(60000)) { $p.Kill(); throw 'Test timed out' }
Get-Content bin/test-result.txt
if (!(Select-String -Path bin/test-result.txt -Pattern '^PASS' -Quiet)) {throw 'Test failed'}
}

