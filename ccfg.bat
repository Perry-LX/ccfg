@echo off
setlocal enabledelayedexpansion

chcp 65001 >nul 2>&1

rem ============================================
rem Claude Code Config Manager (ccfg)
rem Pure batch -- no Python needed
rem ============================================

set "CONFIG_DIR=%USERPROFILE%\.claude"
set "SETTINGS=%CONFIG_DIR%\settings.json"
set "BACKUP_DIR=%CONFIG_DIR%\backups"

if not exist "%CONFIG_DIR%" mkdir "%CONFIG_DIR%" >nul 2>&1
if not exist "%BACKUP_DIR%" mkdir "%BACKUP_DIR%" >nul 2>&1

rem ========== Parse command ==========
set "CMD=%~1"
if "%CMD%"=="" goto :cmd_launch_claude
shift /1

rem Normalize aliases
if "%CMD%"=="ls" set "CMD=list"
if "%CMD%"=="cat" set "CMD=show"
if "%CMD%"=="use" set "CMD=switch"
if "%CMD%"=="vi" set "CMD=edit"
if "%CMD%"=="new" set "CMD=create"
if "%CMD%"=="rm" set "CMD=delete"
if "%CMD%"=="mv" set "CMD=rename"
if "%CMD%"=="bk" set "CMD=backup"
if "%CMD%"=="rs" set "CMD=restore"
if "%CMD%"=="bks" set "CMD=backups"
if "%CMD%"=="df" set "CMD=diff"
if "%CMD%"=="i" set "CMD=info"

if "%CMD%"=="list"            goto :cmd_list
if "%CMD%"=="show"            goto :cmd_show
if "%CMD%"=="switch"          goto :cmd_switch
if "%CMD%"=="open"            goto :cmd_open
if "%CMD%"=="edit"            goto :cmd_edit
if "%CMD%"=="create"          goto :cmd_create
if "%CMD%"=="delete"          goto :cmd_delete
if "%CMD%"=="rename"          goto :cmd_rename
if "%CMD%"=="backup"          goto :cmd_backup_dispatch
if "%CMD%"=="restore"         goto :cmd_restore
if "%CMD%"=="backups"         goto :cmd_backups
if "%CMD%"=="diff"            goto :cmd_diff
if "%CMD%"=="info"            goto :cmd_info
if "%CMD%"=="--help"          goto :show_help
if "%CMD%"=="-h"              goto :show_help

echo [X] Unknown command: %CMD%
echo     Use: ccfg --help
exit /b 1

rem No args = just launch Claude Code
:cmd_launch_claude
set "MODEL="
for /f "delims=" %%m in ('powershell -NoProfile -Command "try{$m=(Get-Content '%SETTINGS%' -Raw -Encoding UTF8|ConvertFrom-Json).model;if($m){Write-Host $m}}catch{}"') do set "MODEL=%%m"
echo.
echo Starting Claude Code...
if defined MODEL (echo Model: !MODEL!) else (echo Using default model)
echo Press Ctrl+C to exit
echo.
if defined MODEL (claude --model "!MODEL!") else (claude)
exit /b 0

rem ============================================
rem COMMAND: list / ls
rem ============================================
:cmd_list
setlocal

rem First pass: collect presets (skip settings.json itself and .bak)
set "IDX=0"
for /f "delims=" %%f in ('dir /b "%CONFIG_DIR%\settings.json.*" 2^>nul') do (
    set "FNAME=%%f"
    set "PNAME=!FNAME:settings.json.=!"
    if "!FNAME!" neq "!PNAME!" if /i not "!PNAME!"=="bak" (
        set /a IDX+=1
        set "P!IDX!=!PNAME!"
        set "FP!IDX!=%CONFIG_DIR%\%%f"
    )
)

echo.
echo [*] Available presets:
echo     ====================

if %IDX% equ 0 (
    echo     No presets found.
    echo     Use: ccfg create ^<name^>
    echo.
    exit /b 0
)

set "CURRENT="
for /l %%i in (1,1,%IDX%) do (
    call :fc_equal "%SETTINGS%" "%%FP%%i%%"
    if !errorlevel! equ 0 call :set_curr %%i
)

echo     Total: %IDX% presets
echo.

