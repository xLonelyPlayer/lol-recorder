// Records one window and the sound of its program. C# 5, compiled in memory by start.ps1.
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Drawing.Imaging;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Runtime.InteropServices.WindowsRuntime;
using System.Security.AccessControl;
using System.Security.Principal;
using System.Text;
using System.Threading;
using Windows.Graphics.Capture;
using Windows.Graphics.DirectX;
using Windows.Graphics.DirectX.Direct3D11;

namespace LolRecorder {
  public sealed class Options { public string Pipe, WindowClass; public uint Width, Height, Fps, Quality; }

  static class Tools {
    public static void Check(int result, string what) { if (result < 0) throw new Exception(what + " failed (0x" + result.ToString("X8") + ")"); }
    public static T Method<T>(IntPtr self, int slot) { return (T)(object)Marshal.GetDelegateForFunctionPointer(Marshal.ReadIntPtr(Marshal.ReadIntPtr(self), slot * IntPtr.Size), typeof(T)); }
    /** Time of the performance counter in units of 100 ns, like the times that Windows gives with sound. */
    public static long Now() { return (long)(Stopwatch.GetTimestamp() * (1e7 / Stopwatch.Frequency)); }
    public static void Free(object com) { if (com != null) Marshal.ReleaseComObject(com); }
    public static void Free(IntPtr com) { if (com != IntPtr.Zero) Marshal.Release(com); }
  }

  /** The graphics device. Pictures stay in the memory of the graphics card all the way to the encoder. */
  sealed class Graphics : IDisposable {
    public static readonly Guid TextureId = new Guid("6F15AAF2-D208-4E89-9AB4-489535D34F9C");
    public readonly object Device; public readonly IDirect3DDevice CaptureDevice;
    readonly IntPtr device, context; readonly CreateTexture2D createTexture; readonly CopyRegion copyRegion; readonly CopyResource copyResource; readonly Map map; readonly Unmap unmap;

    public Graphics() {
      int level; Tools.Check(Native.D3D11CreateDevice(IntPtr.Zero, 1, IntPtr.Zero, 0x820, IntPtr.Zero, 0, 7, out device, out level, out context), "The graphics device");
      Device = Marshal.GetObjectForIUnknown(device); ((IMultithread)Device).SetMultithreadProtected(1);
      createTexture = Tools.Method<CreateTexture2D>(device, 5); map = Tools.Method<Map>(context, 14); unmap = Tools.Method<Unmap>(context, 15); copyRegion = Tools.Method<CopyRegion>(context, 46); copyResource = Tools.Method<CopyResource>(context, 47);
      IntPtr dxgi, winrt; var id = new Guid("54EC77FA-1377-44E6-8C32-88FD5F44C84C");
      Tools.Check(Marshal.QueryInterface(device, ref id, out dxgi), "The graphics device"); Tools.Check(Native.CreateDirect3D11DeviceFromDXGIDevice(dxgi, out winrt), "The capture device"); Tools.Free(dxgi);
      CaptureDevice = (IDirect3DDevice)Marshal.GetObjectForIUnknown(winrt); Tools.Free(winrt);
    }
    public IntPtr CreateTexture(uint width, uint height, bool readable) {
      var info = new TextureInfo { width = width, height = height, mips = 1, array = 1, format = 87, samples = 1, usage = readable ? 3u : 0u, bind = readable ? 0u : 0x28u, cpu = readable ? 0x20000u : 0u };
      IntPtr texture; Tools.Check(createTexture(device, ref info, IntPtr.Zero, out texture), "A picture in graphics memory"); return texture;
    }
    public void Copy(IntPtr to, IntPtr from) { copyResource(context, to, from); }
    public void Copy(IntPtr to, uint index, IntPtr from, Area area) { copyRegion(context, to, index, 0, 0, 0, from, 0, ref area); }
    public byte[] Read(IntPtr texture, int width, int height, int newWidth, int newHeight, ImageFormat format) {
      var copy = CreateTexture((uint)width, (uint)height, true); Mapped mapped;
      try {
        copyResource(context, copy, texture); Tools.Check(map(context, copy, 0, 1, 0, out mapped), "Reading a picture");
        try {
          using (var whole = new Bitmap(width, height, (int)mapped.rowBytes, PixelFormat.Format32bppRgb, mapped.data))
          using (var result = new Bitmap(newWidth, newHeight, PixelFormat.Format24bppRgb))
          using (var drawing = System.Drawing.Graphics.FromImage(result))
          using (var bytes = new MemoryStream()) {
            drawing.InterpolationMode = InterpolationMode.HighQualityBilinear; drawing.PixelOffsetMode = PixelOffsetMode.Half;
            drawing.DrawImage(whole, new Rectangle(0, 0, newWidth, newHeight)); result.Save(bytes, format); return bytes.ToArray();
          }
        } finally { unmap(context, copy, 0); }
      } finally { Tools.Free(copy); }
    }
    public void Dispose() { Tools.Free(context); Tools.Free(device); }
  }

