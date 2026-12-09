# TW-BENCH-CAL-SCR-001 — Integrasi kalibrasi dan screening metadata

| Identitas | Nilai |
| --- | --- |
| Repositori privat | `bagus06bf-dev/the-world-studio-dev` |
| Branch | `feature/tw-bench-impl-001-benchmark-ready` |
| Baseline | `v1.36-benchmark-ready` · `7ff751a1403721049c9cf2806e8d2402e4eda484` |
| Checkpoint lokal | `checkpoint-tw-bench-cal-scr-001` |
| Screening | `METADATA_UNVERIFIED` untuk kelayakan dispatch · 0 Q1 |
| Inference eksternal | **0 panggilan, USD 0** |

## Kalibrasi sastra

ZIP cocok dengan SHA-256 yang disahkan melalui corrigendum. CRC, ketujuh checksum internal, enam berkas JSON, dan checksum guide lulus verifikasi. Arsip mempertahankan byte ZIP, delapan member, serta kedua order. Pemeriksaan byte menunjukkan bahwa perubahan order aktif terbatas pada nilai checksum ZIP. [Registry sumber](../specifications/literary-calibration-v1.0/registry.json)

**Literary Calibration Guide v1.0 dan 44 entri LCR** terdaftar sebagai referensi tambahan resmi melalui receipt persetujuan Project Owner di percakapan. Receipt mengikat persetujuan ke SHA-256 guide asli. Judul dan teks kandidat dipertahankan sesuai arsip. LCR memberi konteks penilaian sastra. Canon, prompt, rubric weights, dan hard gate tetap mengacu pada baseline. [Receipt persetujuan](../specifications/literary-calibration-v1.0/owner-approval.json)

Enam review dan sebelas sampel terdaftar sebagai `CONVERSATION_DIAGNOSTIC`. CAL-01 mengacu pada segmen sintetis deterministik. Hash artefak, snapshot, hash segmen, teks, dan jumlah kata cocok dengan sumber aktif. CAL-02 hingga CAL-06 memakai adaptasi yang ditulis di percakapan. Pada CAL-06, reviewer memberi A gate **PASS** dan B gate **FAIL**. Empat kutipan referensi disediakan pemilik dengan kepengarangan yang belum diverifikasi. Pemeriksaan isi arsip tidak menemukan selisih pada checksum teks, hitungan kata yang tercantum, atau mean diagnostik yang tercatat. [Arsip dan provenance review](../specifications/literary-calibration-v1.0/registry.json)

| Status | Hasil |
| --- | --- |
| Kalibrasi awal | `INITIAL_HUMAN_CALIBRATION_CLOSED_DIAGNOSTIC` |
| Referensi | `LITERARY_CALIBRATION_GUIDE_OWNER_APPROVED` |
| Review native | `NATIVE_REVIEW_BINDING_PENDING`. Arsip saja. |
| Validasi statistik | `STATISTICAL_CALIBRATION_NOT_YET_VALIDATED` |
| Kualifikasi model | `MODEL_QUALIFICATION_NOT_YET_VALIDATED` |

Ground truth **DS-03-case-12** dan **DS-03-case-13** sudah dilihat saat pemilihan CAL-05. Keduanya dikecualikan dari bukti blind independen bagi evaluator yang terpapar. Audit atas arsip dan order ini tidak menemukan ID held-out lain yang tercatat terpapar. Cakupan audit terbatas pada bahan yang diserahkan. Dataset tetap 132 fixture dengan split **40/39/53**. [Catatan eksposur](../specifications/literary-calibration-v1.0/registry.json)

## OpenRouter Stage 0

