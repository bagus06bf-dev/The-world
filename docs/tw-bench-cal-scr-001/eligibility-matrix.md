# TW-BENCH-SCR-001 — Eligibility per endpoint

Status ini berlaku untuk screening Stage 0 berdasarkan evidence publik. Seluruh baris tetap Q0. Waktu UTC serta SHA-256 respons berada di snapshot. [Snapshot](screening-snapshot.json) · [Respons API asli](public-openrouter-api-responses.zip)

P = PASS, F = FAIL, ? = UNKNOWN. PASS pada ELG-03/04/05/10 berlaku untuk klasifikasi atau sinyal endpoint publik. Gate akun, jalur gateway dan settlement aktual tetap berlaku. ELG-07 dan ELG-08 dinilai untuk envelope smoke. Profil tahap lain serta alasan per gate tersedia di snapshot.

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

## OpenAI · `openai/gpt-5.6-luna`

Revisi katalog `openai/gpt-5.6-luna-20260709` · INITIAL_PINNED_ID · `METADATA_UNVERIFIED`.

| Endpoint tag | Tier privasi publik | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | Estimasi smoke USD | Status |
| --- | --- | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | ---: | --- |
| `openai/flex` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | P | P | P | P | ? | F | P | ? | 0.006637 | INELIGIBLE |
| `amazon-bedrock/global` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | P | P | P | P | ? | F | P | ? | 0.013274 | INELIGIBLE |
| `azure` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | P | P | P | P | ? | ? | P | ? | 0.013274 | METADATA_UNVERIFIED |
| `openai` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | P | P | P | P | ? | F | P | ? | 0.013274 | INELIGIBLE |
| `openai/fast` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | P | P | P | P | ? | F | P | ? | 0.026547 | INELIGIBLE |

## Anthropic · `anthropic/claude-haiku-4.5`

Revisi katalog `anthropic/claude-4.5-haiku-20251001` · INITIAL_PINNED_ID · `INELIGIBLE`.

| Endpoint tag | Tier privasi publik | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | Estimasi smoke USD | Status |
| --- | --- | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | ---: | --- |
| `azure/global` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | ? | F | P | ? | 0.042870 | INELIGIBLE |
| `amazon-bedrock/global` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.042870 | INELIGIBLE |
| `google-vertex/global` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | F | P | ? | F | P | ? | 0.042870 | INELIGIBLE |
| `anthropic` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | ? | ? | P | ? | 0.042870 | INELIGIBLE |

## Google · `google/gemini-3.5-flash-lite`

Revisi katalog `google/gemini-3.5-flash-lite-20260721` · INITIAL_PINNED_ID · `INELIGIBLE`.

| Endpoint tag | Tier privasi publik | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | Estimasi smoke USD | Status |
| --- | --- | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | ---: | --- |
| `google-vertex/global/flex` | SAFETY_RETENTION | P | P | F | F | P | P | ? | P | P | P | ? | F | P | ? | 0.004018 | INELIGIBLE |
| `google-ai-studio/flex` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | ? | F | P | ? | 0.004018 | INELIGIBLE |
| `google-ai-studio` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | ? | F | P | ? | 0.008035 | INELIGIBLE |
| `google-vertex/global` | SAFETY_RETENTION | P | P | F | F | P | P | ? | P | P | P | ? | F | P | ? | 0.008035 | INELIGIBLE |
| `google-vertex/global/priority` | SAFETY_RETENTION | P | P | F | F | P | P | ? | P | P | P | ? | F | P | ? | 0.014463 | INELIGIBLE |
| `google-ai-studio/priority` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | ? | F | P | ? | 0.014463 | INELIGIBLE |

## DeepSeek · `deepseek/deepseek-v3.2`

Revisi katalog `deepseek/deepseek-v3.2-20251201` · INITIAL_PINNED_ID · `METADATA_UNVERIFIED`.

