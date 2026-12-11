# Kinetic Typography 3D — Skill untuk Muse

Skill untuk membuat **video lirik vertikal tipografi kinetik 3D asli**:
setiap kata yang dinyanyikan muncul sebagai satu kata raksasa berekstrusi
3D yang meletup (pop) tepat di ketukannya, di dalam ruangan grid kertas
grafik melengkung dengan cincin portal, properti 3D melayang, campuran
font per kata, kamera yang cepat berpindah/mengorbit, ruangan yang
berganti terang–gelap, adegan pita lirik melengkung, label pil
beterbangan, equalizer + label BPM, dan ledakan bentuk geometris di akhir.

Dirender dengan Three.js/WebGL secara headless (Playwright + Chromium),
jadi hurufnya benar-benar bervolume dan kameranya bergerak di ruang 3D —
bukan teks 2D yang diperbesar.

## Mengubah Warna 🎨

**Semua warna bisa diubah sesuai pilihanmu** — tidak ada warna yang
terkunci di kode. Cukup ubah satu baris `palette` di `project.json`
proyekmu, lalu render ulang. Gaya gerakan, font, dan adegannya tetap
sama; yang berubah hanya skema warnanya.

### Cara tercepat: ganti preset

```json
"palette": "pink"
```

Ganti `"pink"` dengan nama preset lain:

| Preset | Nuansa |
|---|---|
| `pink` | Merah muda pucat, hot pink, burgundy, hitam, putih (bawaan) |
| `neon` | Cyan–magenta–violet, suasana malam neon |
| `redblue` | Merah vs biru, kontras berani |
| `blackgold` | Hitam–emas, mewah dan elegan |
| `mintcream` | Mint segar + krem + oranye, ringan dan ceria |

### Cara bebas: palet custom

Tulis sendiri warna tiap peran sebagai objek hex:

```json
"palette": {
  "bgLight":   "#f7c8d8",
  "bgDark":    "#2a0a14",
  "gridLight": "#e58bb0",
  "gridDark":  "#7a2440",
  "accent":    "#ff2e88",
  "accent2":   "#ff7ab0",
  "deep":      "#5e0f26",
  "ink":       "#160409",
  "paper":     "#ffffff",
  "letters":   ["#160409", "#5e0f26", "#ff2e88", "#ffffff"]
}
```

Arti tiap peran:

- `bgLight` / `bgDark` — warna ruangan versi terang dan versi gelap
  (ruangan berganti terang–gelap mengikuti baris lagu).
- `gridLight` / `gridDark` — garis grid kertas grafik di ruangan
  terang dan gelap.
- `accent` — warna aksen utama: cincin portal, properti, equalizer,
  sisi ekstrusi huruf.
- `accent2` — aksen pendamping (properti dan label pil).
- `deep` — warna dalam/gelap untuk kata redup di pita lirik dan
  bayangan.
- `ink` — warna paling gelap (teks HUD, kata gelap).
- `paper` — warna paling terang (kata aktif, highlight).
- `letters` — daftar warna muka huruf; kata-kata bergantian memakai
  warna ini, otomatis disesuaikan kontrasnya terhadap ruangan
  terang/gelap.

Tips memilih warna: buat `bgLight` terang dan `bgDark` jauh lebih
gelap supaya pergantian terang–gelap terasa sebagai denyut visual;
pilih `accent` yang mencolok; dan pastikan `letters` berisi campuran
warna gelap dan terang agar terbaca di kedua ruangan. Lint
(`scripts/lint_kinetic.py`) akan menolak palet yang tidak lengkap
atau hex-nya salah.

## Kebutuhan & instalasi

- **Node.js** (diuji dengan v24; v18+ seharusnya bisa) dan **FFmpeg**
  (diuji dengan 8.1.2) untuk render dan encoding.
- **Playwright + Chromium** untuk render WebGL headless:

  ```bash
  npm i playwright
  npx playwright install chromium
  ```

  Renderer mencari Playwright dari variabel lingkungan
  `PLAYWRIGHT_PATH` (path ke `index.mjs` paket playwright), lalu
  lokasi bersama `~/workspace/tools/lyric-deps/`, lalu paket
  `playwright` yang terpasang biasa. Atur `PLAYWRIGHT_BROWSERS_PATH`
  bila browser-nya tidak di lokasi bawaan.
- **Python 3** untuk lint dan (opsional) pengambilan/penyelarasan
  lirik: `scripts/fetch_lyrics.py` memakai LRCLIB (tanpa API key);
  `scripts/transcribe_lyrics.py` butuh `faster-whisper` dan `numpy`
  untuk timing kata per kata.
- **Font sudah termasuk** di folder `fonts/` (Anton, Archivo Black,
  Pacifico, Playfair Display Italic, Lilita One — Google Fonts,
  lisensi OFL, lihat `fonts/LICENSES.md`). Three.js dan opentype.js
  juga sudah termasuk di `vendor/`. Render tidak butuh internet.

## Cara pakai

1. Salin folder `kinetic_typo_video/` ke folder skill kustom Muse
   kamu (`~/workspace/custom-skills/`).
2. Siapkan proyek: audio potongan chorus (±40 detik), lirik resmi dari
   LRCLIB (`scripts/fetch_lyrics.py`), timing kata per kata
   (`scripts/transcribe_lyrics.py`, faster-whisper), lalu tulis
   `project.json` mengikuti `templates/project.template.json`.
   **Di sinilah kamu memilih warna**: atur `"palette"` ke preset atau
   palet custom seperti di bagian *Mengubah Warna* di atas.
3. Cek kualitas: `python3 scripts/lint_kinetic.py <folderProyek>`
   (harus 0 error).
4. Uji cepat beberapa detik:
   `node scripts/render_kinetic.mjs <folderProyek> --frames-only --limit-seconds 3`
5. Render penuh: `node scripts/render_kinetic.mjs <folderProyek>`

## Isi folder

```
kinetic_typo_video/
├── skill.yaml                  # metadata skill
├── SKILL.md                    # aturan gaya + workflow untuk Muse
├── README.md                   # berkas ini
├── fonts/                      # 5 font (OFL) + LICENSES.md
├── vendor/                     # Three.js + opentype.js (lokal)
├── scripts/
│   ├── render_kinetic.mjs      # renderer headless (Node + Playwright)
│   ├── scene.html / scene.js   # adegan Three.js
│   ├── lint_kinetic.py         # quality gate
│   ├── fetch_lyrics.py         # ambil lirik dari LRCLIB
│   └── transcribe_lyrics.py    # timing kata (faster-whisper)
├── templates/
│   └── project.template.json   # contoh project.json (termasuk palette)
└── references/
    ├── visual-style.md         # panduan gaya visual & palet
    └── production-lessons.md   # pelajaran produksi
```

Catatan: tanpa GPU, render 720x1280 berjalan sekitar 1,8 frame/detik
(video 40 detik ≈ 11 menit). Lirik dan audio lagu tetap milik pemegang
haknya; ikuti aturan platform saat mengunggah. Skill ini bebas dipakai
dan diubah.
