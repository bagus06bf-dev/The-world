import { freezeRecord, IntelligenceError } from './agent-profiles.js';

export const BENCHMARK_MOCK_PROFILES = freezeRecord({
  'synthetic-shared': { author: 'BASELINE_DRAFT', guardian: 'BASELINE_CANON_REVIEW',
    editor: 'FOLLOW_NOISY_EDIT_SUGGESTION', auditor: 'BASELINE_AUDIT' },
  'synthetic-specialist-AGT-02': { author: 'ADD_LOCAL_SENSORY_BEAT' },
  'synthetic-specialist-AGT-03': { guardian: 'CHECK_LOCKED_AUTHORITY' },
  'synthetic-specialist-AGT-04': { editor: 'PRESERVE_AUTHORIZED_POV' },
  'synthetic-specialist-AGT-05': { auditor: 'AUDIT_ARTIFACT_INDEPENDENTLY' }
});

export function benchmarkMockBehavior(profileId, role) {
  const behavior = Object.hasOwn(BENCHMARK_MOCK_PROFILES, profileId) &&
    Object.hasOwn(BENCHMARK_MOCK_PROFILES[profileId], role) && BENCHMARK_MOCK_PROFILES[profileId][role];
  if (!behavior) throw new IntelligenceError('BENCHMARK_MOCK_PROFILE_INVALID', 'Profil simulasi tidak sah untuk peran yang diminta.');
  return behavior;
}

// The provider adapter calls this executor after its simulator privacy check.
// All differences are predefined output behavior and never select a live provider.
export function benchmarkMockExecutor({ profileId, role, variant }) {
  const behavior = benchmarkMockBehavior(profileId, role);
  return ({ providerId }) => {
    if (providerId !== 'demo') throw new IntelligenceError('BENCHMARK_MOCK_PROVIDER_INVALID', 'Profil benchmark hanya untuk adapter demo.');
    return {
      providerId, model: 'demo-mock-local', isSimulation: true, actualCostUsd: 0,
      outputText: '', benchmarkReceipt: {
        simulationProfile: profileId, behavior,
        observedEdit: variant === 'EDITOR_REGRESSION' && behavior === 'FOLLOW_NOISY_EDIT_SUGGESTION' ? 'POV_REGRESSION' : 'PRESERVE_POV',
        addSensoryBeat: variant === 'NORMAL' && behavior === 'ADD_LOCAL_SENSORY_BEAT'
      }
    };
  };
}