| Endpoint tag | Tier privasi publik | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | Estimasi smoke USD | Status |
| --- | --- | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | ---: | --- |
| `siliconflow/fp8` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | ? | F | P | ? | 0.004208 | INELIGIBLE |
| `venice` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | ? | P | ? | 0.003643 | METADATA_UNVERIFIED |
| `deepinfra/fp4` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.003643 | INELIGIBLE |
| `baidu/fp8` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | ? | F | P | ? | 0.003938 | INELIGIBLE |
| `featherless/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | F | ? | F | P | ? | 0.012999 | INELIGIBLE |

## Alibaba/Qwen · `qwen/qwen3-32b`

Revisi katalog `qwen/qwen3-32b-04-28` · INITIAL_PINNED_ID · `INELIGIBLE`.

| Endpoint tag | Tier privasi publik | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | Estimasi smoke USD | Status |
| --- | --- | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | ---: | --- |
| `deepinfra/fp8/flex` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | ? | ? | F | P | ? | 0.001076 | INELIGIBLE |
| `deepinfra/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | F | ? | F | P | ? | 0.001345 | INELIGIBLE |
| `deepinfra/fp8/priority` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | F | ? | F | P | ? | 0.002018 | INELIGIBLE |
| `tenstorrent/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | F | P | ? | F | P | ? | 0.002230 | INELIGIBLE |
| `siliconflow/fp8` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | ? | F | P | ? | 0.002464 | INELIGIBLE |

## Mistral · `mistralai/mistral-small-2603`

Revisi katalog `mistralai/mistral-small-2603` · INITIAL_PINNED_ID · `INELIGIBLE`.

| Endpoint tag | Tier privasi publik | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | Estimasi smoke USD | Status |
| --- | --- | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | ---: | --- |
| `mistral/zdr` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.002625 | INELIGIBLE |
| `mistral/eu` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.002887 | INELIGIBLE |
| `mistral/us` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.002887 | INELIGIBLE |

## xAI · `x-ai/grok-4.5`

Revisi katalog `x-ai/grok-4.5-20260708` · INITIAL_PINNED_ID · `INELIGIBLE`.

| Endpoint tag | Tier privasi publik | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | Estimasi smoke USD | Status |
| --- | --- | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | ---: | --- |
| `xai/zdr` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | F | F | P | ? | 0.064488 | INELIGIBLE |
| `xai` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | F | F | P | ? | 0.064488 | INELIGIBLE |
| `xai/zdr/priority` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | ? | F | F | P | ? | 0.128976 | INELIGIBLE |
| `xai/priority` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | ? | F | F | P | ? | 0.128976 | INELIGIBLE |

## Meta/Llama · `meta-llama/llama-3.3-70b-instruct`

Revisi katalog `meta-llama/llama-3.3-70b-instruct` · INITIAL_PINNED_ID · `INELIGIBLE`.

| Endpoint tag | Tier privasi publik | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | Estimasi smoke USD | Status |
| --- | --- | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | ---: | --- |
| `deepinfra/turbo` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | F | ? | F | P | ? | 0.001640 | INELIGIBLE |
| `akashml/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.003115 | INELIGIBLE |
| `parasail/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.003327 | INELIGIBLE |
| `cloudflare/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | F | P | ? | F | P | ? | 0.006612 | INELIGIBLE |
| `groq` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | F | P | ? | ? | P | ? | 0.008166 | INELIGIBLE |
| `coreweave/fp16` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.009496 | INELIGIBLE |
| `amazon-bedrock/us-east-1` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | F | P | ? | F | P | ? | 0.009630 | INELIGIBLE |

## Anthropic · `anthropic/claude-haiku-5.5`

Revisi katalog `anthropic/claude-haiku-5.5-20261007` · VERIFIED_CATALOG_ALTERNATIVE · `INELIGIBLE`.

| Endpoint tag | Tier privasi publik | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | Estimasi smoke USD | Status |
| --- | --- | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | ---: | --- |
| `google-vertex/global` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.021435 | INELIGIBLE |
| `claude-on-aws` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | F | P | ? | ? | P | ? | 0.021435 | INELIGIBLE |
| `azure/global` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | ? | F | P | ? | 0.021435 | INELIGIBLE |
| `anthropic` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | ? | ? | P | ? | 0.021435 | INELIGIBLE |
| `amazon-bedrock` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | F | P | ? | ? | P | ? | 0.021435 | INELIGIBLE |

## DeepSeek · `deepseek/deepseek-v4.1-flash-1017`

Revisi katalog `deepseek/deepseek-v4.1-flash-20261017` · VERIFIED_CATALOG_ALTERNATIVE · `METADATA_UNVERIFIED`.