for /l %%i in (1,1,%IDX%) do (
    call :get_info "%%FP%%i%%" SZ MT
    if !SZ! lss 1024 (set "S_STR=!SZ! B") else (
        set /a "KB=!SZ! / 1024"
        set "S_STR=!KB! KB"
    )
    set "MARKER=  "
    call :check_curr %%i
    echo    !MARKER! !P%%i!  !S_STR!  !MT!
)

echo.
if defined CURRENT (
    echo    [i] Active: %CURRENT%
) else (
    echo    [?] Current settings.json does not match any preset
)
echo.
endlocal
exit /b 0

:set_curr
set "CURRENT=!P%~1!"
exit /b 0

:check_curr
if defined CURRENT if "!P%~1!"=="%CURRENT%" set "MARKER= *"
exit /b 0

rem ============================================
rem COMMAND: show / cat
rem ============================================
:cmd_show
setlocal
set "NAME=%~1"
if not defined NAME (
    echo [X] Usage: ccfg show ^<name^>
    exit /b 1
)
set "PRESET_PATH=%CONFIG_DIR%\settings.json.%NAME%"
if not exist "!PRESET_PATH!" (
    echo [X] Preset '%NAME%' not found
    call :list_names
    exit /b 1
)
echo.
echo ============================================================
echo   Preset: %NAME%
echo   File:   !PRESET_PATH!
echo ============================================================
echo.
type "!PRESET_PATH!"
echo.
echo ============================================================
echo.
endlocal
exit /b 0

rem ============================================
rem COMMAND: switch / use
rem ============================================
:cmd_switch
setlocal
set "NAME=%~1"
if not defined NAME (
    echo [X] Usage: ccfg switch ^<name^> [--run^|-r] [--] [claude args...]
    exit /b 1
)
shift /1

set "PRESET_PATH=%CONFIG_DIR%\settings.json.%NAME%"
if not exist "!PRESET_PATH!" (
    echo [X] Preset '%NAME%' not found
    call :list_names
    exit /b 1
)

set "RUN_FLAG="
set "CLAUDE_ARGS="

:switch_parse
if "%~1"=="" goto :switch_go
if "%~1"=="--run" set "RUN_FLAG=1" & shift /1 & goto :switch_parse
if "%~1"=="-r" set "RUN_FLAG=1" & shift /1 & goto :switch_parse
if "%~1"=="--" shift /1 & goto :switch_collect

:switch_collect
if "%~1"=="" goto :switch_go
if defined CLAUDE_ARGS (set "CLAUDE_ARGS=!CLAUDE_ARGS! %~1") else (set "CLAUDE_ARGS=%~1")
shift /1
goto :switch_collect

:switch_go
if exist "%SETTINGS%" copy /Y "%SETTINGS%" "%SETTINGS%.bak" >nul 2>&1
copy /Y "!PRESET_PATH!" "%SETTINGS%" >nul 2>&1
if errorlevel 1 (
    echo [X] Switch failed
    exit /b 1
)

echo [OK] Switched to: %NAME%

rem Extract model from preset so --run uses the right model
set "MODEL="
for /f "delims=" %%m in ('powershell -NoProfile -Command "try{$m=(Get-Content '!PRESET_PATH!' -Raw -Encoding UTF8|ConvertFrom-Json).model;if($m){Write-Host $m}}catch{}"') do set "MODEL=%%m"

if defined RUN_FLAG (
    echo.
    echo Starting Claude Code...
    if defined MODEL (echo Model: !MODEL!) else (echo Using default model)
    echo Press Ctrl+C to exit
    echo.
    if defined MODEL (
        if defined CLAUDE_ARGS (claude --model "!MODEL!" !CLAUDE_ARGS!) else (claude --model "!MODEL!")
    ) else (
        if defined CLAUDE_ARGS (claude !CLAUDE_ARGS!) else (claude)
    )
)

endlocal
exit /b 0

rem ============================================
rem COMMAND: open — switch preset then launch Claude Code
rem ============================================
:cmd_open
setlocal
set "NAME=%~1"
if not defined NAME (
    echo [X] Usage: ccfg open ^<name^>
    exit /b 1
)

set "PRESET_PATH=%CONFIG_DIR%\settings.json.%NAME%"
if not exist "!PRESET_PATH!" (
    echo [X] Preset '%NAME%' not found
    call :list_names
    exit /b 1
)

if exist "%SETTINGS%" copy /Y "%SETTINGS%" "%SETTINGS%.bak" >nul 2>&1
copy /Y "!PRESET_PATH!" "%SETTINGS%" >nul 2>&1
if errorlevel 1 (
    echo [X] Switch failed
    exit /b 1
)

