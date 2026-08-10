' NotebookLM (local) app launcher  -  portable, runs from wherever this file lives.
' 1. Starts the server silently if it isn't already running
' 2. Waits until it answers
' 3. Opens it as a standalone app window (Chrome or Edge --app mode)
Option Explicit

Dim sh, fso, appUrl, py, workdir, i, browser
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")

appUrl = "http://127.0.0.1:8200"
workdir = fso.GetParentFolderName(WScript.ScriptFullName)   ' this file's folder
py = FindPython(workdir)

If py = "" Then
  MsgBox "Python was not found. Please run setup.bat first.", 48, "NotebookLM"
  WScript.Quit 1
End If

If Not ServerUp(appUrl) Then
  sh.CurrentDirectory = workdir
  sh.Run """" & py & """ -m uvicorn server:app --port 8200 --host 127.0.0.1", 0, False
  For i = 1 To 60
    WScript.Sleep 500
    If ServerUp(appUrl) Then Exit For
  Next
End If

If Not ServerUp(appUrl) Then
  MsgBox "NotebookLM could not start. Try running setup.bat, and make sure Ollama is installed.", 48, "NotebookLM"
  WScript.Quit 1
End If

browser = FindBrowser()
If browser = "" Then
  sh.Run appUrl                                       ' fallback: default browser tab
Else
  sh.Run """" & browser & """ --app=" & appUrl & " --window-size=1440,900", 1, False
End If

' --- locate a Python interpreter: project .venv, then ..\.venv, then PATH ---
Function FindPython(dir)
  Dim candidates, c
  candidates = Array( _
    dir & "\.venv\Scripts\python.exe", _
    dir & "\..\.venv\Scripts\python.exe")
  FindPython = ""
  For Each c In candidates
    If fso.FileExists(c) Then
      FindPython = c
      Exit Function
    End If
  Next
  ' fall back to python on PATH
  On Error Resume Next
  Dim exec
  Set exec = sh.Exec("where python")
  If Err.Number = 0 Then
    Dim line
    line = Trim(exec.StdOut.ReadLine())
    If line <> "" And fso.FileExists(line) Then FindPython = line
  End If
  On Error GoTo 0
End Function

Function ServerUp(u)
  On Error Resume Next
  Dim http
  Set http = CreateObject("MSXML2.XMLHTTP")
  http.Open "GET", u & "/api/notebooks", False
  http.Send
  ServerUp = (Err.Number = 0 And http.Status = 200)
  On Error GoTo 0
End Function

Function FindBrowser()
  Dim paths, p
  paths = Array( _
    "C:\Program Files\Google\Chrome\Application\chrome.exe", _
    "C:\Program Files (x86)\Google\Chrome\Application\chrome.exe", _
    sh.ExpandEnvironmentStrings("%LOCALAPPDATA%") & "\Google\Chrome\Application\chrome.exe", _
    "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", _
    "C:\Program Files\Microsoft\Edge\Application\msedge.exe")
  FindBrowser = ""
  For Each p In paths
    If fso.FileExists(p) Then
      FindBrowser = p
      Exit Function
    End If
  Next
End Function