  /** The newest picture of a window, on a canvas of a fixed size. */
  sealed class WindowPictures : IDisposable {
    readonly Graphics graphics; readonly IntPtr window, canvas; readonly uint width, height;
    readonly Direct3D11CaptureFramePool pool; readonly GraphicsCaptureSession session; Windows.Graphics.SizeInt32 size; Area inside;

    public WindowPictures(Graphics graphics, IntPtr window, IntPtr canvas, uint width, uint height) {
      this.graphics = graphics; this.window = window; this.canvas = canvas; this.width = width; this.height = height;
      var id = new Guid("79C3F95B-31F7-4EC2-A464-632EF5D30760"); var pointer = ((IItemInterop)WindowsRuntimeMarshal.GetActivationFactory(typeof(GraphicsCaptureItem))).CreateForWindow(window, ref id);
      var item = (GraphicsCaptureItem)Marshal.GetObjectForIUnknown(pointer); Tools.Free(pointer);
      size = item.Size; inside = Inside();
      pool = Direct3D11CaptureFramePool.CreateFreeThreaded(graphics.CaptureDevice, DirectXPixelFormat.B8G8R8A8UIntNormalized, 2, size);
      session = pool.CreateCaptureSession(item);
      try { session.IsBorderRequired = false; } catch (Exception) { } // Then Windows draws its yellow frame around the window. The video is the same.
      session.StartCapture();
    }
    /** The picture of a window includes its title bar and frame. Only the part inside of them is recorded. */
    Area Inside() {
      Rect client, frame; var corner = new Point();
      if (!Native.GetClientRect(window, out client) || !Native.ClientToScreen(window, ref corner) || Native.DwmGetWindowAttribute(window, 9, out frame, 16) < 0) return new Area { right = Math.Min(width, (uint)size.Width), bottom = Math.Min(height, (uint)size.Height), back = 1 };
      int left = Math.Max(0, corner.x - frame.left), top = Math.Max(0, corner.y - frame.top);
      return new Area { left = (uint)left, top = (uint)top, right = (uint)Math.Min(size.Width, left + Math.Min((int)width, client.right)), bottom = (uint)Math.Min(size.Height, top + Math.Min((int)height, client.bottom)), back = 1 };
    }
    /** Copies the newest picture to the canvas. False when there is no new one. */
    public bool Update(IntPtr black) {
      Direct3D11CaptureFrame newest = null;
      for (var frame = pool.TryGetNextFrame(); frame != null; frame = pool.TryGetNextFrame()) { if (newest != null) newest.Dispose(); newest = frame; }
      if (newest == null) return false;
      using (newest) {
        var now = newest.ContentSize;
        if (now.Width != size.Width || now.Height != size.Height) {
          size = now; inside = Inside(); graphics.Copy(canvas, black);
          pool.Recreate(graphics.CaptureDevice, DirectXPixelFormat.B8G8R8A8UIntNormalized, 2, size); return true;
        }
        if (inside.right <= inside.left || inside.bottom <= inside.top) return false;
        var surface = newest.Surface; var id = Graphics.TextureId; var texture = ((ISurfaceAccess)(object)surface).GetInterface(ref id);
        graphics.Copy(canvas, 0, texture, inside); Tools.Free(texture); Tools.Free(surface);
      }
      return true;
    }
    public void Dispose() { session.Dispose(); pool.Dispose(); }
  }

