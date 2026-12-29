// Writes an MP4 file in pieces of one group of pictures each. Every piece is complete in itself, so after a crash all earlier ones play.
// Windows can write such files too, but only with H.264.
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;

namespace LolRecorder {
  /** Calculations: bytes in, bytes out. */
  static class Mp4 {
    public const int SoundTicks = 1024; const uint isLaterPicture = 0x1010000, isKeyPicture = 0x2000000;
    static readonly uint[] matrix = { 0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000 };

    public static byte[] Join(params byte[][] parts) { var all = new byte[parts.Sum(part => part.Length)]; int at = 0; foreach (var part in parts) { Buffer.BlockCopy(part, 0, all, at, part.Length); at += part.Length; } return all; }
    static byte[] U16(params int[] values) { return values.SelectMany(value => new[] { (byte)(value >> 8), (byte)value }).ToArray(); }
    static byte[] U32(params uint[] values) { return values.SelectMany(value => new[] { (byte)(value >> 24), (byte)(value >> 16), (byte)(value >> 8), (byte)value }).ToArray(); }
    static byte[] Text(string text) { return Encoding.ASCII.GetBytes(text); }
    static byte[] Box(string type, params byte[][] parts) { var body = Join(parts); return Join(U32((uint)body.Length + 8), Text(type), body); }
    static byte[] Described(byte tag, params byte[][] parts) { var body = Join(parts); return Join(new[] { tag, (byte)body.Length }, body); }

    /** The encoder separates the parts of a picture with 00 00 01. */
    public static List<byte[]> Units(byte[] stream) {
      var starts = new List<int>(); for (int i = 0; i + 2 < stream.Length; i++) if (stream[i] == 0 && stream[i + 1] == 0 && stream[i + 2] == 1) { starts.Add(i + 3); i += 2; }
      var units = new List<byte[]>();
      for (int n = 0; n < starts.Count; n++) {
        int end = n + 1 < starts.Count ? starts[n + 1] - 3 : stream.Length; while (end > starts[n] && stream[end - 1] == 0) end--;
        if (end > starts[n]) { var unit = new byte[end - starts[n]]; Buffer.BlockCopy(stream, starts[n], unit, 0, unit.Length); units.Add(unit); }
      }
      return units;
    }
    public static int Kind(byte[] unit) { return (unit[0] >> 1) & 63; }
    public static bool IsKey(int kind) { return kind >= 16 && kind <= 23; }
    /** Settings of the decoder. They belong into the header of the file and not into each picture. */
    public static bool IsSetting(int kind) { return kind >= 32 && kind <= 34; }
    /** In the file, each part has its length in front instead. */
    public static byte[] WithLengths(IEnumerable<byte[]> units) { return Join(units.SelectMany(unit => new[] { U32((uint)unit.Length), unit }).ToArray()); }

    static byte[] DecoderSettings(byte[][] units) {
      var sequence = units.First(unit => Kind(unit) == 33); var plain = new List<byte>(); // 00 00 03 stands for 00 00
      for (int i = 0, zeros = 0; i < sequence.Length && plain.Count < 15; i++) { if (zeros >= 2 && sequence[i] == 3) { zeros = 0; continue; } zeros = sequence[i] == 0 ? zeros + 1 : 0; plain.Add(sequence[i]); }
      int layers = ((plain[2] >> 1) & 7) + 1, nested = plain[2] & 1;
      return Join(new byte[] { 1 }, plain.Skip(3).Take(12).ToArray(), new byte[] { 0xF0, 0, 0xFC, 0xFD, 0xF8, 0xF8, 0, 0, (byte)(layers << 3 | nested << 2 | 3), (byte)units.Length },
        Join(units.Select(unit => Join(new[] { (byte)(0x80 | Kind(unit)) }, U16(1, unit.Length), unit)).ToArray()));
    }

    static byte[] Track(uint id, string kind, uint timescale, uint width, uint height, byte[] header, byte[] description) {
      var isSound = kind == "soun";
      return Box("trak",
        Box("tkhd", U32(3, 0, 0, id, 0, 0, 0, 0, 0, isSound ? 0x1000000u : 0u), U32(matrix), U32(width << 16, height << 16)),
        Box("mdia",
          Box("mdhd", U32(0, 0, 0, timescale, 0, 0x55C40000)),
          Box("hdlr", U32(0, 0), Text(kind), U32(0, 0, 0), new byte[1]),
          Box("minf", header, Box("dinf", Box("dref", U32(0, 1), Box("url ", U32(1)))),
            Box("stbl", Box("stsd", U32(0, 1), description), Box("stts", U32(0, 0)), Box("stsc", U32(0, 0)), Box("stsz", U32(0, 0, 0)), Box("stco", U32(0, 0))))));
    }