**65 HTTPS GET** ke OpenRouter dan halaman kebijakan resmi menghasilkan snapshot timestamp UTC, status HTTP, cache age jika tersedia, dan SHA-256 respons. Katalog model dan daftar ZDR diambil dalam window yang sama. Pengumuman 22 November 2026 mengonfirmasi penghapusan 125 endpoint dari kelayakan ZDR. Pencocokan memakai `model_id`, `tag`, `name`, dan `provider_name` persis. Sumber endpoint dan pricing dipisahkan dari tarif katalog model. [Snapshot metadata](screening-snapshot.json) · [Respons API asli](public-openrouter-api-responses.zip) · [Pengumuman OpenRouter](https://openrouter.ai/blog/announcements/data-processing-incidents-on-inference-providers/)

| Cakupan | Hasil |
| --- | --- |
| Keluarga / model / endpoint | **8 / 11 / 105**. Delapan model awal dan tiga alternatif versi. |
| Tier privasi publik | **74** endpoint memiliki baris ZDR persis dengan `safety_retention: false`. **4** endpoint tercatat Safety Retention. |
| Kelayakan Stage 0 | **94 INELIGIBLE** berdasarkan minimal satu gate gagal. **11 METADATA_UNVERIFIED** memiliki gate yang masih belum dipastikan tanpa kegagalan yang diketahui. |
| Kualifikasi | **0 Q1**. Semua tetap **Q0**. |

Dokumentasi OpenRouter memisahkan tier ZDR dan Safety Retention. `zdr: true` mengikuti pilihan akun dan guardrail sehingga belum menjamin Safety Retention dikecualikan. OpenRouter juga mendokumentasikan screening CSAM dan pengecualian preservasi yang diwajibkan hukum. Keanggotaan katalog menjelaskan kebijakan endpoint yang dipublikasikan. Penerapan efektif untuk akun dan key proyek masih belum terverifikasi. [Kebijakan ZDR](https://openrouter.ai/docs/guides/features/zdr) · [Koleksi data](https://openrouter.ai/docs/guides/privacy/data-collection)

Pemeriksaan gateway lokal menghasilkan `zdr: true`, `data_collection: deny`, `require_parameters: true`, dan `allow_fallbacks: false` untuk config uji tersebut. Normalisasi mengubah tag seperti `mistral/zdr` dan `deepinfra/fp8/flex` menjadi provider dasar. Routing OpenRouter membedakan suffix region, variant, dan tier, sehingga tag itu belum bisa dipin secara persis melalui jalur baseline. Discovery smoke baseline juga mengambil tarif dari katalog model. Ikatan reservasi ke tarif endpoint terpilih belum dibuktikan. [Matriks ELG-01–14](eligibility-matrix.md) · [Routing OpenRouter](https://openrouter.ai/docs/guides/routing/provider-selection)

## Prasyarat smoke berikutnya

- **Endpoint untuk verifikasi lanjutan.** `openai/gpt-5.6-luna`, revisi katalog `openai/gpt-5.6-luna-20260709`, tag `azure`, memiliki tier ZDR publik eksplisit, batas prompt dan completion eksplisit, serta structured output. Estimasi konservatif envelope **SYN-03 satu panggilan** adalah **USD 0,013274**. `deepseek/deepseek-v3.2` / `venice` juga memiliki tier ZDR publik, dengan estimasi **USD 0,003643** dan batas prompt yang tidak dipublikasikan. Keduanya merupakan titik awal pemeriksaan teknis. [Matriks endpoint](eligibility-matrix.md)
- **Akun dan jalur.** Bukti akun dan key diperlukan untuk ZDR-only pada grup model yang sesuai, kedua pengaturan Safety Retention, akses endpoint, no logging, cache/preset, BYOK dan private endpoint. Jalur persis tanpa fallback dan plugin harus lulus pemeriksaan gateway. Seluruh gate ini tetap tertahan. [Guardrails](https://learn.openrouter.ai/courses/guardrails/control-model-access) · [Response caching](https://openrouter.ai/docs/guides/features/response-caching)
- **Biaya dan settlement.** Tarif publik dihitung konservatif dari maksimum tier yang tersedia, termasuk reasoning, cache, dan biaya tetap yang dipublikasikan. Ledger tersisa, credit balance, cap reasoning efektif, serta unit dan receipt biaya endpoint dengan key proyek masih belum terverifikasi. Pagu tetap lifetime **USD 5**, daily **USD 1**, workflow **USD 0,50**, dan smoke kumulatif **USD 0,05**. [Usage accounting](https://openrouter.ai/docs/cookbook/administration/usage-accounting)

Persetujuan smoke terpisah baru relevan setelah seluruh prasyarat lulus. Activation flags tetap false. Phase 5D dan produksi tetap diblokir.

## Verifikasi lokal

- **5/5** benchmark-targeted, termasuk dua pengujian Chromium reviewer, dan **15/15** regresi Security Gateway dengan upstream mock. Angka **268/268**, **40/40 BENCH**, dan **12/12 DEMO-BENCH** tetap hasil historis checkpoint baseline.
- **26** hash baseline cocok, termasuk canon, prompt resmi, rubrik, hard gate, gateway, konfigurasi flag dan sumber dataset. Checksum canon tetap `54911aea40aacc79fbf100d9b8ad86a0093895bd3b3e065e44b921e6df9c0092`. Ini memverifikasi identitas byte baseline. [Verifikasi](verification.json)
- **21** flag live pada tiga konfigurasi tetap false. Integrasi berupa penambahan arsip dan bukti di repositori lokal. [Daftar file dan checksum](SHA256SUMS)