  /** The sound of one process and its children, and of nothing else on the PC. */
  sealed class ProgramSound : IDisposable {
    sealed class Activation : IActivateHandler, IAgile {
      public readonly ManualResetEvent Done = new ManualResetEvent(false); public object Client; public int Result;
      public void ActivateCompleted(IActivateOperation operation) { operation.GetActivateResult(out Result, out Client); Done.Set(); }
    }
    readonly IAudioClient client; readonly ICaptureClient packets;
    public ProgramSound(uint processId, AutoResetEvent ready) {
      // AUDIOCLIENT_ACTIVATION_PARAMS (process loopback, this process and its children) inside a PROPVARIANT of the kind "blob".
      var parameters = Marshal.AllocHGlobal(12); var variant = Marshal.AllocHGlobal(24);
      try {
        Marshal.WriteInt32(parameters, 0, 1); Marshal.WriteInt32(parameters, 4, (int)processId); Marshal.WriteInt32(parameters, 8, 0);
        for (int i = 0; i < 24; i += 4) Marshal.WriteInt32(variant, i, 0);
        Marshal.WriteInt16(variant, 0, 65); Marshal.WriteInt32(variant, 8, 12); Marshal.WriteIntPtr(variant, 16, parameters);
        var id = typeof(IAudioClient).GUID; var activation = new Activation(); IActivateOperation operation;
        Tools.Check(Native.ActivateAudioInterfaceAsync("VAD\\Process_Loopback", ref id, variant, activation, out operation), "The sound of the game");
        if (!activation.Done.WaitOne(5000)) throw new Exception("The sound of the game took too long");
        Tools.Check(activation.Result, "The sound of the game"); GC.KeepAlive(operation); client = (IAudioClient)activation.Client;
      } finally { Marshal.FreeHGlobal(variant); Marshal.FreeHGlobal(parameters); }
      var format = new WaveFormat { tag = 1, channels = 2, rate = VideoFile.SoundRate, bytesPerSecond = VideoFile.SoundRate * 4, block = 4, bits = 16 };
      client.Initialize(0, 0x60000, 2000000, 0, ref format, IntPtr.Zero); client.SetEventHandle(ready.SafeWaitHandle.DangerousGetHandle());
      object service; var captureId = typeof(ICaptureClient).GUID; client.GetService(ref captureId, out service); packets = (ICaptureClient)service; client.Start();
    }
    /** Gives every waiting packet: its time, its data (none when silent) and its length. */
    public void Read(Action<long, byte[], int> use) {
      for (;;) {
        IntPtr data; uint frames, flags; ulong position, time;
        // A program that ends takes its sound with it. The video goes on.
        if (packets.GetBuffer(out data, out frames, out flags, out position, out time) != 0 || frames == 0) return;
        byte[] bytes = null; if ((flags & 2) == 0) { bytes = new byte[frames * 4]; Marshal.Copy(data, bytes, 0, bytes.Length); }
        packets.ReleaseBuffer(frames); use((long)time, bytes, (int)frames);
      }
    }
    public void Dispose() { try { client.Stop(); } catch (Exception) { } Tools.Free(packets); Tools.Free(client); }
  }

  /** Encodes with the encoder of Windows for the wanted type, and gives every encoded sample to the callback. */
  sealed class Encoder : ISampleCallback, IClockStateSink {
    readonly Action<byte[]> use; readonly IActivate sink; readonly ISinkWriter writer; volatile Exception problem;

