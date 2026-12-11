#!/usr/bin/env python3
"""Fetch official lyrics from LRCLIB (free, no API key).

Usage:
  fetch_lyrics.py --artist "Denny Caknan" --track "Negoro Angin" --out assets/official_lyrics.txt
Prints the matched track (id, duration, synced or plain) so the caller can
verify the track is the right recording before using the lyrics.
"""
import argparse, json, sys, urllib.parse, urllib.request

API = "https://lrclib.net/api"

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "neon-lyric-video/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--artist", required=True)
    ap.add_argument("--track", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--duration", type=int, default=0, help="expected duration in seconds, if known")
    a = ap.parse_args()

    q = urllib.parse.urlencode({"artist_name": a.artist, "track_name": a.track})
    track = None
    try:
        track = get(f"{API}/get?{q}")
    except Exception:
        track = None
    if not track or not (track.get("syncedLyrics") or track.get("plainLyrics")):
        q2 = urllib.parse.urlencode({"track_name": a.track, "artist_name": a.artist})
        results = get(f"{API}/search?{q2}")
        if not results:
            print("ERROR: no LRCLIB match. Do not invent lyrics. Report the blocker.", file=sys.stderr)
            sys.exit(2)
        if a.duration:
            results.sort(key=lambda t: abs((t.get("duration") or 0) - a.duration))
        track = results[0]

    lyrics = track.get("plainLyrics") or ""
    if not lyrics.strip():
        print("ERROR: matched track has no plain lyrics.", file=sys.stderr)
        sys.exit(2)
    with open(a.out, "w", encoding="utf-8") as f:
        f.write(lyrics.strip() + "\n")
    print(json.dumps({
        "id": track.get("id"),
        "trackName": track.get("trackName"),
        "artistName": track.get("artistName"),
        "duration": track.get("duration"),
        "hasSynced": bool(track.get("syncedLyrics")),
        "savedTo": a.out,
    }, ensure_ascii=False))

if __name__ == "__main__":
    main()