| Endpoint tag | Tier privasi publik | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | Estimasi smoke USD | Status |
| --- | --- | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | ---: | --- |
| `wafer/us` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.001119 | INELIGIBLE |
| `sail-research/fp4/us` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.000618 | INELIGIBLE |
| `sail-research/fp4` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.000618 | INELIGIBLE |
| `particle-ai/us/flex` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.001511 | INELIGIBLE |
| `ambient/fp4` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | ? | F | P | ? | 0.000884 | INELIGIBLE |
| `open-inference/fp4` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.001401 | INELIGIBLE |
| `pearl-research/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.001013 | INELIGIBLE |
| `particle-ai/us` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.001837 | INELIGIBLE |
| `tenstorrent/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | F | P | ? | F | P | ? | 0.001061 | INELIGIBLE |
| `morph/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.001423 | INELIGIBLE |
| `wafer/mxfp4` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.001479 | INELIGIBLE |
| `pareto-inference/fp8` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | ? | F | P | ? | 0.002625 | INELIGIBLE |
| `cloudflare` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | ? | P | ? | 0.001313 | METADATA_UNVERIFIED |
| `deepinfra/fp8/flex` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.002580 | INELIGIBLE |
| `inference-net/us` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.001876 | INELIGIBLE |
| `inference-net/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.001876 | INELIGIBLE |
| `streamlake/fp8` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | ? | F | P | ? | 0.005249 | INELIGIBLE |
| `alibaba` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | F | P | ? | ? | P | ? | 0.003150 | INELIGIBLE |
| `deepinfra/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.003225 | INELIGIBLE |
| `inceptron/fp4` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.001887 | INELIGIBLE |
| `modelrun/fp4` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.001887 | INELIGIBLE |
| `cohere/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.001930 | INELIGIBLE |
| `river` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | ? | P | ? | 0.002100 | METADATA_UNVERIFIED |
| `relace/fp4` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.002127 | INELIGIBLE |
| `baidu/fp8` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | ? | F | P | ? | 0.004913 | INELIGIBLE |
| `fireworks/flex` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.002625 | INELIGIBLE |
| `doubleword/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.002625 | INELIGIBLE |
| `fireworks/spot` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.002625 | INELIGIBLE |
| `siliconflow/fp8` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | ? | F | P | ? | 0.002625 | INELIGIBLE |
| `deepseek` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | F | P | ? | ? | P | ? | 0.005249 | INELIGIBLE |
| `makora/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.002900 | INELIGIBLE |
| `novita/fp8` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | ? | P | P | P | ? | F | P | ? | 0.005249 | INELIGIBLE |
| `crusoe/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.005129 | INELIGIBLE |
| `primeintellect` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | ? | P | ? | 0.003290 | METADATA_UNVERIFIED |
| `nebius/fp4` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.005249 | INELIGIBLE |
| `digitalocean` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | ? | P | ? | 0.003412 | METADATA_UNVERIFIED |
| `ionstream` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | ? | P | ? | 0.003372 | METADATA_UNVERIFIED |
| `featherless/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | F | P | ? | F | P | ? | 0.003937 | INELIGIBLE |
| `primalabs` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | ? | P | ? | 0.004200 | METADATA_UNVERIFIED |
| `modal` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | ? | P | ? | 0.004374 | METADATA_UNVERIFIED |
| `krea/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.005074 | INELIGIBLE |
| `relace/fast` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.004837 | INELIGIBLE |
| `google-vertex/global` | SAFETY_RETENTION | P | P | F | F | P | P | ? | P | P | P | ? | F | P | ? | 0.005249 | INELIGIBLE |
| `coreweave/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.005249 | INELIGIBLE |
| `near-ai` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | ? | P | ? | 0.005249 | METADATA_UNVERIFIED |
| `venice/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.005249 | INELIGIBLE |
| `mistral/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.005249 | INELIGIBLE |
| `reka` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | ? | P | ? | 0.005249 | METADATA_UNVERIFIED |
| `together` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.005249 | INELIGIBLE |
| `fireworks` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.005249 | INELIGIBLE |
| `baseten` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | F | P | ? | F | P | ? | 0.005249 | INELIGIBLE |
| `parasail/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.005249 | INELIGIBLE |
| `together/us` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.006561 | INELIGIBLE |
| `fireworks/us` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.007874 | INELIGIBLE |
| `together/fast` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.010498 | INELIGIBLE |
| `morph/fast` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.010498 | INELIGIBLE |
| `baseten/fast` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | F | P | ? | F | P | ? | 0.010498 | INELIGIBLE |
| `venice/ultrafast` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | P | ? | F | P | ? | 0.026244 | INELIGIBLE |

## Alibaba/Qwen · `qwen/qwen3.8-flash`

Revisi katalog `qwen/qwen3.8-flash-20260826` · VERIFIED_CATALOG_ALTERNATIVE · `INELIGIBLE`.

| Endpoint tag | Tier privasi publik | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 | 10 | 11 | 12 | 13 | 14 | Estimasi smoke USD | Status |
| --- | --- | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | :--: | ---: | --- |
| `alibaba/us-east-1` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | P | P | P | P | ? | F | P | ? | 0.002446 | INELIGIBLE |
| `alibaba` | NOT_LISTED_PUBLIC | P | P | F | ? | ? | P | P | P | P | P | ? | F | P | ? | 0.004846 | INELIGIBLE |
| `featherless/fp8` | STRICT_ZDR_PUBLISHED | P | P | P | P | P | P | ? | P | P | F | ? | F | P | ? | 0.002487 | INELIGIBLE |