    public Encoder(IAttributes target, IAttributes settings, IAttributes input, IAttributes encoding, Action<byte[]> use) {
      this.use = use; Tools.Check(Native.MFCreateSampleGrabberSinkActivate(target, this, out sink), "The encoder");
      var noClock = new Guid("0EFDA2C0-2B69-4E2E-AB8D-46DCBFF7D25D"); sink.SetUINT32(ref noClock, 1);
      object media; var id = new Guid("6EF2A660-47C0-4666-B13D-CBB717F2FA2C"); sink.ActivateObject(ref id, out media);
      Tools.Check(Native.MFCreateSinkWriterFromMediaSink(media, settings, out writer), "The encoder");
      writer.SetInputMediaType(0, input, encoding); writer.BeginWriting();
    }
    public void Write(ISample sample) { if (problem != null) throw problem; writer.WriteSample(0, sample); }
    /** Returns after the last encoded sample has arrived. */
    public void Close() { try { writer.Complete(); } finally { while (Marshal.ReleaseComObject(writer) > 0) { } sink.ShutdownObject(); Tools.Free(sink); } if (problem != null) throw problem; }

    public void OnProcessSample(ref Guid major, uint flags, long time, long duration, IntPtr data, uint bytes) {
      if (problem != null) return;
      try { var copy = new byte[bytes]; Marshal.Copy(data, copy, 0, copy.Length); use(copy); } catch (Exception error) { problem = error; } // such as a full drive
    }
    public void OnClockStart(long time, long offset) { } public void OnClockStop(long time) { } public void OnClockPause(long time) { } public void OnClockRestart(long time) { } public void OnClockSetRate(long time, float rate) { }
    public void OnSetPresentationClock(IntPtr clock) { } public void OnShutdown() { }
  }

  /** The video file. The graphics card encodes the pictures. */
  sealed class VideoFile {
    public const uint SoundRate = 48000; const uint soundBits = 160000; const int noFreePicture = unchecked((int)0xC00D4A3E);
    const string major = "48EBA18E-F8C9-4687-BF11-0A74C9F96A8F", sub = "F7E34C9A-42E8-4714-B74B-CB29D72C35E5", baseId = "-0000-0010-8000-00AA00389B71";
    readonly Graphics graphics; readonly PiecesFile file; readonly Encoder video, sound; readonly ISampleAllocator free; readonly uint fps, pictureBytes; readonly Area all; long pictures, soundFrames;

    static void Number(IAttributes to, string key, uint value) { var id = new Guid(key); to.SetUINT32(ref id, value); }
    static void Pair(IAttributes to, string key, uint high, uint low) { var id = new Guid(key); to.SetUINT64(ref id, ((ulong)high << 32) | low); }
    static void Id(IAttributes to, string key, string value) { var id = new Guid(key); var v = new Guid(value); to.SetGUID(ref id, ref v); }
    static IAttributes Attributes() { IAttributes attributes; Tools.Check(Native.MFCreateAttributes(out attributes, 8), "Media Foundation"); return attributes; }

    static IAttributes VideoType(string subtype, Options options) {
      IAttributes type; Tools.Check(Native.MFCreateMediaType(out type), "Media Foundation");
      Id(type, major, "73646976" + baseId); Id(type, sub, subtype + baseId);
      Pair(type, "1652C33D-D6B2-4012-B834-72030849A37D", options.Width, options.Height); Pair(type, "C459A2E8-3D2C-4E44-B132-FEE5156C7BB0", options.Fps, 1); Pair(type, "C6376A1E-8D0A-4027-BE45-6D9A0AD39BB6", 1, 1);
      Number(type, "E2724BB8-E676-4806-B4B2-A8D6EFB44CCD", 2); // whole pictures, no half ones
      return type;
    }
    static IAttributes SoundType(string subtype, uint bytesPerSecond) {
      IAttributes type; Tools.Check(Native.MFCreateMediaType(out type), "Media Foundation");
      Id(type, major, "73647561" + baseId); Id(type, sub, subtype + baseId);
      Number(type, "37E48BF5-645E-4C5B-89DE-ADA9E29B696A", 2); Number(type, "5FAEEAE7-0290-4C31-9E8A-C534F68D9DBA", SoundRate); Number(type, "F2DEB57F-40FA-4764-AA33-ED4F2D1FF669", 16);
      Number(type, "1AAB75C8-CFEF-451C-AB95-AC034B8E1731", bytesPerSecond);
      return type;
    }