echo [OK] Switched to: %NAME%

rem Extract model from preset and pass it to Claude
set "MODEL="
for /f "delims=" %%m in ('powershell -NoProfile -Command "try{$m=(Get-Content '!PRESET_PATH!' -Raw -Encoding UTF8|ConvertFrom-Json).model;if($m){Write-Host $m}}catch{}"') do set "MODEL=%%m"

echo.
echo Starting Claude Code...
if defined MODEL (echo Model: !MODEL!) else (echo Using default model)
echo Press Ctrl+C to exit
echo.
if defined MODEL (claude --model "!MODEL!") else (claude)
endlocal
exit /b 0

rem ============================================
rem COMMAND: edit / vi
rem ============================================
:cmd_edit
setlocal
set "NAME=%~1"
if not defined NAME (
    echo [X] Usage: ccfg edit ^<name^>
    exit /b 1
)
set "PRESET_PATH=%CONFIG_DIR%\settings.json.%NAME%"
if not exist "!PRESET_PATH!" (
    echo [X] Preset '%NAME%' not found
    call :list_names
    exit /b 1
)

echo [*] Editing: %NAME%
echo     File: !PRESET_PATH!
echo     Close notepad to continue
echo.

start /wait notepad.exe "!PRESET_PATH!"

call :validate_json "!PRESET_PATH!"
if errorlevel 1 (
    echo [X] Warning: Invalid JSON -- saved but check format
) else (
    echo [OK] Saved and validated
)

endlocal
exit /b 0

rem ============================================
rem COMMAND: create / new
rem ============================================
:cmd_create
setlocal
set "NAME=%~1"
if not defined NAME (
    echo [X] Usage: ccfg create ^<name^> [--from ^<src^>] [--force]
    exit /b 1
)
shift /1

set "FORCE="
set "FROM_SRC="

:create_parse
if "%~1"=="" goto :create_go
if "%~1"=="--force" set "FORCE=1" & shift /1 & goto :create_parse
if "%~1"=="-f" set "FROM_SRC=%~2" & shift /1 & shift /1 & goto :create_parse
if "%~1"=="--from" set "FROM_SRC=%~2" & shift /1 & shift /1 & goto :create_parse
shift /1
goto :create_parse

:create_go
set "PRESET_PATH=%CONFIG_DIR%\settings.json.%NAME%"

if exist "!PRESET_PATH!" (
    if not defined FORCE (
        echo [X] Preset '%NAME%' already exists -- use --force to overwrite
        exit /b 1
    )
    echo [X] Overwriting: %NAME%
)

if defined FROM_SRC (
    set "SOURCE_PATH=%CONFIG_DIR%\settings.json.!FROM_SRC!"
    if not exist "!SOURCE_PATH!" (
        echo [X] Source preset '!FROM_SRC!' not found
        exit /b 1
    )
) else (
    set "SOURCE_PATH=%SETTINGS%"
    if not exist "!SOURCE_PATH!" (
        echo [X] settings.json not found -- create one or use --from
        exit /b 1
    )
)

copy /Y "!SOURCE_PATH!" "!PRESET_PATH!" >nul 2>&1
if errorlevel 1 (
    echo [X] Create failed
    exit /b 1
)

echo [OK] Created: %NAME%
echo.
echo ============================================================
type "!PRESET_PATH!"
echo ============================================================

endlocal
exit /b 0

rem ============================================
rem COMMAND: delete / rm
rem ============================================
:cmd_delete
setlocal
set "NAME=%~1"
if not defined NAME (
    echo [X] Usage: ccfg delete ^<name^> [--force]
    exit /b 1
)
shift /1

set "FORCE="
if "%~1"=="--force" set "FORCE=1"

set "PRESET_PATH=%CONFIG_DIR%\settings.json.%NAME%"
if not exist "!PRESET_PATH!" (
    echo [X] Preset '%NAME%' not found
    exit /b 1
)

if not defined FORCE (
    echo.
    echo ============================================================
    echo   About to delete: %NAME%
    echo ============================================================
    type "!PRESET_PATH!"
    echo ============================================================
    echo.
    call :confirm_arrows "Delete preset '%NAME%'?"
    if errorlevel 1 (
        echo Cancelled
        exit /b 0
    )
)

