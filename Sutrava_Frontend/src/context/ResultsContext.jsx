import { createContext, useContext, useState, useCallback, useMemo } from 'react';

const ResultsContext = createContext(null);

/**
 * Shared state for NLP analysis results.
 * Populated by AI processing from Jira issues/comments.
 * Consumed by all Results sub-pages (Extracted, Classification, Clustering, Prioritization, Summary).
 */
export function ResultsProvider({ children }) {
  const [rawResponse, setRawResponse] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [source, setSource] = useState(null); // 'issues' | 'comments' | null

  // Store a new AI response
  const storeResults = useCallback((response, sourceType) => {
    try {
      // The backend returns the NLP JSON as a string, so parse if needed
      const parsed = typeof response === 'string' ? JSON.parse(response) : response;
      setRawResponse(parsed);
      setSource(sourceType);
      setError(null);
    } catch (err) {
      console.error('Failed to parse AI response:', err);
      setError('Failed to parse AI response');
    }
  }, []);

  const clearResults = useCallback(() => {
    setRawResponse(null);
    setSource(null);
    setError(null);
  }, []);

  // Derive flat list of all requirements from requirement_groups
  const allRequirements = useMemo(() => {
    if (!rawResponse?.requirement_groups) return [];
    const reqs = [];
    rawResponse.requirement_groups.forEach((group) => {
      (group.requirements || []).forEach((req) => {
        reqs.push({
          id: group.group_id,
          text: req.sentence,
          type: req.requirement_type === 'functional' ? 'Functional' :
                req.requirement_type === 'non-functional' ? 'Non-Functional' : 'Ambiguous',
          priority: group.priority === 'HIGH' ? 'High' :
                    group.priority === 'MEDIUM' ? 'Medium' :
                    group.priority === 'LOW' ? 'Low' :
                    group.priority === 'CRITICAL' ? 'Critical' : group.priority,
          source: group.group_name,
          confidence: req.confidence || 0,
          priorityScore: req.priority_score || 0,
          priorityReasons: req.priority_reasons || [],
          structured: req.structured || {},
          entities: req.entities || {},
          rawGroup: group,
        });
      });
    });
    return reqs;
  }, [rawResponse]);

  // Derive classification groups
  const classificationGroups = useMemo(() => {
    const groups = { Functional: [], 'Non-Functional': [], Ambiguous: [] };
    allRequirements.forEach((req) => {
      if (groups[req.type]) {
        groups[req.type].push(req);
      }
    });
    return groups;
  }, [allRequirements]);

  // Derive clusters directly from requirement_groups
  const clusters = useMemo(() => {
    if (!rawResponse?.requirement_groups) return [];
    const palette = ['#6366f1', '#f59e0b', '#ef4444', '#10b981', '#06b6d4', '#8b5cf6', '#ec4899', '#14b8a6', '#f97316', '#a855f7'];
    return rawResponse.requirement_groups.map((group, i) => {
      // Extract keywords from requirements' entities
      const keywords = new Set();
      (group.requirements || []).forEach((req) => {
        (req.entities?.features || []).forEach((f) => keywords.add(f));
        (req.entities?.priority_indicators || []).forEach((p) => keywords.add(p));
        (req.entities?.actions || []).forEach((a) => keywords.add(a));
      });
      return {
        id: group.group_id,
        name: group.group_name,
        color: palette[i % palette.length],
        keywords: [...keywords].slice(0, 5),
        summary: group.summary,
        silhouetteScore: group.silhouette_score,
        requirements: (group.requirements || []).map((req) => ({
          id: group.group_id,
          text: req.sentence,
        })),
      };
    });
  }, [rawResponse]);

  // Derive prioritized list (sorted by priority_score descending)
  const prioritizedRequirements = useMemo(() => {
    return [...allRequirements].sort((a, b) => b.priorityScore - a.priorityScore);
  }, [allRequirements]);

  // Derive summary stats
  const summaryStats = useMemo(() => {
    if (!rawResponse || allRequirements.length === 0) return null;
    const totalReqs = allRequirements.length;
    const totalClusters = rawResponse.requirement_groups?.length || 0;
    const avgScore = totalReqs > 0
      ? (allRequirements.reduce((s, r) => s + r.priorityScore, 0) / totalReqs).toFixed(1)
      : '0';
    const funcCount = allRequirements.filter((r) => r.type === 'Functional').length;
    const nfCount = allRequirements.filter((r) => r.type === 'Non-Functional').length;
    const ambCount = allRequirements.filter((r) => r.type === 'Ambiguous').length;
    return {
      totalRequirements: totalReqs,
      totalClusters,
      avgPriorityScore: avgScore,
      functional: funcCount,
      nonFunctional: nfCount,
      ambiguous: ambCount,
      ambiguityRate: totalReqs > 0 ? ((ambCount / totalReqs) * 100).toFixed(0) : '0',
    };
  }, [rawResponse, allRequirements]);

  const hasResults = !!rawResponse && allRequirements.length > 0;

  const value = {
    rawResponse,
    isLoading,
    setIsLoading,
    error,
    setError,
    source,
    storeResults,
    clearResults,
    hasResults,
    allRequirements,
    classificationGroups,
    clusters,
    prioritizedRequirements,
    summaryStats,
  };

  return <ResultsContext.Provider value={value}>{children}</ResultsContext.Provider>;
}

export function useResults() {
  const context = useContext(ResultsContext);
  if (!context) {
    throw new Error('useResults must be used within a ResultsProvider');
  }
  return context;
}

export default ResultsContext;