    public VideoFile(string path, Graphics graphics, Options options) {
      this.graphics = graphics; fps = options.Fps; pictureBytes = options.Width * options.Height * 4; all = new Area { right = options.Width, bottom = options.Height, back = 1 };
      uint token; IDeviceManager manager; Tools.Check(Native.MFCreateDXGIDeviceManager(out token, out manager), "The encoder"); manager.ResetDevice(graphics.Device, token);

      var settings = Attributes(); var managerKey = new Guid("EC822DA2-E1E9-4B29-A0D8-563C719F5269"); settings.SetUnknown(ref managerKey, manager);
      Number(settings, "A634A91C-822B-41B9-A494-4DE4643612B0", 1); Number(settings, "08B845D8-2B74-4AFE-9D53-BE16D2D5AE4F", 1); // encoder of the graphics card, never wait
      var target = VideoType("43564548", options); // HEVC
      Number(target, "20332624-FB0D-4D9E-BD0D-CBF6786C102E", 6000000); Number(target, "AD76A80B-2D5C-4E0B-B375-64E520137036", 1);
      Number(target, "C21B8EE5-B956-4071-8DAF-325EDF5CAB11", 2); Number(target, "3E23D450-2C75-4D25-A00E-B91670D12327", 1); // colors of HD video
      var encoding = Attributes(); Number(encoding, "95F31B26-95A4-41AA-9303-246A7FC6EEF1", fps); // a key picture each second
      Number(encoding, "1C0608E9-370C-4710-8A58-CB6181C42423", 3); Number(encoding, "FCBF57A3-7EA5-4B0C-9644-69B40C39C391", options.Quality); // same quality everywhere, size follows
      var picture = VideoType("00000015", options);
      var plain = SoundType("00000001", SoundRate * 4); Number(plain, "322DE230-9EEB-43BD-AB7A-FF412251541D", 4);

      object allocator; var allocatorId = typeof(ISampleAllocator).GUID; Tools.Check(Native.MFCreateVideoSampleAllocatorEx(ref allocatorId, out allocator), "The encoder"); free = (ISampleAllocator)allocator;
      free.SetDirectXManager(manager); var textures = Attributes(); Number(textures, "EACF97AD-065C-4408-BEE3-FDCBFD128BE2", 0x28); free.InitializeSampleAllocatorEx(4, 30, textures, picture);

      file = new PiecesFile(path, options.Width, options.Height, fps, SoundRate, soundBits);
      try { video = new Encoder(target, settings, picture, encoding, file.AddPicture); sound = new Encoder(SoundType("00001610", soundBits / 8), Attributes(), plain, null, file.AddSound); } catch (Exception) { file.Dispose(); throw; }
    }

    /** Time at which the next picture is due, from the start of the video. */
    public long NextPicture { get { return pictures * 10000000 / fps; } }
    /** False when the encoder still needs all pictures that it got. */
    public bool WritePicture(IntPtr canvas) {
      ISample sample; int answer = free.AllocateSample(out sample); if (answer == noFreePicture) return false; Tools.Check(answer, "The encoder");
      IBuffer buffer; sample.GetBufferByIndex(0, out buffer); var place = (ITextureBuffer)buffer; IntPtr texture; uint index; var id = Graphics.TextureId;
      place.GetResource(ref id, out texture); place.GetSubresourceIndex(out index); graphics.Copy(texture, index, canvas, all); Tools.Free(texture);
      buffer.SetCurrentLength(pictureBytes); sample.SetSampleTime(NextPicture); sample.SetSampleDuration(10000000 / fps); video.Write(sample); pictures++;
      Tools.Free(buffer); Tools.Free(sample); return true;
    }

    /** Sound at a time from the start of the video. Holes become silence, and sound that comes twice is left out. */
    public void WriteSound(long time, byte[] data, int frames) {
      long hole = time * SoundRate / 10000000 - soundFrames; const int tolerance = (int)SoundRate / 50; int skip = 0;
      if (hole > tolerance) Write(null, 0, (int)hole);
      else if (hole < -tolerance || soundFrames == 0) skip = (int)Math.Min(frames, Math.Max(0, -hole));
      if (frames > skip) Write(data, skip, frames - skip);
    }
    /** A program without sound sends nothing. The file still needs sound of the same length as the pictures. */
    public void FillSilence(long time) { long missing = time * SoundRate / 10000000 - soundFrames; if (missing > SoundRate) Write(null, 0, (int)(missing - SoundRate / 2)); }