del "!PRESET_PATH!" >nul 2>&1
if errorlevel 1 (
    echo [X] Delete failed
    exit /b 1
)
echo [OK] Deleted: %NAME%
endlocal
exit /b 0

rem ============================================
rem COMMAND: rename / mv
rem ============================================
:cmd_rename
setlocal
set "OLD=%~1"
set "NEW=%~2"
if not defined OLD (
    echo [X] Usage: ccfg rename ^<old^> ^<new^> [--force]
    exit /b 1
)
if not defined NEW (
    echo [X] Usage: ccfg rename ^<old^> ^<new^> [--force]
    exit /b 1
)
shift /1 & shift /1

set "FORCE="
if "%~1"=="--force" set "FORCE=1"

set "OLD_PATH=%CONFIG_DIR%\settings.json.%OLD%"
set "NEW_PATH=%CONFIG_DIR%\settings.json.%NEW%"

if not exist "!OLD_PATH!" (
    echo [X] Preset '%OLD%' not found
    exit /b 1
)
if exist "!NEW_PATH!" (
    if not defined FORCE (
        echo [X] Target '%NEW%' already exists -- use --force
        exit /b 1
    )
    echo [X] Overwriting: %NEW%
)

rename "!OLD_PATH!" "settings.json.%NEW%" >nul 2>&1
if errorlevel 1 (
    echo [X] Rename failed
    exit /b 1
)
echo [OK] Renamed: %OLD% ^-> %NEW%
endlocal
exit /b 0

rem ============================================
rem COMMAND: backup / backup delete / backup delete-all
rem ============================================
:cmd_backup_dispatch
set "SUB=%~1"
if defined SUB (
    if "!SUB!"=="delete" goto :cmd_backup_delete
    if "!SUB!"=="del" goto :cmd_backup_delete
    if "!SUB!"=="rm" goto :cmd_backup_delete
    rem If subcommand is not recognized, show help
)
goto :cmd_backup

:cmd_backup
setlocal
if not exist "%SETTINGS%" (
    echo [X] settings.json not found
    exit /b 1
)

set "CURRENT="
for /f "delims=" %%f in ('dir /b "%CONFIG_DIR%\settings.json.*" 2^>nul') do (
    set "FNAME=%%f"
    set "PNAME=!FNAME:settings.json.=!"
    if "!FNAME!" neq "!PNAME!" if /i not "!PNAME!"=="bak" (
        fc "%SETTINGS%" "%CONFIG_DIR%\%%f" >nul 2>&1
        if not errorlevel 1 set "CURRENT=!PNAME!"
    )
)
if not defined CURRENT set "CURRENT=unknown"

set "DT="
for /f "skip=1 tokens=2 delims==" %%I in ('wmic os get localdatetime /format:list 2^>nul') do set "DT=%%I"
if not defined DT (
    for /f "tokens=2 delims==" %%I in ('wmic os get localdatetime /value 2^>nul') do set "DT=%%I"
)
if not defined DT (
    set "DT=%DATE:~-4%%DATE:~3,2%%DATE:~0,2%_%TIME:~0,2%%TIME:~3,2%%TIME:~6,2%"
    set "DT=!DT: =0!"
)
set "TS=!DT:~0,8!_!DT:~8,6!"
set "BACKUP_NAME=settings_backup_%CURRENT%_%TS%.json"
set "BACKUP_PATH=%BACKUP_DIR%\%BACKUP_NAME%"

copy /Y "%SETTINGS%" "!BACKUP_PATH!" >nul 2>&1
if errorlevel 1 (
    echo [X] Backup failed
    exit /b 1
)

echo [OK] Backup created:
echo     !BACKUP_PATH!

set "BC=0"
for %%f in ("%BACKUP_DIR%\settings_backup_*.json") do set /a BC+=1
if !BC! gtr 1 (
    echo.
    echo Total backups: !BC!
)
endlocal
exit /b 0

:cmd_backup_delete
shift /1
set "BACKUP_NAME=%~1"
if not defined BACKUP_NAME goto :cmd_backup_delete_all

setlocal
set "DELETED=0"
set "NOT_FOUND=0"

:backup_delete_loop
set "BACKUP_NAME=%~1"
if not defined BACKUP_NAME goto :backup_delete_done

if exist "%BACKUP_DIR%\!BACKUP_NAME!" (
    set "FP=%BACKUP_DIR%\!BACKUP_NAME!"
) else (
    set "FP=!BACKUP_NAME!"
)

