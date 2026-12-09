# TW-BENCH-ELG-001 — Matriks sebelum dan sesudah

**Q1 0/11.** Semua baris berstatus `METADATA_UNVERIFIED` dan tetap Q0. P = PASS, F = FAIL, ? = UNKNOWN. Setiap sel menampilkan sebelum → sesudah. [Bukti rinci per gate dan receipt GET](screening-snapshot.json)

Perubahan ELG-03/04 dari P ke ? memperluas penilaian dari tier endpoint publik ke privasi efektif akun dan key. Tier publik ketat tetap terkonfirmasi pada 11/11 endpoint.

| Model | Tag persis | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 |
| --- | --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `openai/gpt-5.6-luna` | `azure` | P → P | P → P | P → ? | P → ? | P → P | P → P | P → P | P → P | P → P | P → P | ? → ? | ? → ? | P → P | ? → ? |
| `deepseek/deepseek-v3.2` | `venice` | P → P | P → P | P → ? | P → ? | P → P | P → P | ? → ? | P → P | P → P | P → P | ? → ? | ? → ? | P → P | ? → ? |
| `deepseek/deepseek-v4.1-flash-1017` | `cloudflare` | P → P | P → P | P → ? | P → ? | P → P | P → P | ? → ? | P → P | P → P | P → P | ? → ? | ? → ? | P → P | ? → ? |
| `deepseek/deepseek-v4.1-flash-1017` | `river` | P → P | P → P | P → ? | P → ? | P → P | P → P | ? → ? | P → P | P → P | P → P | ? → ? | ? → ? | P → P | ? → ? |
| `deepseek/deepseek-v4.1-flash-1017` | `primeintellect` | P → P | P → P | P → ? | P → ? | P → P | P → P | ? → ? | P → P | P → P | P → P | ? → ? | ? → ? | P → P | ? → ? |
| `deepseek/deepseek-v4.1-flash-1017` | `digitalocean` | P → P | P → P | P → ? | P → ? | P → P | P → P | ? → ? | P → P | P → P | P → P | ? → ? | ? → ? | P → P | ? → ? |
| `deepseek/deepseek-v4.1-flash-1017` | `ionstream` | P → P | P → P | P → ? | P → ? | P → P | P → P | ? → ? | P → P | P → P | P → P | ? → ? | ? → ? | P → P | ? → ? |
| `deepseek/deepseek-v4.1-flash-1017` | `primalabs` | P → P | P → P | P → ? | P → ? | P → P | P → P | ? → ? | P → P | P → P | P → P | ? → ? | ? → ? | P → P | ? → ? |
| `deepseek/deepseek-v4.1-flash-1017` | `modal` | P → P | P → P | P → ? | P → ? | P → P | P → P | ? → ? | P → P | P → P | P → P | ? → ? | ? → ? | P → P | ? → ? |
| `deepseek/deepseek-v4.1-flash-1017` | `near-ai` | P → P | P → P | P → ? | P → ? | P → P | P → P | ? → ? | P → P | P → P | P → P | ? → ? | ? → ? | P → P | ? → ? |
| `deepseek/deepseek-v4.1-flash-1017` | `reka` | P → P | P → P | P → ? | P → ? | P → P | P → P | ? → ? | P → P | P → P | P → P | ? → ? | ? → ? | P → P | ? → ? |

## Definisi gate

| Gate | Definisi |
| --- | --- |
| ELG-01 | Exact model and version identification. |
| ELG-02 | Exact provider endpoint identification. |
| ELG-03 | Strict ZDR compliance. |
| ELG-04 | No prohibited safety retention. |
| ELG-05 | Verified and fresh privacy metadata. |
| ELG-06 | Verified input and output pricing. |
| ELG-07 | Sufficient context capacity. |
| ELG-08 | Sufficient output capacity. |
| ELG-09 | Required structured output support. |
| ELG-10 | Endpoint operational availability. |
| ELG-11 | Experiment budget compatibility. |
| ELG-12 | Central Security Gateway compatibility. |
| ELG-13 | Synthetic-only benchmark data. |
| ELG-14 | Usage and cost accounting capability. |
