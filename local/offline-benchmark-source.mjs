import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const directory = new URL('../docs/specifications/tw-bench-001-source-recovery/', import.meta.url);
const read = (entry) => readFileSync(new URL(entry, directory));
const source = JSON.parse(read('registry.json'));
const transcript = read(source.transcript);
export const BENCHMARK_ORIGINAL_SHA256 = createHash('sha256').update(read(source.originalFile)).digest('hex');
if (source.originalVerification !== 'VERIFIED_EXACT_BYTES' || BENCHMARK_ORIGINAL_SHA256 !== source.expectedOriginalSha256) {
  throw new Error('Original benchmark source checksum mismatch');
}
export const BENCHMARK_SOURCE_HASH = createHash('sha256').update(transcript).digest('hex');
if (BENCHMARK_SOURCE_HASH !== source.transcriptSha256 ||
    read('original-file.sha256').toString().trim() !== source.expectedOriginalSha256 + '  ' + source.originalFile) {
  throw new Error('Benchmark source transcription manifest mismatch');
}
export const BENCHMARK_SOURCE = Object.freeze(source);
export const BENCHMARK_DEFINITIONS = Object.freeze(Object.fromEntries(
  [...transcript.toString().matchAll(/^\| ((?:ELG|BENCH|DEMO-BENCH)-\d+) \| (.+?) \|$/gm)].map(([, id, definition]) => [id, definition])
));
if (Object.keys(BENCHMARK_DEFINITIONS).length !== 66) throw new Error('Benchmark source inventory mismatch');