    public static byte[] Start(byte[][] settings, uint width, uint height, uint fps, uint soundRate, uint soundBits) {
      var picture = Box("hvc1", U32(0, 1, 0, 0, 0, 0), U16((int)width, (int)height), U32(0x480000, 0x480000, 0), U16(1), new byte[32], U16(24, -1),
        Box("hvcC", DecoderSettings(settings)), Box("colr", Text("nclx"), U16(1, 1, 1), new byte[1])); // colors of HD video
      var sound = Box("mp4a", U32(0, 1, 0, 0), U16(2, 16), U32(0, soundRate << 16),
        Box("esds", U32(0), Described(3, U16(0), new byte[1], Described(4, new byte[] { 0x40, 0x15, 0, 0, 0 }, U32(soundBits, soundBits), Described(5, new byte[] { 0x11, 0x90 })), Described(6, new byte[] { 2 })))); // AAC-LC, 48 kHz, stereo
      return Join(Box("ftyp", Text("iso5"), U32(512), Text("iso5iso6mp41")),
        Box("moov", Box("mvhd", U32(0, 0, 0, 1000, 0, 0x10000, 0x1000000, 0, 0), U32(matrix), U32(0, 0, 0, 0, 0, 0, 3)),
          Track(1, "vide", fps, width, height, Box("vmhd", U32(1, 0, 0)), picture), Track(2, "soun", soundRate, 0, 0, Box("smhd", U32(0, 0)), sound),
          Box("mvex", Box("trex", U32(0, 1, 1, 1, 0, isLaterPicture)), Box("trex", U32(0, 2, 1, SoundTicks, 0, isKeyPicture)))));
    }

    /** One group of pictures with its sound. Its first picture is a key picture. */
    public static byte[] Piece(uint number, IList<byte[]> pictures, long picturesBefore, IList<byte[]> sounds, long soundsBefore) {
      uint pictureBytes = (uint)pictures.Sum(picture => picture.Length);
      Func<uint, uint, long, uint, uint[], IList<byte[]>, byte[]> track = (id, flags, ticksBefore, start, more, samples) => samples.Count == 0 ? new byte[0] : Box("traf",
        Box("tfhd", U32(0x20000, id)), Box("tfdt", U32(0x1000000, (uint)(ticksBefore >> 32), (uint)ticksBefore)),
        Box("trun", U32(flags, (uint)samples.Count, start), U32(more), U32(samples.Select(sample => (uint)sample.Length).ToArray())));
      Func<uint, byte[]> header = start => Box("moof", Box("mfhd", U32(0, number)),
        track(1, 0x205, picturesBefore, start, new[] { isKeyPicture }, pictures), track(2, 0x201, soundsBefore * SoundTicks, start + pictureBytes, new uint[0], sounds));
      return Join(header((uint)header(0).Length + 8), Box("mdat", Join(pictures.ToArray()), Join(sounds.ToArray())));
    }
  }

  /** Collects encoded pictures and sound, which arrive on threads of Windows, and writes them piece by piece. */
  sealed class PiecesFile : IDisposable {
    readonly FileStream file; readonly uint width, height, fps, soundRate, soundBits; readonly object gate = new object();
    readonly List<byte[]> pictures = new List<byte[]>(), sounds = new List<byte[]>(); long pictureCount, soundCount; uint pieces;

    public PiecesFile(string path, uint width, uint height, uint fps, uint soundRate, uint soundBits) {
      this.width = width; this.height = height; this.fps = fps; this.soundRate = soundRate; this.soundBits = soundBits;
      file = new FileStream(path, FileMode.Create, FileAccess.Write, FileShare.Read | FileShare.Delete, 1); // The page plays the file while it is written.
    }
    public void AddPicture(byte[] encoded) {
      var units = Mp4.Units(encoded);
      lock (gate) {
        if (units.Any(unit => Mp4.IsKey(Mp4.Kind(unit)))) {
          Write(false);
          if (pictureCount == 0) { var start = Mp4.Start(units.Where(unit => Mp4.IsSetting(Mp4.Kind(unit))).ToArray(), width, height, fps, soundRate, soundBits); file.Write(start, 0, start.Length); }
        }
        pictures.Add(Mp4.WithLengths(units.Where(unit => !Mp4.IsSetting(Mp4.Kind(unit)))));
      }
    }
    public void AddSound(byte[] encoded) { lock (gate) sounds.Add(encoded); }

    void Write(bool isLast) {
      if (pictures.Count == 0) return;
      long end = (pictureCount + pictures.Count) * soundRate / fps; var ready = isLast ? sounds.ToList() : sounds.Take((int)Math.Max(0, end / Mp4.SoundTicks - soundCount)).ToList();
      var piece = Mp4.Piece(++pieces, pictures, pictureCount, ready, soundCount); file.Write(piece, 0, piece.Length); file.Flush();
      pictureCount += pictures.Count; soundCount += ready.Count; pictures.Clear(); sounds.RemoveRange(0, ready.Count);
    }
    public void Dispose() { lock (gate) { try { Write(true); } finally { file.Dispose(); } } }
  }
}