    void Write(byte[] data, int start, int frames) {
      IBuffer buffer; uint max, current; IntPtr to; int bytes = frames * 4; Tools.Check(Native.MFCreateMemoryBuffer((uint)bytes, out buffer), "Sound");
      buffer.Lock(out to, out max, out current); if (data == null) Marshal.Copy(new byte[bytes], 0, to, bytes); else Marshal.Copy(data, start * 4, to, bytes); buffer.Unlock(); buffer.SetCurrentLength((uint)bytes);
      ISample sample; Tools.Check(Native.MFCreateSample(out sample), "Sound"); sample.AddBuffer(buffer); sample.SetSampleTime(soundFrames * 10000000 / SoundRate); sample.SetSampleDuration(frames * 10000000L / SoundRate);
      sound.Write(sample); soundFrames += frames; Tools.Free(sample); Tools.Free(buffer);
    }
    public void Close() {
      try { sound.Close(); } finally { try { video.Close(); } finally { file.Dispose(); try { free.UninitializeSampleAllocator(); } catch (Exception) { } Tools.Free(free); } }
    }
  }

  /** One video file, recorded on its own thread from the first request until Finish. */
  sealed class Recording : IDisposable {
    public readonly string Path;
    /** Set after the file is closed, when the recording broke off. */
    public volatile Exception Problem;
    readonly Options options; readonly Thread thread; readonly ManualResetEvent begun = new ManualResetEvent(false); readonly Graphics graphics = new Graphics(); readonly IntPtr canvas, black;
    volatile bool isWanted = true; long startedAt;

    public Recording(string path, Options options) {
      Path = path; this.options = options; canvas = graphics.CreateTexture(options.Width, options.Height, false); black = graphics.CreateTexture(options.Width, options.Height, false);
      graphics.Copy(canvas, black);
      thread = new Thread(() => { try { Run(); } catch (Exception error) { Problem = error; } finally { begun.Set(); } });
      thread.SetApartmentState(ApartmentState.MTA); thread.Priority = ThreadPriority.AboveNormal; thread.Start(); begun.WaitOne();
    }
    public long VideoMs { get { return (Tools.Now() - Interlocked.Read(ref startedAt)) / 10000; } }
    public byte[] Picture(int width, int height, ImageFormat format) { return graphics.Read(canvas, (int)options.Width, (int)options.Height, width, height, format); }
    public void Finish() { isWanted = false; thread.Join(); }
    public void Dispose() { Finish(); Tools.Free(canvas); Tools.Free(black); graphics.Dispose(); }

    IntPtr FindWindow() {
      var window = IntPtr.Zero;
      do window = Native.FindWindowEx(IntPtr.Zero, window, options.WindowClass, null); while (window != IntPtr.Zero && !Native.IsWindowVisible(window));
      return window;
    }