if not exist "!FP!" (
    echo [X] Backup not found: !BACKUP_NAME!
    set /a NOT_FOUND+=1
    shift /1
    goto :backup_delete_loop
)

for %%f in ("!FP!") do set "DISP=%%~nxf"
echo.
echo ============================================================
echo   About to delete backup: !DISP!
echo ============================================================

call :confirm_arrows "Delete this backup?"
if errorlevel 1 (
    echo     Skipped
    shift /1
    goto :backup_delete_loop
)

del "!FP!" >nul 2>&1
if errorlevel 1 (
    echo [X] Delete failed: !DISP!
) else (
    echo [OK] Deleted: !DISP!
    set /a DELETED+=1
)
shift /1
goto :backup_delete_loop

:backup_delete_done
echo.
echo Done: %DELETED% deleted, %NOT_FOUND% not found
endlocal
exit /b 0

:cmd_backup_delete_all
setlocal
set "BC=0"
for %%f in ("%BACKUP_DIR%\settings_backup_*.json") do set /a BC+=1

if %BC% equ 0 (
    echo [X] No backups to delete
    exit /b 1
)

echo.
echo ============================================================
echo   About to delete ALL backup files (%BC% in total)
echo ============================================================

call :confirm_arrows "Delete ALL %BC% backups?"
if errorlevel 1 (
    echo Cancelled
    exit /b 0
)

del /Q "%BACKUP_DIR%\settings_backup_*.json" >nul 2>&1
if errorlevel 1 (
    echo [X] Delete failed
    exit /b 1
)
echo [OK] All %BC% backups deleted
endlocal
exit /b 0

rem ============================================
rem COMMAND: restore
rem ============================================
:cmd_restore
setlocal
set "BACKUP_FILE=%~1"
if not defined BACKUP_FILE (
    echo [X] Usage: ccfg restore ^<backup_file^>
    exit /b 1
)

if exist "!BACKUP_FILE!" (
    set "BACKUP_PATH=!BACKUP_FILE!"
) else (
    set "BACKUP_PATH=%BACKUP_DIR%\!BACKUP_FILE!"
)

if not exist "!BACKUP_PATH!" (
    echo [X] Backup not found: %BACKUP_FILE%
    echo     Directory: %BACKUP_DIR%
    echo.
    echo     Available backups:
    for %%f in ("%BACKUP_DIR%\settings_backup_*.json") do echo     * %%~nxf
    exit /b 1
)

copy /Y "!BACKUP_PATH!" "%SETTINGS%" >nul 2>&1
if errorlevel 1 (
    echo [X] Restore failed
    exit /b 1
)

echo [OK] Restored from backup
echo     Source: !BACKUP_PATH!
echo.
echo ============================================================
type "%SETTINGS%"
echo.
echo ============================================================
endlocal
exit /b 0

rem ============================================
rem COMMAND: backups
rem ============================================
:cmd_backups
setlocal
echo.
echo [*] Backups:
echo     ====================

set "BC=0"
for %%f in ("%BACKUP_DIR%\settings_backup_*.json") do set /a BC+=1

if %BC% equ 0 (
    echo     No backups found.
    echo.
    exit /b 0
)

echo     Total: %BC% backups
echo.

for %%f in ("%BACKUP_DIR%\settings_backup_*.json") do (
    set "S=%%~zf"
    set "M=%%~tf"
    set "M=!M:~0,19!"
    if !S! lss 1024 (set "S_STR=!S! B") else (
        set /a "K=!S!/1024"
        set "S_STR=!K! KB"
    )
    echo     %%~nxf  !S_STR!  !M!
)
echo.
endlocal
exit /b 0

rem ============================================
rem COMMAND: diff
rem ============================================
:cmd_diff
setlocal
set "NAME_A=%~1"
set "NAME_B=%~2"
if not defined NAME_A (
    echo [X] Usage: ccfg diff ^<name_a^> ^<name_b^>
    exit /b 1
)
if not defined NAME_B (
    echo [X] Usage: ccfg diff ^<name_a^> ^<name_b^>
    exit /b 1
)

set "PATH_A=%CONFIG_DIR%\settings.json.%NAME_A%"
set "PATH_B=%CONFIG_DIR%\settings.json.%NAME_B%"

