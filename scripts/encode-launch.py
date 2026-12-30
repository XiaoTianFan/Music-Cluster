#!/usr/bin/env python3
"""Build the launch player's HLS ladder and independent progressive fallbacks.

Usage: python scripts/encode-launch.py /path/to/masters /tmp/new-stream
Input names are music-cluster-landscape.mp4 and music-cluster-portrait.mp4.
Requires FFmpeg with libx264, libvpx and libopus. No network access required.
Publish a new immutable directory when the source or recipe changes.
"""
import argparse
import json
import math
from pathlib import Path
import shutil
import subprocess
import tempfile

# short edge, target video kbps, ceiling kbps, AVC profile and maximum level
LAYERS = [
    (270, 155, 210, "baseline", "3.0"),
    (360, 360, 485, "baseline", "3.0"),
    (540, 840, 1130, "main", "3.1"),
    (720, 1780, 2300, "main", "3.1"),
    (1080, 3950, 4980, "high", "4.0"),
]
# Non-native WebKit decoders can expose the H.264 coded width instead of the
# cropped size during a level switch. These exact 16:9 pictures need no crop
# metadata on either axis. They share the existing 720p tier and its profile.
ALIGNED_LAYERS = [
    (288, 195, 270, "main", "3.1"),
    (432, 515, 720, "main", "3.1"),
    (576, 1000, 1380, "main", "3.1"),
]
ALIGNED_LEVELS = [288, 432, 576, 720]
FPS, SECONDS = 30, 48


def run(*args):
    subprocess.run(["ffmpeg", "-nostdin", "-y", "-hide_banner", "-v", "error",
                    "-xerror", "-filter_threads", "1", "-threads", "2", *map(str, args)], check=True)


def dimensions(height, layout):
    width = height * 16 // 9
    return (width, height) if layout == "landscape" else (height, width)


def source_args(master, size):
    # The masters are 60 Hz. Keep even frames exactly, including the first one.
    w, h = size
    return ["-i", master, "-map", "0:v:0", "-map", "0:a:0", "-map_metadata", "-1",
            "-vf", f"framestep=2,scale={w}:{h}:flags=lanczos,setsar=1,format=yuv420p",
            "-colorspace", "bt709", "-color_range", "tv", "-r", FPS, "-t", SECONDS]


def layer(master, layout, base, settings):
    short, rate, ceiling, profile, level = settings
    w, h = dimensions(short, layout)
    dest = base / str(short)
    dest.mkdir(exist_ok=True, parents=True)
    print(f"{layout} {w}x{h} {rate}k", flush=True)
    with tempfile.TemporaryDirectory() as tmp:
        film = Path(tmp) / "temporary.mp4"
        # Closed one-second GOPs share decode and display timestamps across every
        # layer. The same AAC stream is encoded with identical settings in each.
        run(*source_args(master, (w,h)), "-c:v", "libx264", "-threads:v", "3", "-preset", "fast",
            "-profile:v", profile, "-level:v", level, "-b:v", f"{rate}k", "-maxrate", f"{ceiling}k",
            "-bufsize", f"{ceiling}k", "-g", FPS, "-keyint_min", FPS, "-sc_threshold", "0",
            "-x264-params", "open-gop=0:force-cfr=1:vbv-init=0.55", "-bf", "0",
            "-c:a", "aac", "-b:a", "112k", "-ar", "48000", "-ac", "2", "-threads:a", "1",
            "-movflags", "+faststart", "-video_track_timescale", "90000", film)
        if short == 360:
            shutil.copyfile(film, base / "start.mp4")
        run("-i", film, "-map", "0:v:0", "-map", "0:a:0", "-c", "copy",
            "-f", "hls", "-hls_segment_type", "fmp4", "-hls_time", "1",
            "-hls_flags", "independent_segments", "-hls_playlist_type", "vod",
            "-hls_fmp4_init_filename", "init.mp4", "-hls_segment_filename",
            dest / "%02d.m4s", dest / "index.m3u8")