    void Run() {
      Native.SetThreadDpiAwarenessContext(new IntPtr(-4)); // sizes of windows in real pixels
      var window = FindWindow(); if (window == IntPtr.Zero) throw new Exception("The game has no window");
      WindowPictures pictures = null; ProgramSound sound = null; VideoFile file = null; var ready = new AutoResetEvent(false);
      Action open = () => { uint processId; Native.GetWindowThreadProcessId(window, out processId); pictures = new WindowPictures(graphics, window, canvas, options.Width, options.Height); sound = new ProgramSound(processId, ready); };
      Action close = () => { if (pictures != null) pictures.Dispose(); if (sound != null) sound.Dispose(); pictures = null; sound = null; };
      Native.timeBeginPeriod(1);
      try {
        file = new VideoFile(Path, graphics, options); open();
        // A minimized window sends no picture. Then the video starts black.
        for (var wait = Stopwatch.StartNew(); !pictures.Update(black) && wait.ElapsedMilliseconds < 500;) Thread.Sleep(5);
        long start = Tools.Now(), lookAt = 0; Interlocked.Exchange(ref startedAt, start); begun.Set();
        Action<long, byte[], int> use = (time, data, frames) => file.WriteSound(time - start, data, frames);
        while (isWanted) {
          long now = Tools.Now() - start;
          if (now >= lookAt) {
            lookAt = now + 10000000;
            if (window != IntPtr.Zero && !Native.IsWindow(window)) { close(); window = IntPtr.Zero; graphics.Copy(canvas, black); }
            if (window == IntPtr.Zero) { window = FindWindow(); if (window != IntPtr.Zero) try { open(); } catch (Exception) { close(); window = IntPtr.Zero; } } // may be gone again
          }
          if (sound != null) sound.Read(use);
          file.FillSilence(now);
          if (pictures != null) pictures.Update(black);
          long due = file.NextPicture;
          if (now < due) ready.WaitOne(Math.Max(1, (int)((due - now) / 10000)));
          else if (!file.WritePicture(canvas)) Thread.Sleep(1);
        }
      } finally { Native.timeEndPeriod(1); close(); if (file != null) file.Close(); }
    }
  }

  /** Answers requests on a named pipe: one line in, one line out, words separated by tabs. */
  public static class Program {
    static Recording recording;

    public static void Serve(Options options) {
      Exception problem = null; var thread = new Thread(() => { try { Listen(options); } catch (Exception error) { problem = error; } });
      thread.SetApartmentState(ApartmentState.MTA); thread.Start(); thread.Join(); if (problem != null) throw problem;
    }

    static void Listen(Options options) {
      Tools.Check(Native.MFStartup(0x20070, 0), "Media Foundation");
      var security = new PipeSecurity(); security.AddAccessRule(new PipeAccessRule(WindowsIdentity.GetCurrent().User, PipeAccessRights.FullControl, AccessControlType.Allow));
      using (var pipe = new NamedPipeServerStream(options.Pipe, PipeDirection.InOut, 1, PipeTransmissionMode.Byte, PipeOptions.None, 4096, 1 << 20, security)) {
        for (bool isOpen = true; isOpen;) {
          pipe.WaitForConnection();
          try {
            var line = new StreamReader(pipe, new UTF8Encoding(false), false, 1024, true).ReadLine(); if (line == null) continue;
            var words = line.Split('\t'); string answer; isOpen = words[0] != "quit";
            try { answer = Answer(words, options); } catch (Exception error) { answer = "error\t" + error.Message; }
            var bytes = Encoding.UTF8.GetBytes(answer.Replace('\r', ' ').Replace('\n', ' ') + "\n"); pipe.Write(bytes, 0, bytes.Length); pipe.WaitForPipeDrain();
          } catch (IOException) { } // The app went away while it waited.
          finally { if (pipe.IsConnected) pipe.Disconnect(); else try { pipe.Disconnect(); } catch (InvalidOperationException) { } }
        }
      }
    }

    static string Answer(string[] words, Options options) {
      switch (words[0]) {
        case "status":
          if (recording == null) return "ready";
          if (recording.Problem == null) return "recording\t" + recording.VideoMs;
          var failed = recording; End(); return "failed\t" + failed.Path + "\t" + failed.Problem.Message;
        case "start":
          if (recording != null) throw new Exception("A recording is already running");
          recording = new Recording(words[1], options); if (recording.Problem == null) return "ok";
          var problem = recording.Problem; End(); throw problem;
        case "finish": {
          if (recording == null) throw new Exception("No recording is running");
          var last = recording; End(); return last.Problem == null ? "ok\t" + last.Path : "failed\t" + last.Path + "\t" + last.Problem.Message;
        }
        case "picture":
          if (recording == null) throw new Exception("No recording is running");
          return "ok\t" + Convert.ToBase64String(recording.Picture(int.Parse(words[1]), int.Parse(words[2]), words[3] == "jpg" ? ImageFormat.Jpeg : ImageFormat.Bmp));
        case "quit": End(); return "ok";
        default: throw new Exception("Unknown request");
      }
    }
    static void End() { if (recording == null) return; var last = recording; recording = null; last.Dispose(); }
  }
}