if not exist "!PATH_A!" (
    echo [X] Preset '%NAME_A%' not found
    exit /b 1
)
if not exist "!PATH_B!" (
    echo [X] Preset '%NAME_B%' not found
    exit /b 1
)

echo.
echo [*] Comparing: %NAME_A% ^<-%NAME_B%
echo     ====================
echo.

powershell -NoProfile -Command "try{$a_raw=Get-Content '!PATH_A!' -Raw -Encoding UTF8; $b_raw=Get-Content '!PATH_B!' -Raw -Encoding UTF8; $a=ConvertFrom-Json $a_raw; $b=ConvertFrom-Json $b_raw; $keys=@{}; $a.PSObject.Properties|%%{$keys[$_.Name]=$true}; $b.PSObject.Properties|%%{$keys[$_.Name]=$true}; $f=$false; foreach($k in ($keys.Keys|Sort)){$va=$a.$k;$vb=$b.$k;$ja=if($null-ne$va){$va|ConvertTo-Json -Compress}else{''};$jb=if($null-ne$vb){$vb|ConvertTo-Json -Compress}else{''};if($ja-ne$jb){$f=$true; Write-Host('  [+] '+$k+':'); if($null-ne$va){Write-Host('    - [%NAME_A%]: '+$ja)}else{Write-Host('    - [%NAME_A%]: (not present)')}; if($null-ne$vb){Write-Host('    - [%NAME_B%]: '+$jb)}else{Write-Host('    - [%NAME_B%]: (not present)')}; Write-Host('')}}; if(-not$f){Write-Host('   [OK] Identical')}; Write-Host('')}catch{Write-Host('[!] JSON parse error: '+$_.Exception.Message)}"

endlocal
exit /b 0

rem ============================================
rem COMMAND: info
rem ============================================
:cmd_info
setlocal

echo.
echo [*] Claude Code Config Status
echo     ====================
echo.
echo     Config dir: %CONFIG_DIR%

if not exist "%SETTINGS%" goto :info_missing

call :get_info "%SETTINGS%" _SZ _MT
echo     settings.json:  exists (!_SZ! B, !_MT!)
goto :info_find_current

:info_missing
echo     settings.json:  MISSING
goto :info_count

:info_find_current
set "CURRENT="
for /f "delims=" %%f in ('dir /b "%CONFIG_DIR%\settings.json.*" 2^>nul') do (
    set "FNAME=%%f"
    set "PNAME=!FNAME:settings.json.=!"
    if "!FNAME!" neq "!PNAME!" if /i not "!PNAME!"=="bak" (
        fc "%SETTINGS%" "%CONFIG_DIR%\%%f" >nul 2>&1
        if not errorlevel 1 set "CURRENT=!PNAME!"
    )
)
if not defined CURRENT goto :info_no_active
echo     Active preset:  %CURRENT%
goto :info_count

:info_no_active
echo     Active preset:  (unmatched)

:info_count
set "PCOUNT=0"
for /f "delims=" %%f in ('dir /b "%CONFIG_DIR%\settings.json.*" 2^>nul') do (
    set "FNAME=%%f"
    set "PNAME=!FNAME:settings.json.=!"
    if "!FNAME!" neq "!PNAME!" if /i not "!PNAME!"=="bak" set /a PCOUNT+=1
)
echo     Available:      %PCOUNT% presets

set "BCOUNT=0"
if exist "%BACKUP_DIR%" (
    for %%f in ("%BACKUP_DIR%\settings_backup_*.json") do set /a BCOUNT+=1
)
echo     Backups:        %BCOUNT% files
echo.

if %PCOUNT% gtr 0 (
    echo     Preset list:
    for /f "delims=" %%f in ('dir /b "%CONFIG_DIR%\settings.json.*" 2^>nul') do (
        set "FNAME=%%f"
        set "PNAME=!FNAME:settings.json.=!"
        if "!FNAME!" neq "!PNAME!" if /i not "!PNAME!"=="bak" (
            set "MARKER=  "
            if defined CURRENT if "!PNAME!"=="%CURRENT%" set "MARKER= *"
            echo        !MARKER! !PNAME!
        )
    )
    echo.
)
endlocal
exit /b 0

