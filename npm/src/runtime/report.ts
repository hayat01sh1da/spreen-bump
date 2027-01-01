import { mermaid, plural, workflowRunLink } from '../markdown.ts';
import { Files } from './files.ts';
import { Releases } from './releases.ts';
import type { Update } from './update.ts';

/** The pull request description of a runtime bump. */
export async function renderReport({ update, label }: { update: Update; label: string }): Promise<string> {
  const workflow = `Daily Runtime Update - ${label}`;
  const files = new Files(update);
  const releases = await Releases.load(update);
  const [old, now] = [update.spell(update.old), update.spell(update.new)];
  const releaseCount = plural({ count: releases.count, noun: 'release' });

  return `## 1. Overview

This pull request was created automatically by the ${workflow} workflow.  
It bumps Node.js from ${old} to ${now}, the newest stable release that the CI setup action can install.  

Every pinned version file and every documented copy of the version (Dockerfiles, action inputs, README Environment \
sections, SECURITY.md support tables, package.json) is moved together; CHANGELOG.md history is left untouched.  

## 2. Key Changes & Differences

### 2-1. Files

Each row shows the exact lines the bump rewrote and what that copy of the version controls.  

${files.table}
${mermaid(files.diagram)}
### 2-2. Node.js ${old} → ${now}

The bump takes in ${releaseCount}.  

${releases.render()}
## 3. Summary

Node.js is bumped from ${old} to ${now} across \
${plural({ count: files.count, noun: 'file' })} (${files.breakdown}), taking in \
${releaseCount}.  
${seriesNote(update)}  
Please review the release notes and make sure that all CI workflows pass before merging this pull request.  

## 4. References

${workflowRunLink(workflow)}- [Node.js v${update.new} release notes](https://nodejs.org/en/blog/release/v${update.new})
`;
}

function seriesNote(update: Update): string {
  const [old, now] = [parseInt(update.old, 10), parseInt(update.new, 10)];
  if (old === now) return `The bump stays inside the ${old} series.`;

  return `The bump crosses from the ${old} series into ${now}, which can require code changes or newer dependencies.  
Version ranges in the \`engines\` field of package.json are left as they are.`;
}
