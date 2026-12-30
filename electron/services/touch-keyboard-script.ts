/**
 * Windows PowerShell helper that shows and hides the Windows touch keyboard.
 *
 * Electron has no API for this, and starting TabTip.exe again does not show the keyboard on
 * Windows 10/11. The COM call below is what the taskbar's keyboard button uses. It only toggles,
 * so the keyboard's current state is read first. If the touch keyboard cannot be shown, the
 * classic on-screen keyboard (osk.exe) is opened instead.
 *
 * Reads "show" or "hide" lines and answers each with one line:
 *   shown <touch|osk> <top> <height>   keyboard's top edge and the screen height, in pixels
 *   hidden
 *   failed <reason>
 *
 * The C# part is compiled by Windows PowerShell 5.1, which knows C# 5 only. Keep the text ASCII.
 */
export const TOUCH_KEYBOARD_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
Add-Type -TypeDefinition @'
using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Threading;

public static class TouchKeyboard
{
    [StructLayout(LayoutKind.Sequential)]
    public struct Rect { public int Left, Top, Right, Bottom; }

    [ComImport, Guid("37c994e7-432b-4834-a2f7-dce1f13b834b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface ITipInvocation { void Toggle(IntPtr hwnd); }

    [ComImport, Guid("5752238B-24F0-495A-82F1-2FD593056796"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    interface IFrameworkInputPane
    {
        void Advise([MarshalAs(UnmanagedType.IUnknown)] object window, [MarshalAs(UnmanagedType.IUnknown)] object handler, out int cookie);
        void AdviseWithHWND(IntPtr hwnd, [MarshalAs(UnmanagedType.IUnknown)] object handler, out int cookie);
        void Unadvise(int cookie);
        void Location(out Rect rect);
    }

    [DllImport("user32.dll")] static extern IntPtr GetDesktopWindow();
    [DllImport("user32.dll")] static extern int GetSystemMetrics(int index);
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindow(string cls, string title);
    [DllImport("user32.dll")] static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);
    [DllImport("user32.dll")] static extern bool IsIconic(IntPtr hwnd);

    static readonly Guid TipInvocation = new Guid("4ce576fa-83dc-4F88-951c-9d0782b4e376");
    static readonly Guid FrameworkInputPane = new Guid("D5120AA3-46BA-44C5-822D-CA8092C1FC72");
    static bool touchFailed;

    public static void Init() { SetProcessDPIAware(); }

    static object Create(Guid id) { return Activator.CreateInstance(Type.GetTypeFromCLSID(id)); }

    static Rect Location()
    {
        object pane = Create(FrameworkInputPane);
        try
        {
            Rect rect;
            ((IFrameworkInputPane)pane).Location(out rect);
            return rect;
        }
        finally { Marshal.ReleaseComObject(pane); }
    }

    static bool Visible()
    {
        Rect r = Location();
        return r.Bottom > r.Top && r.Right > r.Left;
    }

    /* Waits until the keyboard is visible and stays so, because Windows may be moving it too. */
    static bool WaitVisible(int ms)
    {
        for (int waited = 0; waited < ms; waited += 100)
        {
            if (Visible())
            {
                Thread.Sleep(250);
                if (Visible()) return true;
            }
            Thread.Sleep(100);
        }
        return false;
    }

    static void Toggle()
    {
        object tip = null;
        try { tip = Create(TipInvocation); }
        catch (COMException)
        {
            /* The class exists only while TabTip.exe runs. */
            string exe = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.CommonProgramFiles),
                @"microsoft shared\ink\TabTip.exe");
            Process.Start(exe);
            for (int i = 0; tip == null; i++)
            {
                Thread.Sleep(200);
                if (Visible()) return;
                try { tip = Create(TipInvocation); }
                catch (COMException) { if (i >= 10) throw; }
            }
        }
        try { ((ITipInvocation)tip).Toggle(GetDesktopWindow()); }
        finally { Marshal.ReleaseComObject(tip); }
    }

    static string Shown(string kind, Rect r)
    {
        return "shown " + kind + " " + r.Top + " " + GetSystemMetrics(1);
    }

    static bool TryShowTouch()
    {
        /* Windows may already be opening it by itself; toggling then would close it. */
        if (WaitVisible(300)) return true;
        for (int attempt = 0; attempt < 2; attempt++)
        {
            Toggle();
            if (WaitVisible(1200)) return true;
        }
        return false;
    }

    public static string Show()
    {
        string reason = "";
        if (!touchFailed)
        {
            try { if (TryShowTouch()) return Shown("touch", Location()); }
            catch (Exception e) { reason = e.Message; }
            touchFailed = true;
        }

        IntPtr osk = FindWindow("OSKMainClass", null);
        if (osk == IntPtr.Zero || IsIconic(osk))
        {
            Process.Start(Path.Combine(Environment.SystemDirectory, "osk.exe"));
            for (int i = 0; i < 20; i++)
            {
                Thread.Sleep(100);
                osk = FindWindow("OSKMainClass", null);
                if (osk != IntPtr.Zero && !IsIconic(osk)) break;
            }
        }
        Rect rect;
        if (osk == IntPtr.Zero || !GetWindowRect(osk, out rect))
            return "failed " + (reason == "" ? "no keyboard appeared" : reason);
        return Shown("osk", rect);
    }

    /* osk.exe runs with higher rights, so it cannot be closed from here. */
    public static string Hide()
    {
        if (!touchFailed && Visible()) Toggle();
        return "hidden";
    }
}
'@
[TouchKeyboard]::Init()
[Console]::Out.WriteLine('ready')
while ($null -ne ($line = [Console]::In.ReadLine())) {
  try {
    if ($line -eq 'show') { $answer = [TouchKeyboard]::Show() } else { $answer = [TouchKeyboard]::Hide() }
  } catch {
    $answer = 'failed ' + $_.Exception.Message
  }
  [Console]::Out.WriteLine(($answer -replace '\s+', ' '))
}
`;