rem ============================================
rem HELP
rem ============================================
:show_help
echo.
echo Claude Code Config Manager (ccfg)
echo ==============================
echo.
echo Usage: ccfg ^<command^> [args...]
echo.
echo Commands:
echo   list, ls                  List presets
echo   show, cat ^<name^>         Show a preset
echo   switch, use ^<name^> [--run]  Switch preset
echo   open ^<name^>               Switch preset and launch Claude Code
echo   edit, vi ^<name^>          Edit a preset
echo   create, new ^<name^> [--from ^<src^>] [--force]  Create preset
echo   delete, rm ^<name^> [--force]  Delete preset
echo   rename, mv ^<old^> ^<new^> [--force]  Rename preset
echo   backup, bk                Backup settings.json
echo   backup delete ^<name...^>  Delete specific backup^(s^) (supports multiple)
echo   backup delete             Delete ALL backups
echo   restore, rs ^<file^>       Restore from backup
echo   backups, bks              List backups
echo   diff, df ^<a^> ^<b^>       Compare two presets
echo   info, i                   Show config status
echo.
echo Shortcuts: ls=list, cat=show, use=switch, vi=edit, new=create
echo          rm=delete, mv=rename, bk=backup, rs=restore
echo          df=diff, bks=backups, i=info
echo.
echo Presets: %%USERPROFILE%%\.claude\settings.json.^<name^>
echo Backups: %%USERPROFILE%%\.claude\backups\
echo.
echo Examples:
echo   ccfg list
echo   ccfg switch deepseek
echo   ccfg switch glm --run
echo   ccfg create mycfg --from deepseek
echo   ccfg diff deepseek glm
echo   ccfg backup
echo   ccfg backup delete settings_backup_deepseek_20260602.json
echo   ccfg backup delete settings_backup_1.json settings_backup_2.json
echo   ccfg backup delete
echo   ccfg info
echo.
exit /b 0

rem ============================================
rem HELPERS
rem ============================================

:list_names
set "NL="
for /f "delims=" %%f in ('dir /b "%CONFIG_DIR%\settings.json.*" 2^>nul') do (
    set "FN=%%f"
    set "PN=!FN:settings.json.=!"
    if "!FN!" neq "!PN!" if /i not "!PN!"=="bak" (
        if defined NL (set "NL=!NL! !PN!") else (set "NL=!PN!")
    )
)
if defined NL echo     Available: !NL!
exit /b 0

:get_info
for %%f in ("%~1") do (
    set "%~2=%%~zf"
    set "_MT=%%~tf"
)
set "_MT=!_MT:~0,19!"
set "%~3=%_MT%"
exit /b 0

:fc_equal
fc "%~1" "%~2" >nul 2>&1
exit /b %errorlevel%

:validate_json
set "FILE=%~1"
powershell -NoProfile -Command "try{$null=ConvertFrom-Json(Get-Content '%FILE%' -Raw -Encoding UTF8)-ErrorAction Stop; exit 0}catch{Write-Host('Invalid JSON: '+$_.Exception.Message); exit 1}"
exit /b %errorlevel%

rem ============================================
rem Interactive arrow-key yes/no confirmation
rem Uses PowerShell for UI. Returns:
rem   ERRORLEVEL 0 = Yes
rem   ERRORLEVEL 1 = No
rem ============================================
:confirm_arrows
set "MSG=%~1"
powershell -NoProfile -Command ^
    "try{[Console]::CursorVisible=$false;$interactive=$true}catch{$interactive=$false};" ^
    "$s=0; while(1){" ^
    "  Write-Host ('  ' + $env:MSG);" ^
    "  Write-Host '';" ^
    "  if($s -eq 0){Write-Host '  ^> Yes     ' -ForegroundColor Green}else{Write-Host '    Yes     '};" ^
    "  if($s -eq 1){Write-Host '  ^> No      ' -ForegroundColor Red}else{Write-Host '    No      '};" ^
    "  if($interactive){" ^
    "    try{$k=[Console]::ReadKey($true)}catch{$interactive=$false;continue};" ^
    "    if($k.Key -eq 'UpArrow' -and $s -gt 0){$s--};" ^
    "    if($k.Key -eq 'DownArrow' -and $s -lt 1){$s++};" ^
    "    if($k.Key -eq 'Enter'){break};" ^
    "    try{[Console]::CursorTop=[Console]::CursorTop-4}catch{}" ^
    "  }else{" ^
    "    $r=Read-Host '  Enter y/n';" ^
    "    if($r -eq 'y'){$s=0;break};" ^
    "    if($r -eq 'n'){$s=1;break};" ^
    "  }" ^
    "}; exit $s"
exit /b !errorlevel!