def describe(dest, size):
    w, h = size
    short = min(w, h)
    info = (dest / "index.m3u8").read_text()
    assert info.count("#EXTINF:1.000000,") == SECONDS and "#EXT-X-ENDLIST" in info
    assert '#EXT-X-MAP:URI="init.mp4"' in info and "#EXT-X-INDEPENDENT-SEGMENTS" in info
    init = (dest / "init.mp4").read_bytes()
    config = init.index(b"avcC") + 5
    codec = init[config:config+3].hex()
    sizes = [(dest / f"{n:02}.m4s").stat().st_size for n in range(SECONDS)]
    peak = math.ceil(max(sizes) * 8 / 1000) * 1000
    mean = math.ceil(sum(sizes) * 8 / SECONDS)
    print(f"  {codec}  first {sizes[0]:,} B  mean {mean:,}  peak {peak:,}",flush=True)
    return (
        f'#EXT-X-STREAM-INF:BANDWIDTH={peak},AVERAGE-BANDWIDTH={mean},'
        f'RESOLUTION={w}x{h},FRAME-RATE=30.000,CODECS="avc1.{codec},mp4a.40.2",CLOSED-CAPTIONS=NONE\n'
        f'{short}/index.m3u8\n'
    )


def playlists(layout, base):
    variants = {n: describe(base / str(n), dimensions(n, layout)) for n, *_ in LAYERS + ALIGNED_LAYERS}
    for n in ALIGNED_LEVELS:
        assert all(side % 16 == 0 for side in dimensions(n, layout))
    prefix = '#EXTM3U\n#EXT-X-VERSION:7\n#EXT-X-INDEPENDENT-SEGMENTS\n'
    # Native HLS starts with the first suitable variant. Reserve the lower
    # stream for data saving or a bandwidth drop during normal playback.
    for name, order in [("master", [360,270,540,720,1080]), ("save", [270,360]),
                        ("aligned", ALIGNED_LEVELS), ("aligned-save", [288])]:
        (base / (name + ".m3u8")).write_text(prefix+"".join(variants[n] for n in order))


def encode(args, layout):
    master = args.source / f"music-cluster-{layout}.mp4"
    probe = json.loads(subprocess.check_output([
        "ffprobe", "-loglevel", "error", "-show_streams", "-of", "json", str(master)]))
    video = next(s for s in probe['streams'] if s['codec_type']=='video')
    assert (video['width'],video['height']) == dimensions(1080,layout)
    assert video['r_frame_rate']=='60/1' and int(video['nb_frames'])==60*SECONDS
    base = args.dest / layout
    base.mkdir(parents=True, exist_ok=True)
    if not args.webm_only:
        for settings in LAYERS + ALIGNED_LAYERS:
            layer(master, layout, base, settings)
        playlists(layout, base)
    if not args.hls_only:
        print(f"{layout} WebM", flush=True)
        run(*source_args(master, dimensions(450,layout)), "-c:v", "libvpx-vp9",
            "-b:v", "620k", "-crf", "32", "-maxrate", "900k", "-bufsize", "1250k",
            "-threads", "3", "-deadline", "good", "-cpu-used", "4", "-row-mt", "1",
            "-tile-columns", "1", "-g", "30", "-c:a", "libopus", "-b:a", "96k",
            "-ar", "48000", "-ac", "2", "-cluster_time_limit", "1000", "-cues_to_front", "1",
            base / "compat.webm")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("source", type=Path)
    cli.add_argument("dest", type=Path)
    cli.add_argument("--layout", choices=["landscape","portrait"])
    mode = cli.add_mutually_exclusive_group()
    mode.add_argument("--hls-only", action="store_true")
    mode.add_argument("--webm-only", action="store_true")
    options = cli.parse_args()
    for aspect in ([options.layout] if options.layout else ["landscape","portrait"]):
        encode(options,aspect)
