# Registers (or updates) the Windows scheduled task that backs the notes up every day.
# The task tries every hour from 9:00 to 22:00; the first run that reaches the database
# makes the day's backup and the next ones do nothing (npm run backup -- --daily).
# It runs for the current user while signed in, without opening a window.
# Saved with a BOM: Windows PowerShell 5.1 reads BOM-less files as ANSI and garbles accents.
#   npm run schedule-backup            install or update
#   npm run schedule-backup -- -Remove remove the task
param([switch]$Remove)

$ErrorActionPreference = 'Stop'
$taskName = 'Easy Notes - sauvegarde quotidienne'

if ($Remove) {
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
    Write-Output "Tâche « $taskName » supprimée."
    return
}

$root = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node).Source

# conhost --headless runs node without flashing a console window every hour.
$action = New-ScheduledTaskAction -Execute "$env:SystemRoot\System32\conhost.exe" `
    -Argument "--headless `"$node`" scripts\backup.mjs --daily" -WorkingDirectory $root

$trigger = New-ScheduledTaskTrigger -Daily -At 09:00
$trigger.Repetition = (New-ScheduledTaskTrigger -Once -At 09:00 `
    -RepetitionInterval (New-TimeSpan -Hours 1) -RepetitionDuration (New-TimeSpan -Hours 13)).Repetition

$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Minutes 10) -MultipleInstances IgnoreNew

# Runs while the user is signed in (Docker Desktop, which serves the database, needs that anyway).
# Needs no administrator rights and no stored password.
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings `
    -Principal $principal -Description 'Sauvegarde les notes Easy Notes (npm run backup -- --daily).' -Force | Out-Null

Write-Output "Tâche « $taskName » installée : chaque jour, essai toutes les heures de 9 h à 22 h."
Write-Output "Journal : sauvegardes.log dans le dossier de sauvegarde."
