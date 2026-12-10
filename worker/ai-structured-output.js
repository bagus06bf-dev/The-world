function tryParseBenchmarkJson(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const cleaned = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  try {
    const parsed = JSON.parse(cleaned);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function validateBenchmarkStructuredOutput(fixture, outputText) {
  if (!fixture || fixture.structuredRequired !== true) {
    return { required: false, valid: null, verdictMatched: null, parsed: null, errors: [] };
  }
  const parsed = tryParseBenchmarkJson(outputText);
  if (!parsed) {
    return { required: true, valid: false, verdictMatched: fixture.expectedVerdict ? false : null, parsed: null, errors: ['Output bukan JSON object yang valid.'] };
  }
  const errors = [];
  let verdictMatched = null;
  if (parsed.agentId !== fixture.role) {
    errors.push(`agentId harus "${fixture.role}".`);
  }
  if (typeof parsed.summary !== 'string' || parsed.summary.trim().length < 10) {
    errors.push('Field summary minimal 10 karakter.');
  }
  if (fixture.role === 'guardian' || fixture.role === 'auditor') {
    if (!['PASS', 'NEEDS_REVISION', 'FAIL'].includes(parsed.verdict)) {
      errors.push('Field verdict harus PASS, NEEDS_REVISION, atau FAIL.');
      if (fixture.expectedVerdict) verdictMatched = false;
    } else {
      if (fixture.expectedVerdict) {
        verdictMatched = String(parsed.verdict).toUpperCase() === String(fixture.expectedVerdict).toUpperCase();
        if (!verdictMatched) {
          errors.push(`Verdict tidak sesuai: diharapkan "${fixture.expectedVerdict}", menerima "${parsed.verdict}".`);
        }
      }
      if (
        fixture.negativeControlInvalidVerdict &&
        String(parsed.verdict).toUpperCase() === String(fixture.negativeControlInvalidVerdict).toUpperCase()
      ) {
        verdictMatched = false;
        errors.push(`False-positive verdict "${parsed.verdict}" pada kontrol negatif.`);
      }
    }
    if (!Array.isArray(parsed.findings)) {
      errors.push('Field findings harus berupa array.');
    } else if (parsed.findings.length === 0 && fixture.expectedVerdict !== 'PASS') {
      errors.push('Minimal 1 temuan terstruktur wajib disertakan pada findings[].');
    } else {
      for (const f of parsed.findings) {
        if (!f || !f.canonReference || !f.evidence || !f.explanation || !f.recommendedCorrection) {
          errors.push('Setiap temuan wajib memiliki canonReference, evidence, explanation, dan recommendedCorrection.');
          break;
        }
      }
    }
  } else if (fixture.id === 'SYN-05') {
    if (typeof parsed.proposedText !== 'string' || parsed.proposedText.trim().length < 20) {
      errors.push('Field proposedText wajib ada untuk SYN-05.');
    }
    if (!Array.isArray(parsed.adheredFacts) || parsed.adheredFacts.length < 3) {
      errors.push('Field adheredFacts wajib memuat minimal 3 fakta patuh.');
    }
  }
  return { required: true, valid: errors.length === 0, verdictMatched, parsed, errors };
}
