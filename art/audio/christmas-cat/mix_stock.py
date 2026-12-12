"""Build the two campaign songs and standalone cat cues with Python 3 and FFmpeg 8.
Run from any directory: python art/audio/christmas-cat/mix_stock.py
Pass --idles-only to render the cat clips independently of the songs.

Both owner-supplied stereo MP3s are mastered from the first decoded frame through EOF.
Each song uses its own single-input signal path, 0.95x tempo and unity pitch.
The idle cues are excerpts of Kerzoven's "Cat Purr & Meow" field recordings (CC0):
https://opengameart.org/content/cat-purr-meow
https://opengameart.org/sites/default/files/cat_softmew.wav
https://opengameart.org/sites/default/files/cat_purrsleepy_loop.wav
https://opengameart.org/sites/default/files/cat_mewpurr.wav
"""

import argparse
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory


HERE = Path(__file__).resolve().parent
REPO = HERE.parents[2]
ASSETS = REPO / "public/assets/audio/christmas-cat"
SONGS = {
    "stock-6": "background_music-new-yearx27s-sound-of-magic-6-441517.mp3",
    "stock-7": "background_music-new-yearx27s-sound-of-magic-7-441516.mp3",
}
SONG_FILTER = (
    "apad=pad_dur=0.08,"
    "rubberband=tempo=0.95:pitch=1:transients=mixed:channels=together,"
    "treble=f=3800:g=-2.4,"
    "acompressor=threshold=0.25:ratio=1.35:attack=12:release=180:link=maximum"
)


def ffmpeg(*args, loglevel="error"):
    return subprocess.run(
        ["ffmpeg", "-hide_banner", "-nostats", "-loglevel", loglevel, "-y", *map(str, args)],
        stdout=subprocess.DEVNULL, stderr=subprocess.PIPE, check=True, text=True,
    ).stderr


def levels(wav):
    report = ffmpeg("-i", wav, "-af", "loudnorm=print_format=json", "-f", "null", "-",
                    loglevel="info")
    meter = json.loads(report[report.rindex("{"):report.rindex("}") + 1])
    return float(meter["input_i"]), float(meter["input_tp"])


def master_song(source, target, scratch):
    # The short silence after EOF lets the stretcher release the last source samples.
    ffmpeg("-i", source, "-map", "0:a:0", "-af", SONG_FILTER, "-ar", 48000,
           "-c:a", "pcm_f32le", scratch)
    loudness, peak = levels(scratch)
    gain_db = min(-19.0 - loudness, -3.0 - peak)
    ffmpeg("-i", scratch, "-af", f"volume={gain_db:.3f}dB", "-c:a", "aac",
           "-profile:a", "aac_low", "-b:a", "144k", "-map_metadata", "-1",
           "-movie_timescale", 48000, "-movflags", "+faststart", target)


def idle_cue(source, target, start, duration, filters, attack, release, peak, scratch):
    # Keep the natural envelope. Short half-cosine fades protect the in/out cuts.
    shaping = (
        f"atrim=start={start}:duration={duration},asetpts=PTS-STARTPTS,{filters},"
        f"afade=t=in:st=0:d={attack}:curve=hsin,"
        f"afade=t=out:st={duration-release:.4f}:d={release}:curve=hsin"
    )
    ffmpeg("-i", HERE / "recordings" / source, "-af", shaping, "-ar", 32000,
           "-ac", 1, "-c:a", "pcm_f32le", scratch)
    _, true_peak = levels(scratch)
    ffmpeg("-i", scratch, "-af", f"volume={peak - true_peak:.3f}dB", "-map_metadata", "-1",
           "-c:a", "pcm_s16le", target)


def render(idles_only):
    ASSETS.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory() as work:
        scratch = Path(work) / "processed.wav"
        if not idles_only:
            for name, filename in SONGS.items():
                master_song(REPO / "stock music" / filename, ASSETS / (name + ".m4a"), scratch)
        idle_cue("cat_softmew.wav", ASSETS / "idle-meow.wav", .32, .91,
                 "highpass=f=75,treble=f=4200:g=-1.5,"
                 "acompressor=threshold=0.20:ratio=2:attack=4:release=90",
                 .012, .075, -6.0, scratch)
        idle_cue("cat_purrsleepy_loop.wav", ASSETS / "idle-purr.wav", .47, 2.20,
                 "highpass=f=57,equalizer=f=238:t=o:w=1.8:g=5.5,"
                 "equalizer=f=620:t=o:w=1.5:g=2.8,lowpass=f=5200",
                 .070, .19, -6.0, scratch)
        idle_cue("cat_mewpurr.wav", ASSETS / "idle-chirp.wav", .247, .49,
                 "highpass=f=90,treble=f=4200:g=-1.2",
                 .012, .065, -6.0, scratch)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--idles-only", action="store_true")
    render(parser.parse_args().idles_only)
