// Declarations of the Windows functions that the recorder calls. Methods named _1, _2 and so on are not used, they only hold a place.
// C# 5, because that is what the compiler in Windows PowerShell knows.
using System;
using System.Runtime.InteropServices;

namespace LolRecorder {
  // --- Windows Graphics Capture ---
  [ComImport, Guid("3628E81B-3CAC-4C60-B7F4-23CE0E0C3356"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IItemInterop { IntPtr CreateForWindow(IntPtr window, [In] ref Guid id); }
  [ComImport, Guid("A9B3D012-3DF2-4EE3-B8D1-8695F457D3C1"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISurfaceAccess { IntPtr GetInterface([In] ref Guid id); }

  // --- Direct3D 11 ---
  [ComImport, Guid("9B7E4E00-342C-4106-A19F-4F2704F689F0"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IMultithread { [PreserveSig] void Enter(); [PreserveSig] void Leave(); [PreserveSig] int SetMultithreadProtected(int on); }
  [StructLayout(LayoutKind.Sequential)] struct TextureInfo { public uint width, height, mips, array, format, samples, quality, usage, bind, cpu, misc; }
  [StructLayout(LayoutKind.Sequential)] struct Area { public uint left, top, front, right, bottom, back; }
  [StructLayout(LayoutKind.Sequential)] struct Mapped { public IntPtr data; public uint rowBytes, depthBytes; }

  // --- Media Foundation ---
  [ComImport, Guid("2CD2D921-C447-44A7-A13C-4ADABFC247E3"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAttributes {
    void _1(); void _2(); void _3(); void _4(); void _5(); void _6(); void _7(); void _8(); void _9(); void _10(); void _11(); void _12(); void _13(); void _14(); void _15(); void _16(); void _17(); void _18();
    void SetUINT32([In] ref Guid key, uint value); void SetUINT64([In] ref Guid key, ulong value); void SetDouble([In] ref Guid key, double value); void SetGUID([In] ref Guid key, [In] ref Guid value);
    void _23(); void _24(); void SetUnknown([In] ref Guid key, [MarshalAs(UnmanagedType.IUnknown)] object value);
  }
  [ComImport, Guid("C40A00F2-B93A-4D80-AE8C-5A1C634F58E4"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISample {
    void _1(); void _2(); void _3(); void _4(); void _5(); void _6(); void _7(); void _8(); void _9(); void _10(); void _11(); void _12(); void _13(); void _14(); void _15(); void _16(); void _17(); void _18(); void _19(); void _20(); void _21(); void _22(); void _23(); void _24(); void _25(); void _26(); void _27(); void _28(); void _29(); void _30();
    void _31(); void _32(); void _33(); void SetSampleTime(long time); void _35(); void SetSampleDuration(long duration);
    void _37(); void GetBufferByIndex(uint index, out IBuffer buffer); void _39(); void AddBuffer(IBuffer buffer);
  }
  [ComImport, Guid("045FA593-8799-42B8-BC8D-8968C6453507"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IBuffer { void Lock(out IntPtr data, out uint max, out uint current); void Unlock(); void GetCurrentLength(out uint length); void SetCurrentLength(uint length); }
  [ComImport, Guid("E7174CFA-1C9E-48B1-8866-626226BFC258"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ITextureBuffer { void GetResource([In] ref Guid id, out IntPtr texture); void GetSubresourceIndex(out uint index); }
  [ComImport, Guid("3137F1CD-FE5E-4805-A5D8-FB477448CB3D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISinkWriter {
    void AddStream(IAttributes type, out uint index); void SetInputMediaType(uint index, IAttributes type, IAttributes encoding); void BeginWriting(); void WriteSample(uint index, ISample sample);
    void _5(); void _6(); void _7(); void _8(); void Complete();
  }
  /** An object that makes the real one. The first 30 methods are those of IAttributes. */
  [ComImport, Guid("7FEE9E9A-4A89-47A6-899C-B6A53A70FB67"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IActivate {
    void _1(); void _2(); void _3(); void _4(); void _5(); void _6(); void _7(); void _8(); void _9(); void _10(); void _11(); void _12(); void _13(); void _14(); void _15(); void _16(); void _17(); void _18();
    void SetUINT32([In] ref Guid key, uint value); void _20(); void _21(); void _22(); void _23(); void _24(); void _25(); void _26(); void _27(); void _28(); void _29(); void _30();
    void ActivateObject([In] ref Guid id, [MarshalAs(UnmanagedType.IUnknown)] out object result); void ShutdownObject();
  }
  [ComImport, Guid("F6696E82-74F7-4F3D-A178-8A5E09C3659F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IClockStateSink { void OnClockStart(long time, long offset); void OnClockStop(long time); void OnClockPause(long time); void OnClockRestart(long time); void OnClockSetRate(long time, float rate); }
  [ComImport, Guid("8C7B80BF-EE42-4B59-B1DF-55668E1BDCA8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISampleCallback {
    void OnClockStart(long time, long offset); void OnClockStop(long time); void OnClockPause(long time); void OnClockRestart(long time); void OnClockSetRate(long time, float rate);
    void OnSetPresentationClock(IntPtr clock); void OnProcessSample([In] ref Guid major, uint flags, long time, long duration, IntPtr data, uint bytes); void OnShutdown();
  }
  [ComImport, Guid("EB533D5D-2DB6-40F8-97A9-494692014F07"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IDeviceManager { void _1(); void _2(); void _3(); void _4(); void ResetDevice([MarshalAs(UnmanagedType.IUnknown)] object device, uint token); }
  [ComImport, Guid("545B3A48-3283-4F62-866F-A62D8F598F9F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ISampleAllocator {
    void SetDirectXManager([MarshalAs(UnmanagedType.IUnknown)] object manager); void UninitializeSampleAllocator(); void _3(); [PreserveSig] int AllocateSample(out ISample sample);
    void InitializeSampleAllocatorEx(uint first, uint most, IAttributes attributes, IAttributes type);
  }

  // --- Sound ---
  [ComImport, Guid("41D949AB-9862-444A-80F6-C261334DA5EB"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IActivateHandler { void ActivateCompleted(IActivateOperation operation); }
  [ComImport, Guid("72A22D78-CDE4-431D-B8CC-843A71199B6D"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IActivateOperation { void GetActivateResult(out int result, [MarshalAs(UnmanagedType.IUnknown)] out object client); }
  [ComImport, Guid("94EA2B94-E9CC-49E0-C0FF-EE64CA8F5B90"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAgile { }
  [ComImport, Guid("1CB9AD4C-DBFA-4C32-B178-C2F568A703B2"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface IAudioClient {
    void Initialize(int mode, uint flags, long buffer, long period, [In] ref WaveFormat format, IntPtr session); void _2(); void _3(); void _4(); void _5(); void _6(); void _7();
    void Start(); void Stop(); void Reset(); void SetEventHandle(IntPtr handle); void GetService([In] ref Guid id, [MarshalAs(UnmanagedType.IUnknown)] out object service);
  }
  [ComImport, Guid("C8ADBD64-E71E-48A0-A4DE-185C395CD317"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
  interface ICaptureClient { [PreserveSig] int GetBuffer(out IntPtr data, out uint frames, out uint flags, out ulong position, out ulong time); [PreserveSig] int ReleaseBuffer(uint frames); }
  [StructLayout(LayoutKind.Sequential, Pack = 1)] struct WaveFormat { public ushort tag, channels; public uint rate, bytesPerSecond; public ushort block, bits, extra; }

  [StructLayout(LayoutKind.Sequential)] struct Point { public int x, y; }
  [StructLayout(LayoutKind.Sequential)] struct Rect { public int left, top, right, bottom; }

  static class Native {
    [DllImport("d3d11.dll")] public static extern int D3D11CreateDevice(IntPtr adapter, int driver, IntPtr software, uint flags, IntPtr levels, uint count, uint sdk, out IntPtr device, out int level, out IntPtr context);
    [DllImport("d3d11.dll")] public static extern int CreateDirect3D11DeviceFromDXGIDevice(IntPtr dxgi, out IntPtr device);
    [DllImport("mfplat.dll")] public static extern int MFStartup(uint version, uint flags);
    [DllImport("mfplat.dll")] public static extern int MFCreateAttributes(out IAttributes attributes, uint size);
    [DllImport("mfplat.dll")] public static extern int MFCreateMediaType(out IAttributes type);
    [DllImport("mfplat.dll")] public static extern int MFCreateSample(out ISample sample);
    [DllImport("mfplat.dll")] public static extern int MFCreateMemoryBuffer(uint size, out IBuffer buffer);
    [DllImport("mfplat.dll")] public static extern int MFCreateDXGIDeviceManager(out uint token, out IDeviceManager manager);
    [DllImport("mfplat.dll")] public static extern int MFCreateVideoSampleAllocatorEx([In] ref Guid id, [MarshalAs(UnmanagedType.IUnknown)] out object allocator);
    [DllImport("mf.dll")] public static extern int MFCreateSampleGrabberSinkActivate(IAttributes type, ISampleCallback callback, out IActivate activate);
    [DllImport("mfreadwrite.dll")] public static extern int MFCreateSinkWriterFromMediaSink([MarshalAs(UnmanagedType.IUnknown)] object sink, IAttributes attributes, out ISinkWriter writer);
    [DllImport("mmdevapi.dll", CharSet = CharSet.Unicode)] public static extern int ActivateAudioInterfaceAsync(string device, [In] ref Guid id, IntPtr parameters, IActivateHandler handler, out IActivateOperation operation);
    [DllImport("winmm.dll")] public static extern uint timeBeginPeriod(uint ms);
    [DllImport("winmm.dll")] public static extern uint timeEndPeriod(uint ms);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr after, string windowClass, string title);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr window);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr window);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr window, out uint processId);
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr window, out Rect rect);
    [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr window, ref Point point);
    [DllImport("user32.dll")] public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr context);
    [DllImport("dwmapi.dll")] public static extern int DwmGetWindowAttribute(IntPtr window, int attribute, out Rect value, int size);
  }

  // These objects are used so often that they are called through their function table, without a wrapper object for each picture.
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int CreateTexture2D(IntPtr self, ref TextureInfo info, IntPtr data, out IntPtr texture);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate void CopyRegion(IntPtr self, IntPtr to, uint toIndex, uint x, uint y, uint z, IntPtr from, uint fromIndex, ref Area area);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate void CopyResource(IntPtr self, IntPtr to, IntPtr from);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate int Map(IntPtr self, IntPtr texture, uint index, int kind, uint flags, out Mapped mapped);
  [UnmanagedFunctionPointer(CallingConvention.StdCall)] delegate void Unmap(IntPtr self, IntPtr texture, uint index);
}
