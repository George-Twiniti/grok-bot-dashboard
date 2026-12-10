const linearQuery = `query ObservatoryIssues($label: String!) {
  issues(filter: { labels: { name: { eq: $label } }, state: { type: { nin: ["completed", "canceled"] } } }, first: 50) {
    nodes { identifier title url updatedAt assignee { name } state { name type } }
  }
}`;

export async function fetchLinearIssues(config, fetchImpl = fetch) {
  if (!config.linearApiKey) return { configured: false, issues: [], error: null };
  try {
    const response = await fetchImpl('https://api.linear.app/graphql', {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: config.linearApiKey },
      body: JSON.stringify({ query: linearQuery, variables: { label: config.linearNeedsGeorgeLabel } })
    });
    if (!response.ok) throw new Error(`Linear returned ${response.status}`);
    const result = await response.json();
    if (result.errors?.length) throw new Error(result.errors[0].message);
    return { configured: true, issues: result.data?.issues?.nodes || [], error: null };
  } catch (error) { return { configured: true, issues: [], error: error.message }; }
}

export async function fetchLinearIssueStates(config, keys, fetchImpl = fetch) {
  if (!config.linearApiKey || !keys.length) return [];
  const query = `query TaskIssue($id: String!) { issue(id: $id) { identifier url state { type name } } }`;
  try {
    const results = await Promise.all(keys.map(async id => {
      const response = await fetchImpl('https://api.linear.app/graphql', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: config.linearApiKey }, body: JSON.stringify({ query, variables: { id } }) });
      if (!response.ok) return null;
      const result = await response.json();
      return result.data?.issue || null;
    }));
    return results.filter(Boolean);
  } catch { return []; }
}

export async function fetchGitHubReviews(config, fetchImpl = fetch) {
  if (!config.githubToken) return { configured: false, repos: [], error: null };
  const headers = { Accept: 'application/vnd.github+json', Authorization: `Bearer ${config.githubToken}`, 'X-GitHub-Api-Version': '2022-11-28' };
  try {
    const query = encodeURIComponent(`org:${config.githubOrg} is:pr is:open review-requested:${config.githubReviewLogin}`);
    const response = await fetchImpl(`https://api.github.com/search/issues?q=${query}&per_page=50`, { headers });
    if (!response.ok) throw new Error(`GitHub returned ${response.status}`);
    const search = await response.json();
    const prs = await Promise.all((search.items || []).map(async item => {
      const prResponse = await fetchImpl(item.pull_request.url, { headers });
      const pr = prResponse.ok ? await prResponse.json() : null;
      let checks = 'unknown';
      if (pr?.head?.sha) {
        const checksResponse = await fetchImpl(`${pr.base.repo.url}/commits/${pr.head.sha}/check-runs`, { headers });
        if (checksResponse.ok) {
          const data = await checksResponse.json();
          checks = data.check_runs?.some(x => x.status !== 'completed') ? 'pending' : data.check_runs?.some(x => x.conclusion !== 'success' && x.conclusion !== 'skipped') ? 'failing' : 'passing';
        }
      }
      return { repo: item.repository_url.split('/').pop(), number: item.number, title: item.title, url: item.html_url, author: item.user?.login, checks, updatedAt: item.updated_at };
    }));
    const groups = Object.values(Object.groupBy(prs, x => x.repo)).map(items => ({ repo: items[0].repo, prs: items }));
    return { configured: true, repos: groups, error: null };
  } catch (error) { return { configured: true, repos: [], error: error.message }; }
}

